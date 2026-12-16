import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// The build writes creative.js and creative.css into ../public next to examples/, which it must not delete.
// The spec-site pages load both from /_creative/app/, so their names stay fixed and the build is one chunk.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "../public",
    emptyOutDir: false,
    sourcemap: false,
    cssCodeSplit: false,
    lib: { entry: fileURLToPath(new URL("./src/main.tsx", import.meta.url)), formats: ["iife"], name: "CohortexCreative", fileName: () => "creative.js" },
    rollupOptions: { output: { assetFileNames: "creative[extname]", inlineDynamicImports: true } },
  },
});
