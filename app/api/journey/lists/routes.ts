import { NextRequest, NextResponse } from "next/server";

import { getCognitoSub } from "@/lib/cognito-auth";

import { getJourney } from "@/lib/get-journey";

export async function GET(request: NextRequest) {
  try {
    const userSub = await getCognitoSub(request);

    const journeys = await getJourney(userSub);

    return NextResponse.json({
      success: true,
      journeys,
    });

  } catch {
    return NextResponse.json(
      { error: "Unable to fetch journeys" },
      { status: 401 }
    );
  }
}