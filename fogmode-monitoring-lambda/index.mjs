import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

// -----------------------------
// Configuration
// -----------------------------
const TABLE_NAME = process.env.TRIPS_TABLE_NAME || "FogModeTrips";
const INDEX_NAME = process.env.MONITORING_INDEX_NAME || "MonitoringIndex";
const SNS_TOPIC_ARN = process.env.SNS_TOPIC_ARN || "";
const AIRLABS_API_KEY = process.env.AIRLABS_API_KEY || "";

const MAX_JOURNEYS_PER_RUN = Number(process.env.MAX_JOURNEYS_PER_RUN || 5);
const PROVIDER_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS || 8000);
const MAX_PROVIDER_AGE_SECONDS = Number(
  process.env.MAX_PROVIDER_AGE_SECONDS || 1800,
);
const LOCK_SECONDS = Number(process.env.LOCK_SECONDS || 300);
const FAILURE_RETRY_MINUTES = Number(
  process.env.FAILURE_RETRY_MINUTES || 2,
);

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const sns = new SNSClient({});

const RISK_RANK = {
  UNKNOWN: 0,
  SAFE: 1,
  AT_RISK: 2,
  HIGH_RISK: 3,
  MISSED: 4,
};

// -----------------------------
// Lambda entry point
// -----------------------------
export const handler = async (event, context) => {
  const startedAt = Date.now();
  const now = new Date();
  const nowIso = now.toISOString();

  console.log(
    JSON.stringify({
      message: "Fog Mode monitoring run started",
      task: event?.task || "monitor-due-journeys",
      time: nowIso,
    }),
  );

  const dueJourneys = await getDueJourneys(nowIso, MAX_JOURNEYS_PER_RUN);
  console.log(`Found ${dueJourneys.length} due journey(s).`);

  const counts = { processed: 0, skipped: 0, failed: 0 };

  for (const journey of dueJourneys) {
    // Leave time for the Lambda runtime to finish cleanly. Remaining journeys
    // stay due in DynamoDB and will be picked up by the next schedule tick.
    if (context.getRemainingTimeInMillis() < 10000) {
      console.warn("Stopping early to avoid Lambda timeout; remaining journeys stay due.");
      break;
    }

    try {
      const result = await processJourney(journey, new Date());
      if (result === "SKIPPED") counts.skipped += 1;
      else counts.processed += 1;
    } catch (error) {
      counts.failed += 1;
      console.error("Journey processing failed", {
        journeyId: journey.journeyId,
        error: error?.message || String(error),
      });
    }
  }

  const summary = {
    message: "Fog Mode monitoring run completed",
    counts,
    elapsedMs: Date.now() - startedAt,
  };
  console.log(JSON.stringify(summary));
  return summary;
};

// -----------------------------
// Find due journeys using the GSI
// GSI: monitoringStatus (PK), nextCheckAt (SK)
// Both nextCheckAt and all schedule timestamps must be ISO-8601 UTC strings.
// -----------------------------
async function getDueJourneys(nowIso, maxItems) {
  const items = [];
  let lastEvaluatedKey;

  do {
    const remaining = maxItems - items.length;
    if (remaining <= 0) break;

    const response = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: INDEX_NAME,
        KeyConditionExpression: "#monitoringStatus = :active AND #nextCheckAt <= :now",
        ExpressionAttributeNames: {
          "#monitoringStatus": "monitoringStatus",
          "#nextCheckAt": "nextCheckAt",
        },
        ExpressionAttributeValues: {
          ":active": "ACTIVE",
          ":now": nowIso,
        },
        Limit: remaining,
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );

    items.push(...(response.Items || []));
    lastEvaluatedKey = response.LastEvaluatedKey;
  } while (lastEvaluatedKey && items.length < maxItems);

  return items;
}

