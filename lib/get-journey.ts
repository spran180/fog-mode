import { QueryCommand } from "@aws-sdk/lib-dynamodb";

import { db } from "./dynamodb";

export async function getJourney(userSub: string) {
    const result = await db.send(new QueryCommand({
        TableName: process.env.FOGMODE_TRIPS_TABLE,
        KeyConditionExpression: "userSub = :sub",
        ExpressionAttributeValues: {
            ":sub": userSub,
        },
        ScanIndexForward: false,
        Limit: 1, // Get the most recent journey
    }));

    return result.Items ?? [];
}
