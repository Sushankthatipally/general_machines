import type { MetadataRoute } from "next";

/** Lets phones and desktops install Plotline as an app. The service worker is at /sw.js (src/app/sw.js/route.ts). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Plotline",
    short_name: "Plotline",
    description: "What you can build on a Bangkok plot: the rules, the legal envelope and concept designs in 3D.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f9f8f5",
    theme_color: "#2f45d8",
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