// -----------------------------
// Claim, process, save, and release one journey
// The conditional claim prevents overlapping runs from processing the same item.
// -----------------------------
async function processJourney(journey, now) {
  if (!journey.userSub || !journey.journeyId) {
    throw new Error("Journey is missing userSub or journeyId (table primary key fields).");
  }

  const nowIso = now.toISOString();
  const leaseUntil = new Date(now.getTime() + LOCK_SECONDS * 1000).toISOString();
  const key = { userSub: journey.userSub, journeyId: journey.journeyId };

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        UpdateExpression: "SET #lockUntil = :leaseUntil",
        ConditionExpression:
          "#status = :active AND #nextCheckAt <= :now AND (attribute_not_exists(#lockUntil) OR #lockUntil < :now)",
        ExpressionAttributeNames: {
          "#status": "monitoringStatus",
          "#nextCheckAt": "nextCheckAt",
          "#lockUntil": "monitoringLockUntil",
        },
        ExpressionAttributeValues: {
          ":active": "ACTIVE",
          ":now": nowIso,
          ":leaseUntil": leaseUntil,
        },
      }),
    );
  } catch (error) {
    if (error?.name === "ConditionalCheckFailedException") {
      console.log(`Skipping ${journey.journeyId}; it is no longer due or is already locked.`);
      return "SKIPPED";
    }
    throw error;
  }

  try {
    await monitorClaimedJourney(journey, now, key);
    return "PROCESSED";
  } catch (error) {
    // Keep the item active and retry it soon. Do not leave a failed journey
    // waiting for its old due time, which may cause repeated immediate retries.
    await scheduleFailureRetry(key, now, error);
    throw error;
  } finally {
    await releaseJourneyLock(key, leaseUntil);
  }
}

async function monitorClaimedJourney(journey, now, key) {
  const legs = Array.isArray(journey.legs) ? journey.legs : [];
  if (legs.length < 2) {
    throw new Error("Journey must contain at least two legs to evaluate a connection.");
  }

  // Sequential requests are intentional for the MVP: they reduce provider bursts
  // and make provider quota behaviour easier to control.
  const legStatuses = [];
  for (const leg of legs) {
    try {
      legStatuses.push(await getTransportStatus(leg, now));
    } catch (error) {
      console.error("Provider lookup failed", {
        mode: leg?.mode,
        serviceNumber: leg?.serviceNumber,
        error: error?.message || String(error),
      });
      legStatuses.push({
        mode: String(leg?.mode || "UNKNOWN").toUpperCase(),
        serviceNumber: leg?.serviceNumber || null,
        status: "UNKNOWN",
        estimatedDeparture: null,
        estimatedArrival: null,
        lastUpdatedAt: null,
        fresh: false,
        error: error?.message || "Provider lookup failed",
      });
    }
  }

  const connectionResults = evaluateConnections(legs, legStatuses, journey);
  const overallRisk = getOverallRisk(connectionResults);
  const checkedAt = now.toISOString();
  const nextCheckAt = calculateNextCheckAt(legs, now);

  // Clear the alert marker after recovery so a later definite miss can alert again.
  let lastAlertedStatus = overallRisk === "MISSED"
    ? (journey.lastAlertedStatus ?? null)
    : null;
  const shouldAlert = shouldSendAlert(overallRisk, lastAlertedStatus);

  if (shouldAlert && (journey.notificationTargetArn || SNS_TOPIC_ARN)) {
    try {
      await sendRiskAlert(journey, overallRisk, connectionResults, checkedAt);
      lastAlertedStatus = overallRisk;
    } catch (error) {
      // Do not update lastAlertedStatus if SNS failed. The next monitoring run
      // can retry the notification while the risk state remains changed.
      console.error("SNS publish failed; notification will be retried", {
        journeyId: journey.journeyId,
        error: error?.message || String(error),
      });
    }
  } else if (shouldAlert) {
    console.warn("Risk changed, but no notificationTargetArn or SNS_TOPIC_ARN is configured; no alert sent.");
  }

  await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: key,
      UpdateExpression:
        "SET #connectionStatus = :risk, #latestLegStatuses = :legStatuses, #connections = :connections, #lastCheckedAt = :checkedAt, #nextCheckAt = :nextCheckAt, #lastAlertedStatus = :lastAlertedStatus REMOVE #lastError",
      ExpressionAttributeNames: {
        "#connectionStatus": "connectionStatus",
        "#latestLegStatuses": "latestLegStatuses",
        "#connections": "connections",
        "#lastCheckedAt": "lastCheckedAt",
        "#nextCheckAt": "nextCheckAt",
        "#lastAlertedStatus": "lastAlertedStatus",
        "#lastError": "lastMonitoringError",
      },
      ExpressionAttributeValues: {
        ":risk": overallRisk,
        ":legStatuses": legStatuses,
        ":connections": connectionResults,
        ":checkedAt": checkedAt,
        ":nextCheckAt": nextCheckAt,
        ":lastAlertedStatus": lastAlertedStatus,
      },
    }),
  );

  console.log(
    JSON.stringify({
      message: "Journey monitored",
      journeyId: journey.journeyId,
      connectionStatus: overallRisk,
      nextCheckAt,
    }),
  );
}

