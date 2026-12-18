import React from 'react'
import page from '../page'

interface User {
    id: number;
    name: string;
}

const UsersPages = async () => {
    const res = await fetch(
        'https://jsonplaceholder.typicode.com/users',
        {cache: 'no-store'}
    );
    const users: User[] = await res.json()
  return (
    <>
        <h1>Users List</h1>
        <h1>{new Date().toLocaleTimeString()}</h1>
        <ul>
            {users.map(user => <li key={user.id}>{user.name}</li>)}
        </ul>
    </>
  )
}

export default UsersPages
