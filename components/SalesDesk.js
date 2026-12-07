"use client";
import { useEffect } from "react";
import { SALES_DESK_CONFIG } from "../lib/config";

// Libraries the app engine expects as globals (window.supabase, window.XLSX).
import { SUPABASE_LIB, XLSX_LIB, APP } from "../lib/scripts";

// ordered = true: runs after the other ordered scripts, in the order they were added.
function loadScript(src, ordered = true) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = !ordered;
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
    // Excel (XLSX) is only needed for imports, exports and the sheet sync, so it loads alongside
    // instead of holding up the first screen. Supabase and the app download at the same time and
    // run in order (async = false keeps the order).
    loadScript(XLSX_LIB, false).catch((e) => console.error(e));
    Promise.all([
      loadScript(SUPABASE_LIB).catch((e) => console.error(e)), // the app shows its own message if this fails
      loadScript(APP),
    ]).catch((e) => console.error(e));
  }, []);

  // The app engine renders into these two nodes; React never re-renders them.
  return (
    <>
      <div id="root" />
      <div id="modal-root" />
    </>
  );
}
