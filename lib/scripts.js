// Script addresses shared by the page head (preload) and the app loader.
export const SUPABASE_LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
export const XLSX_LIB = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
export const APP = "/legacy/sales-desk.js?v=" + (process.env.SALES_DESK_BUILD || "dev");
