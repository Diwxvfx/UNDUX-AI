import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Pre-bundle the lazy Firebase Auth SDK so the dev server never reloads mid-sign-up.
  optimizeDeps: {
    include: ["firebase/app", "firebase/auth"],
  },
  // The committed runtime copies in frontend/public hold every asset the app
  // references (brand mark, favicons, OG card and console screenshot), so dev,
  // production builds and standalone frontend/ deploys all resolve the same paths.
  publicDir: path.resolve(root, "public"),
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
    },
  },
});
