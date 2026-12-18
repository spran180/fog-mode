"use client";

import { useState } from "react";

type VerifiedLeg = {
  mode: "TRAIN" | "FLIGHT";
  serviceNumber: string;
  serviceName?: string;
  travelDate: string;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  estimatedDeparture?: string | null;
  estimatedArrival?: string | null;
  provider: string;
  transferAfter?: { travelMinutes: number; bufferMinutes: number };
};

export default function JourneyBuilder({ apiBaseUrl, accessToken }: {
  apiBaseUrl: string;
  accessToken: string;
}) {
  const [mode, setMode] = useState<"TRAIN" | "FLIGHT">("TRAIN");
  const [serviceNumber, setServiceNumber] = useState("");
  const [travelDate, setTravelDate] = useState("");
  const [verified, setVerified] = useState<VerifiedLeg | null>(null);
  const [legs, setLegs] = useState<VerifiedLeg[]>([]);
  const [travelMinutes, setTravelMinutes] = useState(0);
  const [bufferMinutes, setBufferMinutes] = useState(15);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function verifyLeg() {
    setBusy(true);
    setMessage("");
    setVerified(null);
    try {
      const result = await fetch(`${apiBaseUrl}/journeys/verify-leg`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ mode, serviceNumber, travelDate }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.message || "Could not verify service");
      setVerified(data.leg);
      setMessage("Service verified. Review the details and add it to your journey.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Verification failed");
    } finally {
      setBusy(false);
    }
  }

  function addLeg() {
    if (!verified) return;
    const updated = [...legs];
    if (updated.length > 0) {
      updated[updated.length - 1] = {
        ...updated[updated.length - 1],
        transferAfter: { travelMinutes, bufferMinutes },
      };
    }
    setLegs([...updated, verified]);
    setVerified(null);
    setServiceNumber("");
    setMessage("Leg added. Add the next service or save your journey.");
  }

  async function saveJourney() {
    if (legs.length < 2) {
      setMessage("Add at least two legs to create a connection journey.");
      return;
    }
    setBusy(true);
    try {
      const result = await fetch(`${apiBaseUrl}/journeys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ legs }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.message || "Could not save journey");
      setMessage(`Journey saved. ID: ${data.journey.journeyId}`);
      setLegs([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">Add a transport leg</h2>
        <label className="block text-sm">Transport mode
          <select className="mt-1 block w-full rounded border p-2" value={mode}
            onChange={(e) => setMode(e.target.value as "TRAIN" | "FLIGHT")}>
            <option value="TRAIN">Train</option>
            <option value="FLIGHT">Flight</option>
          </select>
        </label>
        <label className="block text-sm">{mode === "TRAIN" ? "Train number" : "Flight IATA number"}
          <input className="mt-1 block w-full rounded border p-2" value={serviceNumber}
            onChange={(e) => setServiceNumber(e.target.value.toUpperCase())}
            placeholder={mode === "TRAIN" ? "e.g. 12951" : "e.g. AI101"} />
        </label>
        <label className="block text-sm">Travel date
          <input className="mt-1 block w-full rounded border p-2" type="date" value={travelDate}
            onChange={(e) => setTravelDate(e.target.value)} />
        </label>
        <button className="rounded bg-black px-4 py-2 text-white disabled:opacity-50"
          onClick={verifyLeg} disabled={busy || !serviceNumber || !travelDate}>
          {busy ? "Checking..." : "Verify service"}
        </button>
      </section>

      {verified && (
        <section className="space-y-2 rounded-xl border p-4">
          <h3 className="font-semibold">Verified service</h3>
          <p>{verified.mode} · {verified.serviceNumber} · {verified.serviceName}</p>
          <p>{verified.originName} ({verified.originCode}) → {verified.destinationName} ({verified.destinationCode})</p>
          <p className="text-sm">Departure: {verified.scheduledDeparture}</p>
          <p className="text-sm">Arrival: {verified.scheduledArrival}</p>
          <button className="rounded bg-blue-600 px-4 py-2 text-white" onClick={addLeg}>
            Add leg to journey
          </button>
        </section>
      )}

      {legs.length > 0 && (
        <section className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold">Journey legs</h3>
          <ol className="list-inside list-decimal space-y-2">
            {legs.map((leg, index) => (
              <li key={`${leg.mode}-${leg.serviceNumber}-${index}`}>
                {leg.mode} {leg.serviceNumber}: {leg.originCode} → {leg.destinationCode}
              </li>
            ))}
          </ol>
          <p className="text-sm text-gray-600">
            These transfer values apply between the last added leg and the next leg you verify.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">Travel between stations (minutes)
              <input className="mt-1 block w-full rounded border p-2" type="number" min="0"
                value={travelMinutes} onChange={(e) => setTravelMinutes(Number(e.target.value))} />
            </label>
            <label className="text-sm">Safety buffer (minutes)
              <input className="mt-1 block w-full rounded border p-2" type="number" min="0"
                value={bufferMinutes} onChange={(e) => setBufferMinutes(Number(e.target.value))} />
            </label>
          </div>
          <button className="rounded bg-green-700 px-4 py-2 text-white disabled:opacity-50"
            disabled={busy || legs.length < 2} onClick={saveJourney}>
            Save journey
          </button>
        </section>
      )}
      {message && <p className="text-sm" role="status">{message}</p>}
    </main>
  );
}
