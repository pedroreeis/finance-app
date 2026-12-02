import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Finança Clara",
    short_name: "Finanças",
    description: "Gestão financeira pessoal privada e integrada ao Open Finance.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f4f4ef",
    theme_color: "#163d35",
    lang: "pt-BR",
    orientation: "portrait-primary",
    icons: [
      { src: "/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}
