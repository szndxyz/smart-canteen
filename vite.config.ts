import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Smart Canteen — Vite build. Output goes to ./dist and is served by serve.py on 0.0.0.0:8080.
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
  },
});
