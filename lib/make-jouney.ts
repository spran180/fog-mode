import type { Transport, TransportMode } from "./types/transport";

// Builds one normalized draft leg. This function does not write to DynamoDB.
// Provider lookups should be performed by a server-side verify-leg endpoint;
// API keys must never be exposed to a browser bundle.
export async function makeJourneyLeg(
  modeNumber: string,
  mode: TransportMode,
): Promise<Transport> {
  const serviceNumber = modeNumber.trim().toUpperCase();
  if (!serviceNumber) throw new Error("Enter a train, flight or bus number");

  throw new Error(
    "Transport lookup is not connected here yet. Verify the leg through the server-side provider endpoint before adding it.",
  );
}
