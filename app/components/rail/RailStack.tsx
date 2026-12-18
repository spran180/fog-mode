import React from 'react'

const RailStack = async ({ train_number }: { train_number: string }) => {
    const res = await fetch(`https://api.railradar.in/v1/trains/${train_number}/live`, {
    headers: { Authorization: `Bearer ${process.env.RAILRADAR_API_TOKEN}` },
    });
    const { success, data, error } = await res.json();
    console.log(success ? data : error);
  return (
    <div>
      <h1>Rail Information</h1>
        {success ? (
            <div>
                <p>Train Number: {data.train_number}</p>
                <p>Train Name: {data.train_name}</p>
                <p>Current Station: {data.current_station}</p>
                <p>Next Station: {data.next_station}</p>
                <p>Last Updated: {data.last_updated}</p>
            </div>
        ) : (
            <p>Error: {error}</p>
        )}
    </div>
  )
}

export default RailStack
