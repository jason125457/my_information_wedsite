import type { MetadataRoute } from "next";

/** Installable web app: "Add to Home Screen" opens Personal Feed full-screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Personal Feed",
    short_name: "Feed",
    description: "少而精的每日資訊：AI 從你在意的主題中替你挑出真正值得看的內容。",
    lang: "zh-Hant",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f3ec",
    theme_color: "#f7f3ec",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "收藏", url: "/library" },
      { name: "新聞", url: "/news" },
    ],
  };
}