// -----------------------------
// Provider adapters
// -----------------------------
async function getTransportStatus(leg, now) {
  const mode = String(leg?.mode || "").toUpperCase();

  if (mode === "FLIGHT") return fetchAirLabsFlightStatus(leg, now);
  if (mode === "TRAIN") return fetchRailRadarStatus(leg, now);
  if (mode === "BUS") return fetchBusStatus(leg, now);

  throw new Error(`Unsupported transport mode: ${mode || "(missing)"}`);
}

// AirLabs Flight Information API adapter.
// Expected leg fields: mode="FLIGHT", serviceNumber="AI101".
// Optional: originCode="DEL", destinationCode="BOM".
async function fetchAirLabsFlightStatus(leg, now) {
  if (!AIRLABS_API_KEY) throw new Error("AIRLABS_API_KEY environment variable is not configured.");
  if (!leg.serviceNumber) throw new Error("Flight leg is missing serviceNumber (IATA flight code).");

  const url = new URL("https://airlabs.co/api/v9/flight");
  url.searchParams.set("flight_iata", String(leg.serviceNumber).trim().toUpperCase());
  url.searchParams.set("api_key", AIRLABS_API_KEY);
  url.searchParams.set(
    "_fields",
    "flight_iata,status,dep_iata,arr_iata,dep_time_ts,dep_estimated_ts,arr_time_ts,arr_estimated_ts,updated,dep_delayed,arr_delayed",
  );

  const body = await fetchJson(url, "AirLabs");
  if (body?.error) {
    throw new Error(`AirLabs error: ${body.error.message || JSON.stringify(body.error)}`);
  }

  const flight = Array.isArray(body?.response)
    ? body.response[0]
    : body?.response;
  if (!flight) throw new Error(`AirLabs returned no result for ${leg.serviceNumber}.`);

  // Guard against a wrong/codeshare/nearby flight result when route codes exist.
  if (
    leg.originCode && flight.dep_iata &&
    String(leg.originCode).toUpperCase() !== String(flight.dep_iata).toUpperCase()
  ) {
    throw new Error("AirLabs result origin does not match this saved journey leg.");
  }
  if (
    leg.destinationCode && flight.arr_iata &&
    String(leg.destinationCode).toUpperCase() !== String(flight.arr_iata).toUpperCase()
  ) {
    throw new Error("AirLabs result destination does not match this saved journey leg.");
  }

  // The Flight Information endpoint returns the closest live, scheduled, or
  // landed flight. Check the scheduled date too, because flight numbers repeat.
  const savedDepartureMs = Date.parse(leg.scheduledDeparture || "");
  const apiDepartureMs = Number(flight.dep_time_ts) * 1000;
  if (
    Number.isFinite(savedDepartureMs) &&
    Number.isFinite(apiDepartureMs) &&
    Math.abs(savedDepartureMs - apiDepartureMs) > 18 * 60 * 60 * 1000
  ) {
    throw new Error("AirLabs returned a flight with a different scheduled departure date/time.");
  }

  const lastUpdatedAt = unixSecondsToIso(flight.updated);
  const ageSeconds = lastUpdatedAt
    ? Math.max(0, Math.floor((now.getTime() - Date.parse(lastUpdatedAt)) / 1000))
    : Number.POSITIVE_INFINITY;
  const fresh = ageSeconds <= MAX_PROVIDER_AGE_SECONDS;

  return {
    mode: "FLIGHT",
    serviceNumber: flight.flight_iata || leg.serviceNumber,
    status: flight.status || "UNKNOWN",
    estimatedDeparture: unixSecondsToIso(
      flight.dep_estimated_ts ?? flight.dep_time_ts,
    ),
    estimatedArrival: unixSecondsToIso(
      flight.arr_estimated_ts ?? flight.arr_time_ts,
    ),
    // Do not treat a scheduled arrival timestamp as a live ETA. The risk
    // engine requires this flag for the arriving leg.
    arrivalIsLive: flight.arr_estimated_ts !== null && flight.arr_estimated_ts !== undefined,
    departureDelayMinutes: numericOrNull(flight.dep_delayed),
    arrivalDelayMinutes: numericOrNull(flight.arr_delayed),
    lastUpdatedAt,
    fresh,
    source: "AIRLABS",
    providerAgeSeconds: Number.isFinite(ageSeconds) ? ageSeconds : null,
  };
}

