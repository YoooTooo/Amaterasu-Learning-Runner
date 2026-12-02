import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: new URL("./src/index.ts", import.meta.url).pathname,
      name: "KamiRunnerMultiplayerBundle",
      formats: ["iife"],
      fileName: () => "kami-multiplayer.js",
    },
    outDir: "../../asset/js",
    emptyOutDir: false,
    minify: true,
    sourcemap: false,
  },
});
