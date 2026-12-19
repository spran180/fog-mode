// Legacy Next.js route retained for compatibility. Journey persistence now
// belongs to API Gateway -> FogMode-API-Lambda, not this route.
import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { message: "Use the Fog Mode API Gateway POST /journeys endpoint." },
    { status: 410 },
  );
}
