import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

const TABLE_NAME = process.env.TRIPS_TABLE_NAME || "FogModeTrips";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

function normalizeLeg(leg, index, count) {
  const modes = ["TRAIN", "FLIGHT", "BUS"];
  if (!leg || !modes.includes(leg.mode)) throw new Error(`Invalid mode on leg ${index + 1}`);
  if (typeof leg.serviceNumber !== "string" || !leg.serviceNumber.trim()) {
    throw new Error(`Missing service number on leg ${index + 1}`);
  }

  const duration = Number(leg.duration ?? 0);
  if (!Number.isFinite(duration) || duration < 0) throw new Error(`Invalid duration on leg ${index + 1}`);

  const transfer = leg.transferAfter ?? null;
  let transferAfter = null;
  if (index < count - 1) {
    const travelMinutes = Number(transfer?.travelMinutes ?? 0);
    const bufferMinutes = Number(transfer?.bufferMinutes ?? 0);
    const boardingCutoffMinutes = Number(transfer?.boardingCutoffMinutes ?? 0);
    if ([travelMinutes, bufferMinutes, boardingCutoffMinutes].some((n) => !Number.isFinite(n) || n < 0)) {
      throw new Error(`Invalid transfer values after leg ${index + 1}`);
    }
    transferAfter = { travelMinutes, bufferMinutes, boardingCutoffMinutes };
  }

  const departure = leg.scheduledDeparture || leg.departure_time || "";
  const arrival = leg.scheduledArrival || leg.arrival_time || "";

  return {
    legId: leg.legId || randomUUID(),
    mode: leg.mode,
    serviceNumber: leg.serviceNumber.trim(),
    provider: leg.provider || (leg.mode === "TRAIN" ? "RAILRADAR" : leg.mode === "FLIGHT" ? "AIRLABS" : "OTHER"),
    departure_time: leg.departure_time || departure,
    arrival_time: leg.arrival_time || arrival,
    scheduledDeparture: departure,
    scheduledArrival: arrival,
    estimated_departure_time: leg.estimated_departure_time ?? null,
    estimated_arrival_time: leg.estimated_arrival_time ?? null,
    departure_location: leg.departure_location ?? leg.originName ?? null,
    arrival_location: leg.arrival_location ?? leg.destinationName ?? null,
    originCode: leg.originCode ?? null,
    destinationCode: leg.destinationCode ?? null,
    duration,
    transferAfter,
  };
}

export const handler = async (event) => {
  const method = event?.requestContext?.http?.method || event?.httpMethod;
  const path = event?.rawPath || event?.path || "";

  if (method !== "POST" || !path.endsWith("/journeys")) {
    return json(404, { message: "Route not found" });
  }

  // This claim is supplied only after API Gateway JWT authorizer validation.
  const userSub = event?.requestContext?.authorizer?.jwt?.claims?.sub;
  if (!userSub) return json(401, { message: "Unauthorized" });

  let body;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : (event.body || "{}");
    body = JSON.parse(raw);
  } catch {
    return json(400, { message: "Invalid JSON body" });
  }

  if (!Array.isArray(body.legs) || body.legs.length < 2 || body.legs.length > 5) {
    return json(400, { message: "Provide between 2 and 5 journey legs" });
  }

  let legs;
  try {
    legs = body.legs.map((leg, index) => normalizeLeg(leg, index, body.legs.length));
  } catch (error) {
    return json(400, { message: error.message });
  }

  const now = new Date().toISOString();
  const journeyId = randomUUID();
  const journey = {
    userSub,
    journeyId,
    legs,
    monitoringStatus: "STOPPED",
    connectionStatus: "PENDING",
    createdAt: now,
    updatedAt: now,
  };

  try {
    await db.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: journey,
      ConditionExpression: "attribute_not_exists(userSub) AND attribute_not_exists(journeyId)",
    }));
    return json(201, { message: "Journey saved successfully", journey });
  } catch (error) {
    console.error("DynamoDB PutItem failed", error);
    return json(500, { message: "Unable to save journey" });
  }
};
