import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const hostBuild = process.env.VERCEL === "1";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8080",
      "/ws": { target: "http://127.0.0.1:8080", ws: true }
    }
  },
  build: {
    outDir: hostBuild ? "dist" : "../backend/src/main/resources/static",
    emptyOutDir: hostBuild
  }
});
