import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Compatibilité avec des navigateurs plus anciens (ex. postes de démo) : media queries et CSS classiques.
  build: { cssTarget: ["chrome87", "edge88", "firefox78", "safari14"], target: "es2020" },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
