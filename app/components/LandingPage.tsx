'use client';
import React from 'react'
import { fetchAuthSession } from "aws-amplify/auth";

export async function getMyTrips() {
  const session = await fetchAuthSession();

  const token = session.tokens?.accessToken?.toString();

  const response = await fetch("/api/trips", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error("Failed to fetch trips");
  }

  return response.json();
}
const LandingPage = () => {
  return (
    <div>
      <button onClick={() => console.log('Add to Cart clicked')}>Add to Cart</button>
    </div>
  )
}

export default LandingPage
