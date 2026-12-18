'use client';
import React from 'react'


const Login = () => {

    

if(user) {
    return (
        <div>
            <p>Welcome, {user.username}!</p>
            <button onClick={logOut}>Log Out</button>
        </div>
    );
}

return (
    <div>
      <button onClick={loginWithGoogle}>
        Continue with Google
      </button>

      <button onClick={loginWithCognito}>
        Continue with Cognito
      </button>
    </div>
  );
}