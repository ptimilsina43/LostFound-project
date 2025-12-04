import React from "react";

function Contact() {
  return (
    <div className="max-w-2xl mx-auto mt-20 p-6 text-gray-200">
      <h1 className="text-4xl font-bold mb-4">Contact Us</h1>
      <form className="flex flex-col gap-4">
        <input type="text" placeholder="Name" className="p-2 rounded border border-gray-600 bg-gray-800 text-gray-200" />
        <input type="email" placeholder="Email" className="p-2 rounded border border-gray-600 bg-gray-800 text-gray-200" />
        <textarea placeholder="Message" className="p-2 rounded border border-gray-600 bg-gray-800 text-gray-200" rows="4"></textarea>
        <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white p-2 rounded font-semibold">
          Send Message
        </button>
      </form>
    </div>
  );
}

export default Contact;
