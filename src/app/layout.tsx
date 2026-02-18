import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DuckDB Query | Iceberg on R2",
  description: "Query Iceberg data on Cloudflare R2 with DuckDB WebAssembly. A DBeaver-inspired data query tool with SQL analytics and Plotly.js visualization.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
