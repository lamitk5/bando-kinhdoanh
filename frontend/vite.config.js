import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const hostBuild = process.env.VERCEL === "1";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: hostBuild ? "dist" : "../backend/src/main/resources/static",
    emptyOutDir: hostBuild
  }
});
