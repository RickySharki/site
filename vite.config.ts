import solid from "@solidjs/vite-plugin";
import { defineConfig, type Plugin } from "vite";
import { buildLlmsFiles } from "./src/lib/llms.ts";

function llmsTxtPlugin(): Plugin {
  const files = buildLlmsFiles();
  const fileMap = new Map(files.map((file) => [file.fileName, file.source]));

  return {
    name: "generate-llms-txt",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
          next();
          return;
        }
        const pathname = (req.url ?? "").split("?")[0].replace(/^\/+/, "");
        const content = fileMap.get(pathname);
        if (content === undefined) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        if (req.method === "HEAD") {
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
  plugins: [solid(), llmsTxtPlugin()],
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  build: {
    target: "es2022",
    assetsInlineLimit: 4096,
  },
});
