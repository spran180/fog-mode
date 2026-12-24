import { Transport, TransportMode } from "./types/transport";

export async function fetchTransportDetails(
  serviceNumber: string,
  mode: TransportMode
): Promise<Transport> {

  let data: any;
  let provider = "";

  if (mode === "TRAIN") {
    const res = await fetch(
      `https://api.railradar.in/v1/trains/${serviceNumber}/live`,
      {
        headers: {
          Authorization: `Bearer ${process.env.RAILRADAR_API_TOKEN}`
        }
      }
    );

    const result = await res.json();

    if (!result.success || !result.data) {
      throw new Error("Invalid train number");
    }

    data = result.data;
    provider = "RAILRADAR";

  } else if (mode === "FLIGHT") {

    const url = new URL("https://airlabs.co/api/v9/flight");

    url.searchParams.set("flight_iata", serviceNumber);
    url.searchParams.set("api_key", process.env.AIRLABS_API_KEY!);

    const res = await fetch(url);
    const result = await res.json();

    data = Array.isArray(result.response)
      ? result.response[0]
      : result.response;

    if (!data) {
      throw new Error("Invalid flight number");
    }

    provider = "AIRLABS";

  } else {
    throw new Error("Bus provider not implemented");
  }

  legs.push({
    legId: crypto.randomUUID(),
    mode,
    serviceNumber,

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
  });
}