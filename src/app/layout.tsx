import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Plot feasibility, Bangkok",
  description: "What can you build on a Bangkok plot: rules, legal envelope and concept designs in 3D.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="h-full antialiased">{children}</body>
    </html>
  );
}
