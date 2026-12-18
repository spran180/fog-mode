import {Transport} from "./types/transport";
import { randomUUID as generateRandomUUID } from "node:crypto";

export async function saveJourney(modeNumber:string, mode: Transport["mode"]) {
    const journeyId = randomUUID();
    const now = new Date().toISOString();
    let departureTime = "";
    let arrivalTime = "";
    let arrivalLocation = "";
    let departureLocation = "";

    if(mode == "TRAIN") {
        const res = await fetch(`https://api.railradar.in/v1/trains/${modeNumber}/live`, {
        headers: { Authorization: `Bearer ${process.env.RAILRADAR_API_TOKEN}` },
        });
        const { success, data, error } = await res.json();
        console.log(success ? data : error);
        if (success && data) {
            departureTime = data.dep_time ?? "";
            arrivalTime = data.arr_time ?? "";
            arrivalLocation = data.next_station ?? "";
            departureLocation = data.current_station ?? "";
        }
    } else if(mode == "FLIGHT") {
        const res = await fetch(`https://airlabs.co/api/v9/flight?flight_iata=${modeNumber}&api_key=${process.env.AIRLABS_API_KEY}`);
        const { success, data, error } = await res.json();
        console.log(success ? data : error);
        if (success && data) {
            departureTime = data.dep_time ?? "";
            arrivalTime = data.arr_time ?? "";
            arrivalLocation = data.arr_iata ?? "";
            departureLocation = data.dep_iata ?? "";
        }
    }

    const ride: Transport = {
        mode: mode,
        departure_time: departureTime,
        arrival_time: arrivalTime,
        estimated_departure_time: null,
        estimated_arrival_time: null,
        departure_location: departureLocation,
        arrival_location: arrivalLocation,
        duration: 0,
    };

    const legs: Transport[] = [];
    legs.push(ride);
}

function randomUUID() {
    return generateRandomUUID();
}
