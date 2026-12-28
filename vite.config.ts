import { defineConfig } from "vite";

// Use a relative base so built assets resolve cleanly at the custom domain
// (https://portalwright.justindoyle.io/), GitHub Pages subpaths, and local preview.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/phaser")) return "phaser";
          if (id.includes("node_modules/@supabase")) return "supabase";
          if (id.includes("node_modules")) return "vendor";
        },
      },
    },
  },
  server: {
    host: true,
  },
});
