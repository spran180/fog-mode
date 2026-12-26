
import React from 'react'
import { auth, signIn, signOut } from "@/lib/auth";
import { LoginButton } from "./LoginButton";
import { LogoutButton } from "./LogoutButton";

export const Login = async () => {

  const session = await auth();

  if (!session) {
    return (
      <div className="card bg-base-100 w-96 shadow-sm">
        <div className="card-body">
          <h2 className="card-title">Login</h2>
          <p>Please sign in to continue.</p>
        </div>
        <LoginButton />
      </div>

    )
  }
  return (
    <div className="card bg-base-100 w-96 shadow-sm">
      <div className="card-body">
        <h2 className="card-title">Login</h2>
        <p>Please sign in to continue.</p>
      </div>
      <LogoutButton />
    </div>
  );
}