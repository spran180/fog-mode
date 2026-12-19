import { randomUUID } from "node:crypto";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { db } from "./dynamodb";
import type { Transport } from "./types/transport";

const tableName = process.env.FOGMODE_TRIPS_TABLE || "FogModeTrips";

export async function saveJourney(userSub: string, legs: Transport[]) {
  if (!userSub) throw new Error("Missing authenticated user");
  if (!Array.isArray(legs) || legs.length < 2 || legs.length > 5) {
    throw new Error("Provide between 2 and 5 journey legs");
  }

  const now = new Date().toISOString();
  const journeyId = randomUUID();

  const journey = {
    userSub,
    journeyId,
    legs: legs.map((leg, index) => ({
      ...leg,
      legId: leg.legId || randomUUID(),
      serviceNumber: String(leg.serviceNumber).trim(),
      // Persist the schedule fields used by the Monitoring Lambda.
      scheduledDeparture: leg.scheduledDeparture || leg.departure_time,
      scheduledArrival: leg.scheduledArrival || leg.arrival_time,
      transferAfter: index === legs.length - 1 ? null : (leg.transferAfter ?? {
        travelMinutes: 0,
        bufferMinutes: 0,
      }),
    })),
    monitoringStatus: "STOPPED",
    connectionStatus: "PENDING",
    createdAt: now,
    updatedAt: now,
  };

  await db.send(new PutCommand({
    TableName: tableName,
    Item: journey,
    ConditionExpression: "attribute_not_exists(userSub) AND attribute_not_exists(journeyId)",
  }));

  return journey;
}
