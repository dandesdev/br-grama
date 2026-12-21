import { defineConfig } from "vite";
import config from "./br-grama.config.json" with { type: "json" };

export default defineConfig({
  root: "web",
  base: "./",
  // Os idiomas no ar (D91) entram no script de index.html que antecipa os pedidos.
  plugins: [{ name: "idiomas", transformIndexHtml: (html) => html.replace("__IDIOMAS__", JSON.stringify(config.idiomas)) }],
  build: { outDir: "../dist", emptyOutDir: true },
});
