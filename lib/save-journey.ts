import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { db } from "./dynamodb";
import { randomUUID } from "crypto";
import {Transport} from "./types/transport";

const table = process.env.FOGMODE_TRIPS_TABLE;
export const legs: Transport[] = [];

export async function saveJourney(userSub:string, legs: Transport[], transferMinutes: number) {
    const journeyId = randomUUID();
    const now = new Date().toISOString();

    const journey = {
        userSub,
        journeyId,
        legs, 
        transferMinutes,
        connectionStatus: "PENDING",
        monitoringEnabled: true,
        createdAt: now,
        updatedAt: now,
    };

    await db.send(new PutCommand({
        TableName: table,
        Item: journey,

        ConditionExpression:  "attribute_not_exists(userSub) AND attribute_not_exists(journeyId)",
    }));
}