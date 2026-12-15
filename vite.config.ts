import { readFileSync, readdirSync } from "node:fs";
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

// Inject media-matched, base-aware <link rel="preload"> hints for the LCP hero WebP and Silkscreen font.
function preloadCriticalAssets(): Plugin {
  let base = "/";
  return {
    name: "preload-critical-assets",
    configResolved(config) {
      base = config.base.endsWith("/") ? config.base : `${config.base}/`;
    },
    transformIndexHtml(html, ctx) {
      if (!ctx.bundle) return html;
      let heroDesktop = "";
      let heroMobile = "";
      let fontFile = "";
      for (const file of Object.values(ctx.bundle)) {
        if (file.type !== "asset") continue;
        if (/^assets\/rooftop-sm-.*\.webp$/.test(file.fileName)) heroMobile = `${base}${file.fileName}`;
        else if (/^assets\/rooftop-.*\.webp$/.test(file.fileName)) heroDesktop = `${base}${file.fileName}`;
        else if (/^assets\/silkscreen-.*\.woff2$/.test(file.fileName)) fontFile = `${base}${file.fileName}`;
      }
      const tags: string[] = [];
      if (heroMobile) {
        tags.push(
          `<link rel="preload" as="image" type="image/webp" href="${heroMobile}" media="(max-width: 820px)" fetchpriority="high" />`,
        );
      }
      if (heroDesktop) {
        tags.push(
          `<link rel="preload" as="image" type="image/webp" href="${heroDesktop}" media="(min-width: 821px)" fetchpriority="high" />`,
        );
      }
      if (fontFile) {
        tags.push(`<link rel="preload" as="font" type="font/woff2" href="${fontFile}" crossorigin />`);
      }
      if (!tags.length) return html;
      return html.replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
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
  plugins: [react(), tailwindcss(), llmsTxtPlugin(), preloadCriticalAssets(), browserLicenses()],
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
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !dep.includes("liquid-glass")),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("preload-helper") ||
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "react-vendor";
          }
          if (id.includes("node_modules/@ui-sdk/") || id.includes("src/components/liquid-glass/")) {
            return "liquid-glass";
          }
          if (id.includes("node_modules/@tanstack/")) {
            return "router";
          }
        },
      },
    },
  },
});
