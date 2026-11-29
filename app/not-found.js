"use client";
import { useEffect } from "react";

// The app lives on "/" and uses #hash screens (#leads, #rounds, ...),
// so any other path just goes back home instead of showing a 404.
export default function NotFound() {
  useEffect(() => {
    window.location.replace("/" + window.location.hash);
  }, []);
  return null;
}
