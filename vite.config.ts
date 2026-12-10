import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { buildLlmsFiles } from "./src/lib/llms.ts";

function llmsTxtPlugin(): Plugin {
  const files = buildLlmsFiles();
  const fileMap = new Map(files.map((file) => [file.fileName, file.source]));

  return {
    name: "generate-llms-txt",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const request = req as { method?: string; url?: string };
        if (request.method !== "GET" && request.method !== "HEAD") {
          next();
          return;
        }
        const pathname = (request.url ?? "").split("?")[0].replace(/^\/+/, "");
        const content = fileMap.get(pathname);
        if (content === undefined) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        if (request.method === "HEAD") {
          res.end();
          return;
        }
        res.end(content);
      });
    },
    generateBundle() {
      for (const file of files) {
        this.emitFile({
          type: "asset",
          fileName: file.fileName,
          source: file.source,
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), llmsTxtPlugin()],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
    },
  },
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  build: {
    target: "es2022",
    assetsInlineLimit: 4096,
  },
});
