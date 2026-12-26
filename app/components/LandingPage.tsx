import { Login } from "./Login";
import { auth } from "@/lib/auth";
import { LogoutButton } from "./LogoutButton";
import TransportCard from "./TransportCard";
export default async function LandingPage() {
  const session = await auth();

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
        <Login />
      </div>
    );
  }

  return (
    <div>
    <div className="flex flex-col justify-top min-h-screen bg-gray-100">
      <div className="navbar bg-base-100 shadow-sm">
        <div className="flex-1">
          <a className="btn btn-ghost text-xl">Journey Monitor</a>
        </div>
        <div className="flex-none">
          <div className="dropdown dropdown-end">
            <div tabIndex={0} role="button" className="btn btn-ghost btn-circle avatar">
              <div className="w-10 rounded-full">
                <img
                  alt="Tailwind CSS Navbar component"
                  src="https://img.daisyui.com/images/stock/photo-1534528741775-53994a69daeb.webp" />
              </div>
            </div>
            <ul
              tabIndex={-1}
              className="menu menu-sm dropdown-content bg-base-100 rounded-box z-1 mt-3 w-52 p-2 shadow">
              <li>
                <a className="justify-between">
                  Profile
                  <span className="badge">New</span>
                </a>
              </li>
              <li><a>Settings</a></li>
              <li><LogoutButton /></li>
            </ul>
          </div>
        </div>
      </div>
      
    </div>
    <div>
      <TransportCard />
      <h1 className="text-4xl font-bold mb-4">Welcome to the Landing Page</h1>
      <p className="text-lg text-gray-700">You are logged in!</p>
    </div>
    </div>
  );
}