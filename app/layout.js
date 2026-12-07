import "./globals.css";
import { SUPABASE_LIB, XLSX_LIB, APP } from "../lib/scripts";

export const metadata = {
  title: "Sales Department",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#5E1A29",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        {/* start downloading the app scripts right away, before the page finishes starting up */}
        <link rel="preload" as="script" href={SUPABASE_LIB} />
        <link rel="preload" as="script" href={APP} />
        <link rel="preload" as="script" href={XLSX_LIB} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Readex+Pro:wght@500;600;700&display=swap"
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
