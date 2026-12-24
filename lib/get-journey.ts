import { QueryCommand } from "@aws-sdk/lib-dynamodb";

import { db } from "./dynamodb";

export async function getJourney(token:string, journeyId: string) {

    const response = await fetch("https://nafexkl2zb.execute-api.ap-southeast-2.amazonaws.com/journeys", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ })
    })

    return result.Items ?? [];
}
