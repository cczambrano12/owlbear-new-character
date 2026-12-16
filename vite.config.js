import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    // Owlbear Rodeo loads the extension from its own origin
    cors: { origin: "https://www.owlbear.rodeo" },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        background: resolve(import.meta.dirname, "background.html"),
      },
    },
  },
});
