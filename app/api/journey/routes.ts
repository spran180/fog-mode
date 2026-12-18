import { NextRequest, NextResponse } from "next/server";

import { getCognitoSub } from "@/lib/cognito-auth";

import { saveJourney } from "@/lib/save-journey";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
    try {
        const userSub = await getCognitoSub(request);
        const body = await request.json();
        const { legs, transferMinutes } = body;

        if (
            !Array.isArray(legs) ||
            legs.length < 2 ||
            legs.length > 5
            ) {
            return NextResponse.json(
                { error: "Provide between 2 and 5 journey legs" },
                { status: 400 }
            );
        }
        
        if (
            !Number.isInteger(transferMinutes) ||
            transferMinutes < 0 ||
            transferMinutes > 300
            ) {
            return NextResponse.json(
                { error: "Invalid transfer time" },
                { status: 400 }
            );
        }
        
        const allowedModes = ["TRAIN", "FLIGHT", "BUS"];

        for (const leg of legs) {
            if (
                !allowedModes.includes(leg.mode) ||
                typeof leg.serviceNumber !== "string" ||
                typeof leg.origin !== "string" ||
                typeof leg.destination !== "string"
            ) {
                return NextResponse.json(
                { error: "Invalid journey information" },
                { status: 400 }
                );
            }
        }

        await saveJourney(userSub, legs, transferMinutes);

        return NextResponse.json({ message: "Journey saved successfully" }, { status: 200 });
    } catch (error) {
        console.error("Error saving journey:", error);
        return NextResponse.json({ message: "Failed to save journey", error: "Unable to save journey" }, { status: 500 });
    }
}