import React from "react";
import { Link } from "react-router-dom";

function Navbar() {
  return (
    <nav className="bg-gray-900 text-white p-4 flex justify-between items-center">
      <h1 className="text-xl font-bold">
        <Link to="/">Lost & Found</Link>
      </h1>

      <div className="space-x-4">
        <Link to="/" className="hover:text-blue-400">Home</Link>
        <Link to="/about" className="hover:text-blue-400">About</Link>
        <Link to="/contact" className="hover:text-blue-400">Contact</Link>
        <Link to="/lostfound" className="hover:text-blue-400">Report Item</Link>
        <Link to="/dashboard" className="hover:text-blue-400">User Dashboard</Link>
        <Link to="/admin" className="hover:text-blue-400">Admin</Link>
        <Link to="/login" className="hover:text-blue-400">Login</Link>
        <Link to="/register" className="hover:text-blue-400">Register</Link>
      </div>
    </nav>
  );
}

export default Navbar;
