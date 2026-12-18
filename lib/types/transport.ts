export type TransporstMode = "TRAIN" | "FLIGHT" | "BUS";

export interface Transport {
  mode: TransporstMode;
  departure_time: string;
  arrival_time: string;
  estimated_departure_time: string | null;
  estimated_arrival_time: string | null;
  departure_location: string | null;
  arrival_location: string | null;
  duration: number; // in minutes
}
