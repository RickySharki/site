import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { buildLlmsFiles } from "./src/lib/llms.ts";

// Ship the license and notice files for packages actually included in the browser bundle.
function browserLicenses(): Plugin {
  return {
    name: "browser-licenses",
    generateBundle(_, bundle) {
      // Tailwind Preflight ships in the stylesheet, outside the JavaScript module graph.
      const roots = new Set<string>(["node_modules/tailwindcss"]);
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        for (const id of Object.keys(file.modules)) {
          const match = id.replace(/^\0/, "").match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//);
          if (match) roots.add(match[1]);
        }
      }
      const texts = [readFileSync("src/components/liquid-glass/LICENSE", "utf8")];
      for (const root of [...roots].sort()) {
        const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
        const notices = readdirSync(root).filter(f => /^(licen[sc]e|notice|copying)(?:$|[.-])/i.test(f));
        if (!notices.length) this.error(`Missing license for ${name}`);
        for (const file of notices.sort()) {
          texts.push(`${name}@${version} — ${file}\n${readFileSync(join(root, file), "utf8")}`);
        }
      }
      this.emitFile({ type: "asset", fileName: "third-party-licenses.txt", source: texts.join("\n\n") });
    },
  };
}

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
  define: {
    "import.meta.env.WUSE_SHA256": JSON.stringify(createHash("sha256").update(readFileSync("public/wuse-cli.mjs")).digest("hex")),
  },
  plugins: [react(), tailwindcss(), llmsTxtPlugin(), browserLicenses()],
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
