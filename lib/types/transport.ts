export type TransportMode = "TRAIN" | "FLIGHT" | "BUS";

export interface TransferAfter {
  travelMinutes: number;
  bufferMinutes: number;
  boardingCutoffMinutes?: number;
}

export interface Transport {
  legId?: string;
  mode: TransportMode;
  serviceNumber: string;
  provider?: "RAILRADAR" | "AIRLABS" | "OTHER";

  // Use ISO-8601 timestamps including timezone information (prefer UTC).
  departure_time: string;
  arrival_time: string;
  estimated_departure_time: string | null;
  estimated_arrival_time: string | null;

  departure_location: string | null;
  arrival_location: string | null;
  originCode?: string;
  destinationCode?: string;
  scheduledDeparture?: string;
  scheduledArrival?: string;
  duration: number; // minutes

  // Transfer requirement after this leg; null on the final leg.
  transferAfter?: TransferAfter | null;
}
