import React from "react";

function Login() {
  return (
    <div className="max-w-md mx-auto mt-20 p-6 bg-gray-900 rounded shadow-md text-gray-200">
      <h1 className="text-3xl font-bold mb-4 text-center">Login</h1>
      <form className="flex flex-col gap-4">
        <input type="email" placeholder="Email" className="p-2 rounded border border-gray-600 bg-gray-800 text-gray-200" />
        <input type="password" placeholder="Password" className="p-2 rounded border border-gray-600 bg-gray-800 text-gray-200" />
        <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white p-2 rounded font-semibold">
          Login
        </button>
      </form>
    </div>
  );
}

export default Login;
