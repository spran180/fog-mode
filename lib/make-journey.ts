import type { Transport, TransportMode } from "./types/transport";

export async function fetchTransportDetails(
  serviceNumber: string,
  mode: TransportMode
): Promise<Transport> {

  let data: any;
  let normalizedServiceNumber = serviceNumber.trim();

  if (mode === "TRAIN") {
    const res = await fetch(
      `https://api.railradar.in/v1/trains/${encodeURIComponent(normalizedServiceNumber)}/live`,
      {
        headers: {
          Authorization: `Bearer ${process.env.RAILRADAR_API_TOKEN}`
        }
      }
    );

    const result = await res.json();

    if (!res.ok) {
      throw new Error(`Train lookup failed with HTTP ${res.status}`);
    }

    if (!result.success || !result.data) {
      throw new Error("Invalid train number");
    }

    data = result.data;

  } else if (mode === "FLIGHT") {
    const apiKey = process.env.SKYLINK_API_KEY;
    if (!apiKey) {
      throw new Error("SKYLINK_API_KEY is not configured on the server");
    }

    const normalized = serviceNumber.replace(/\s+/g, "").toUpperCase();
    const url = `https://data.skylinkapi.com/v3/flight_status/${encodeURIComponent(normalized)}`;

    const res = await fetch(url, {
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      throw new Error(`SkyLink error: ${res.status}`);
    }

    const result = await res.json();

    data = Array.isArray(result.response)
      ? result.response[0]
      : result.response;

    if (!data) {
      throw new Error(`No flight found for ${normalizedServiceNumber}`);
    }

  } else {
    throw new Error("Bus provider not implemented");
  }

  return {
    legId: crypto.randomUUID(),
    mode,
    serviceNumber: normalizedServiceNumber,

    departure_time: data.dep_time ?? "",
    arrival_time: data.arr_time ?? "",

    estimated_departure_time:
      data.dep_estimated ?? null,

    estimated_arrival_time:
      data.arr_estimated ?? null,

    departure_location:
      mode === "TRAIN"
        ? data.current_station ?? null
        : data.dep_iata ?? null,

    arrival_location:
      mode === "TRAIN"
        ? data.next_station ?? null
        : data.arr_iata ?? null,

    duration: 0,
  };
}