// Journey reads will be connected to an authenticated API Gateway GET route.
// This legacy route is deliberately disabled so it cannot query DynamoDB
// directly from the Next.js deployment.
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { message: "Journey listing API is not wired yet." },
    { status: 501 },
  );
}
