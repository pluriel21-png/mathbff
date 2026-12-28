import { mergeConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import config from "./vite.config.ts";

const compatibilitySmokeEntry = fileURLToPath(
  new URL("../tests/desktop/compatibility-smoke.mjs", import.meta.url),
);

const smokeScript = `
  const smoke = { cspViolations: [], resourceUrls: [] };
  Object.defineProperty(window, "__mathBffDesktopSmoke", { value: smoke });
  window.addEventListener("securitypolicyviolation", (event) => {
    smoke.cspViolations.push({
      blockedURI: event.blockedURI,
      effectiveDirective: event.effectiveDirective,
    });
  });
  new PerformanceObserver((entries) => {
    entries.getEntries().forEach((entry) => smoke.resourceUrls.push(entry.name));
  }).observe({ type: "resource", buffered: true });
`;

const testPlugin: Plugin = {
  name: "mathbff-e2e-plugin",
  transformIndexHtml: {
    order: "pre",
    handler(html) {
      const appEntry = '<script type="module" src="/src/main.tsx"></script>';

      if (!html.includes(appEntry)) {
        const scriptTags = html.match(/<script\b[^>]*>/g)?.join(" ") ?? "none";
        throw new Error(`The E2E build could not find its frontend entry point: ${scriptTags}`);
      }

      return {
        html: html.replace(
          appEntry,
          `<script type="module">await import("@wdio/tauri-plugin"); await import("@mathbff/desktop-smoke");</script>
    ${appEntry}`,
        ),
        tags: [
          {
            tag: "script",
            attrs: { src: "/__mathbff-e2e-smoke.js" },
            injectTo: "head-prepend",
          },
        ],
      };
    },
  },
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "__mathbff-e2e-smoke.js",
      source: smokeScript,
    });
  },
};

export default mergeConfig(config, {
  plugins: [testPlugin],
  resolve: {
    alias: {
      "@mathbff/desktop-smoke": compatibilitySmokeEntry,
    },
  },
  build: { outDir: "dist-e2e" },
});
