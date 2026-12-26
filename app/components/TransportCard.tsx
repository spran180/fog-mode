'use client';
import React from 'react'
import { useState } from 'react';
import { TransportMode } from "@/lib/types/transport";
import { fetchTransportDetails } from "@/lib/make-journey";

interface Mode {
  id: string;
  type: TransportMode;
  number: string;
}

const TransportCard = () => {

  const [cards, setCards] = useState<Mode[]>([
    { id: crypto.randomUUID(), type: "TRAIN", number: "" },
  ]);

  // 3. Add a new empty card using the template
  const addCard = () => {
    setCards((prev) => [
      ...prev,
      { id: crypto.randomUUID(), type: "TRAIN", number: "" },
    ]);
  };

  // 4. Update a specific field inside a specific card
  const updateCard = (
    id: string,
    field: keyof Omit<Mode, "id">,
    value: string
  ) => {
    setCards((prev) =>
      prev.map((card) => (card.id === id ? { ...card, [field]: value } : card))
    );
  };

  // 5. Remove a card by id
  const removeCard = (id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const result = await Promise.all(cards.map(async (card) => {
      const response = fetchTransportDetails(card.number, card.type);
      return response
    }));
    console.log("Submitted cards:", cards);
    // Send `cards` to your API route / Server Action here
  };


  return (
    <div className="p-6 bg-gray-100 min-h-screen">
      <form onSubmit={handleSubmit} className="space-y-4 w-full">
        {/* Render one card per item in the array */}
        <div className="flex flex-row gap-4 overflow-x-auto pb-4">
        {cards.map((card, index) => (
          <div
            key={card.id}
            className="p-4 border rounded-lg space-y-3 bg-white shadow-sm"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-semibold">Card {index + 1}</h3>
              {cards.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeCard(card.id)}
                  className="text-sm text-red-600 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>

            <input
              type="text"
              placeholder="Service Number (e.g., Train 123)"
              value={card.number}
              onChange={(e) => updateCard(card.id, "number", e.target.value)}
              className="w-full p-2 border rounded"
            />
            <select
              value={card.type}
              onChange={(e) =>
                updateCard(card.id, "type", e.target.value as TransportMode)
              }
              className="w-full p-2 border rounded bg-white"
            >
              <option value="TRAIN">Train</option>
              <option value="BUS">Bus</option>
              <option value="FLIGHT">Flight</option>
            </select>
          </div>
        ))}
      </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={addCard}
            className="px-4 py-2 border rounded hover:bg-gray-50"
          >
            + Add Another Card
          </button>

          <button
            type="submit"
            className="px-4 py-2 bg-black text-white rounded"
          >
            Save All
          </button>
        </div>
        
      </form>
      <form>
      </form>
      <button onClick={() => console.log('Add to Cart clicked')}>Add to Cart</button>
    </div>
  )
}

export default TransportCard