// TODO: Replace this adapter body with your actual RailRadar request and mapping.
// It must return the same normalized shape as fetchAirLabsFlightStatus:
// { status, estimatedDeparture, estimatedArrival, lastUpdatedAt, fresh, source }.
async function fetchRailRadarStatus(leg, now) {
  void leg;
  void now;
  throw new Error("RailRadar adapter is not connected yet. Add your RailRadar endpoint and response mapping here.");
}

// TODO: Replace this adapter body with your bus provider/feed lookup and mapping.
// For GTFS-Realtime, match the correct trip/vehicle and convert timestamps to UTC.
async function fetchBusStatus(leg, now) {
  void leg;
  void now;
  throw new Error("Bus adapter is not connected yet. Add your bus provider/feed response mapping here.");
}

async function fetchJson(url, providerName) {
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`${providerName} returned HTTP ${response.status}.`);
  }
  return response.json();
}

// -----------------------------
// Connection risk calculation
// -----------------------------
function evaluateConnections(legs, statuses, journey) {
  const results = [];

  for (let i = 0; i < legs.length - 1; i += 1) {
    const arrivingLeg = legs[i];
    const departingLeg = legs[i + 1];
    const arrivingStatus = statuses[i] || {};
    const departingStatus = statuses[i + 1] || {};

    // A connection is only considered verified when the arriving service has
    // a sufficiently recent provider update and a usable arrival estimate.
    const arrivalTime = arrivingStatus.fresh && arrivingStatus.arrivalIsLive
      ? arrivingStatus.estimatedArrival
      : null;

    // The next service's scheduled departure is an acceptable fallback when
    // its live feed is unavailable; it is still a schedule, not a live estimate.
    const departureTime =
      (departingStatus.fresh && departingStatus.estimatedDeparture) ||
      normalizeIsoUtc(departingLeg.scheduledDeparture);

    // The required transfer time belongs to the arriving leg.
    // Account for station/airport movement, safety buffer, and boarding cutoff.
    const transfer = arrivingLeg.transferAfter ?? {};
    const requiredTransferMinutes = Math.max(
      0,
      Number(transfer.travelMinutes ?? arrivingLeg.transferMinutesAfter ?? journey.transferMinutes ?? 30) +
      Number(transfer.bufferMinutes ?? 0) +
      Number(transfer.boardingCutoffMinutes ?? 0),
    );

    if (!arrivalTime || !departureTime) {
      results.push({
        fromService: arrivingLeg.serviceNumber || null,
        toService: departingLeg.serviceNumber || null,
        status: "UNKNOWN",
        transferMarginMinutes: null,
        requiredTransferMinutes,
        reason: !arrivalTime
          ? "Live arrival estimate is missing or provider data is stale."
          : "Next service departure time is missing.",
      });
      continue;
    }

    const arrivalMs = Date.parse(arrivalTime);
    const departureMs = Date.parse(departureTime);
    if (!Number.isFinite(arrivalMs) || !Number.isFinite(departureMs)) {
      results.push({
        fromService: arrivingLeg.serviceNumber || null,
        toService: departingLeg.serviceNumber || null,
        status: "UNKNOWN",
        transferMarginMinutes: null,
        requiredTransferMinutes,
        reason: "One or more transfer timestamps are invalid.",
      });
      continue;
    }

    const availableMinutes = (departureMs - arrivalMs) / 60000;
    const margin = availableMinutes - requiredTransferMinutes;

    let status = "SAFE";
    if (margin <= 0) status = "MISSED";
    else if (margin <= 15) status = "HIGH_RISK";
    else if (margin <= 30) status = "AT_RISK";

    results.push({
      fromService: arrivingLeg.serviceNumber || null,
      toService: departingLeg.serviceNumber || null,
      arrivalEstimate: arrivalTime,
      nextDeparture: departureTime,
      nextDepartureSource:
        departingStatus.fresh && departingStatus.estimatedDeparture
          ? "LIVE_PROVIDER_ESTIMATE"
          : "SAVED_SCHEDULE",
      status,
      transferMarginMinutes: Math.round(margin),
      requiredTransferMinutes,
    });
  }

  return results;
}

function getOverallRisk(connections) {
  if (!connections.length) return "UNKNOWN";
  const known = connections.filter((connection) => connection.status !== "UNKNOWN");
  if (!known.length) return "UNKNOWN";
  const highestKnown = known.reduce((best, current) =>
    RISK_RANK[current.status] > RISK_RANK[best.status] ? current : best,
  );

  // Do not label an entire multi-connection journey SAFE if another connection
  // could not be verified. A known risk still takes precedence over UNKNOWN.
  if (
    highestKnown.status === "SAFE" &&
    connections.some((connection) => connection.status === "UNKNOWN")
  ) {
    return "UNKNOWN";
  }
  return highestKnown.status;
}

