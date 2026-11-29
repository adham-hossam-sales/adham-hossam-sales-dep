"use client";
import { useEffect } from "react";
import { SALES_DESK_CONFIG } from "../lib/config";

// Libraries the app engine expects as globals (window.supabase, window.XLSX).
const LIBS = [
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js",
  "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
];
const APP = "/legacy/sales-desk.js?v=" + (process.env.SALES_DESK_BUILD || "dev");

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Failed to load " + src));
    document.body.appendChild(s);
  });
}

export default function SalesDesk() {
  useEffect(() => {
    // Start once per page, even when React runs effects twice in development.
    if (window.__salesDeskStarted) return;
    window.__salesDeskStarted = true;
    window.SALES_DESK_CONFIG = SALES_DESK_CONFIG;
    (async () => {
      for (const src of LIBS) {
        try {
          await loadScript(src);
        } catch (e) {
          // The app shows its own "couldn't load the app libraries" message.
          console.error(e);
        }
      }
      await loadScript(APP);
    })();
  }, []);

  // The app engine renders into these two nodes; React never re-renders them.
  return (
    <>
      <div id="root" />
      <div id="modal-root" />
    </>
  );
}
