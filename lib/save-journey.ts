// Client-side API caller. No DynamoDB credentials or AWS SDK are used here.
import { fetchAuthSession } from "aws-amplify/auth";
import type { Transport } from "./types/transport";

const API_URL = process.env.FOGMODE_API_URL;
export const legs:Transport[] = [];

export async function saveJourney(legs: Transport[]) {
  if (!API_URL) throw new Error("NEXT_PUBLIC_FOGMODE_API_URL is not configured");
  if (!Array.isArray(legs) || legs.length < 2) {
    throw new Error("Add at least two journey legs before saving");
  }

  const session = await fetchAuthSession();
  const accessToken = session.tokens?.accessToken?.toString();
  if (!accessToken) throw new Error("Please sign in again");

  const response = await fetch(`${API_URL.replace(/\/$/, "")}/journeys`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ legs: legs,
      monitoringStatus: "ACTIVE",
      connectionStatus: "PENDING",
      nextCheckAt: new Date().toISOString(),
      latestLegStatus: "PENDING",
      connectionTransferStatus: "PENDING",
      lastCheckedAt: new Date().toISOString(),
      lastAlertedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
     }),
  });

  const result = await response.json();
  
  if (!response.ok) throw new Error(result.message || "Failed to save journey");
  return result;
}
