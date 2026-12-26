'use client';
import React from 'react'
import { signIn } from 'next-auth/react';
export const LoginButton = () => {
    return (

        <button type="submit" className="btn btn-primary" onClick={
            () => signIn("cognito",
                { redirectTo: "/" },
                { identityProvider: "Google" }
            )
        }>
            Continue with Google
        </button>

    )
}