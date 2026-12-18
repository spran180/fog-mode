"use client";

import "@/lib/amplify";

import { ReactNode } from "react";

export default function AmplifyProvider({
  children,
}: {
  children: ReactNode;
}) {
  return <>{children}</>;
}