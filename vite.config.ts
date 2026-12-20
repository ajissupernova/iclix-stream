import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/",
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8788",
        configure: (proxy) => {
          proxy.on("proxyReq", (proxyRequest) => {
            proxyRequest.setHeader("origin", "http://127.0.0.1:8788");
          });
        },
      },
      "/media": "http://127.0.0.1:8788",
    },
  },
  optimizeDeps: {
    entries: ["index.html"],
  },
});
