import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CORTEX AI",
    short_name: "CORTEX",
    description: "Seu segundo cérebro digital.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#050811",
    theme_color: "#050811",
    lang: "pt-BR",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
