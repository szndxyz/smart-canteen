import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Smart Canteen — Vite build.
// Dev:  `npm run dev` proxies /api to the PHP server on 127.0.0.1:8000.
// Prod: `npm run build` -> dist/ (copied into backend/public by scripts/build.ps1).
export default defineConfig({
  plugins: [react()],
  base: "/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
});
