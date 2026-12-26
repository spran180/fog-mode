'use client';
import React from 'react'
import { signOut } from 'next-auth/react';
export const LogoutButton = () => {
    const handleLogout = async () => {
        await signOut({ redirect: false });

        const cognitoDomain = process.env.NEXT_PUBLIC_COGNITO_DOMAIN;
        const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID;
        const logoutUri = encodeURIComponent("http://localhost:3000");

        window.location.href = `${cognitoDomain}/logout?client_id=${clientId}&logout_uri=${logoutUri}`;
    };
    return (

        <button type="submit" className="btn btn-primary" onClick={
            handleLogout
        }>
            Logout
        </button>

    )
}