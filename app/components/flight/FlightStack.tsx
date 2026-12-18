import React from 'react'

const FlightStack = async ({ flight_iata }: { flight_iata: string }) => {
    const res = await fetch(`https://airlabs.co/api/v9/flight?flight_iata=${flight_iata}&api_key=${process.env.AIRLABS_API_KEY}`);
    const { success, data, error } = await res.json();
    console.log(success ? data : error);
  return (
    <div>
      <h1>Flight Information</h1>
        {success ? (
            <div>
                <p>Flight IATA: {data.flight_iata}</p>
                <p>Flight Registration Number: {data.reg_number}</p>
                <p>Departure Time: {data.dep_time}</p>
                <p>Arrival Time: {data.arr_time}</p>
                <p>Last Updated: {data.last_updated}</p>
            </div>
        ) : (
            <p>Error: {error}</p>
        )}
    </div>
  )
}

export default FlightStack