function shouldSendAlert(currentRisk, lastAlertedStatus) {
  // MVP policy: notify only when the connection is definitely missed.
  // Tentative HIGH_RISK / AT_RISK states are recorded but do not notify.
  return currentRisk === "MISSED" && lastAlertedStatus !== "MISSED";
}

// -----------------------------
// Poll cadence
// -----------------------------
function calculateNextCheckAt(legs, now) {
  const futureDepartures = legs
    .map((leg) => {
      const parsed = normalizeIsoUtc(leg.scheduledDeparture);
      return parsed ? Date.parse(parsed) : null;
    })
    .filter((value) => value !== null && value > now.getTime())
    .sort((a, b) => a - b);

  // If all scheduled departures are in the past, keep checking during the trip
  // but reduce polling to once every five minutes until the user stops monitoring.
  if (!futureDepartures.length) {
    return new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  }

  const minutesUntilNextDeparture =
    (futureDepartures[0] - now.getTime()) / 60000;

  let intervalMinutes = 1;
  if (minutesUntilNextDeparture > 24 * 60) intervalMinutes = 60;
  else if (minutesUntilNextDeparture > 6 * 60) intervalMinutes = 15;
  else if (minutesUntilNextDeparture > 60) intervalMinutes = 5;

  return new Date(now.getTime() + intervalMinutes * 60 * 1000).toISOString();
}

// -----------------------------
// SNS notification
// -----------------------------
async function sendRiskAlert(journey, risk, connections, checkedAt) {
  const message = {
    type: "FOGMODE_CONNECTION_RISK_CHANGED",
    journeyId: journey.journeyId,
    connectionStatus: risk,
    checkedAt,
    connections,
  };

  // Prefer a user-specific SNS Platform Endpoint ARN stored on the journey
  // (or copied from the user's profile). A shared topic should only feed a
  // trusted backend notification dispatcher, never broadcast private trip data
  // directly to every user's device/email subscription.
  const targetArn = journey.notificationTargetArn;
  if (!targetArn && !SNS_TOPIC_ARN) {
    throw new Error(
      "No notificationTargetArn on journey and no internal SNS_TOPIC_ARN configured.",
    );
  }

  const publishTarget = targetArn
    ? { TargetArn: targetArn }
    : { TopicArn: SNS_TOPIC_ARN };

  await sns.send(
    new PublishCommand({
      ...publishTarget,
      Subject: `Fog Mode: connection ${risk.replaceAll("_", " ")}`.slice(0, 100),
      Message: JSON.stringify({ ...message, routingUserSub: targetArn ? undefined : journey.userSub }),
    }),
  );
}

// -----------------------------
// Failure handling and lock release
// -----------------------------
async function scheduleFailureRetry(key, now, error) {
  const retryAt = new Date(
    now.getTime() + FAILURE_RETRY_MINUTES * 60 * 1000,
  ).toISOString();

  await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: key,
      UpdateExpression: "SET #nextCheckAt = :retryAt, #lastError = :error",
      ExpressionAttributeNames: {
        "#nextCheckAt": "nextCheckAt",
        "#lastError": "lastMonitoringError",
      },
      ExpressionAttributeValues: {
        ":retryAt": retryAt,
        ":error": String(error?.message || error).slice(0, 500),
      },
    }),
  );
}

async function releaseJourneyLock(key, leaseUntil) {
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        UpdateExpression: "REMOVE #lockUntil",
        ConditionExpression: "#lockUntil = :leaseUntil",
        ExpressionAttributeNames: { "#lockUntil": "monitoringLockUntil" },
        ExpressionAttributeValues: { ":leaseUntil": leaseUntil },
      }),
    );
  } catch (error) {
    if (error?.name !== "ConditionalCheckFailedException") {
      console.error("Could not release journey lock", {
        journeyId: key.journeyId,
        error: error?.message || String(error),
      });
    }
  }
}

// -----------------------------
// Small utilities
// -----------------------------
function unixSecondsToIso(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

function normalizeIsoUtc(value) {
  if (!value || typeof value !== "string") return null;
  // Require an explicit timezone (Z or +/-HH:MM). Never guess the timezone
  // of a local timestamp such as "2026-12-18 14:30".
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function numericOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
