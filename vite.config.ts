import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: "client",
  base: "/grazing/app/",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist/client",
    emptyOutDir: true,
  },
  server: {
    port: 5175,
    proxy: {
      "/grazing/app/api": {
        target: "http://127.0.0.1:8789",
        changeOrigin: true,
      },
    },
  },
});
