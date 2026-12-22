import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolveLocalApiPort } from "./server/localStudioConfig.mjs";

export default defineConfig({
  base: "/app/",
  envDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist/app",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/")) {
            if (id.includes("/lucide-react/")) {
              return "vendor-icons";
            }
            return "vendor";
          }
          if (id.includes("/src/lib/i18n/locales/")) {
            return "i18n-locales";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5178,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${resolveLocalApiPort()}`,
        changeOrigin: true,
      },
    },
  },
});
