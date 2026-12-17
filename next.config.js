// @ts-check
const fs = require("fs");
const path = require("path");

// Gerado antes do `next build`. Em produção o sw.js do Workbox importa este
// arquivo no mesmo escopo. Precacheá-lo não executa o Firebase e ainda pode
// servir uma cópia velha.
const hasMessagingSw = fs.existsSync(path.join(__dirname, "public", "firebase-messaging-sw.js"));

const withPWA = require("@ducanh2912/next-pwa").default({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  cacheOnFrontEndNav: true,
  cacheStartUrl: true,
  reloadOnOnline: true,
  publicExcludes: ["!noprecache/**/*", "!firebase-messaging-sw.js"],
  workboxOptions: {
    importScripts: hasMessagingSw ? ["/firebase-messaging-sw.js"] : [],
    exclude: [/firebase-messaging-sw\.js$/],
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
        handler: "NetworkOnly",
        method: "GET",
        options: { cacheName: "firestore-network-only" },
      },
      {
        urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
        handler: "NetworkOnly",
        method: "POST",
        options: { cacheName: "firestore-network-only" },
      },
      {
        urlPattern: /^https:\/\/fonts\.(?:gstatic|googleapis)\.com\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "google-fonts-webfonts",
          expiration: { maxEntries: 4, maxAgeSeconds: 365 * 24 * 60 * 60 },
        },
      },
    ],
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Next.js 16 usa Turbopack por padrão; o plugin PWA usa webpack.
  // Config vazia evita o erro e o dev segue com Turbopack.
  turbopack: {},
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icons/icon-192.svg" }];
  },
};

module.exports = withPWA(nextConfig);
