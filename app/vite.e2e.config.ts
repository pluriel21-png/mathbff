import { mergeConfig, type Plugin } from "vite";
import config from "./vite.config.ts";

const smokeScript = `
  const smoke = {
    cspViolations: [],
    cspViolationsBeforeProbes: null,
    cspProbes: null,
    resourceUrls: [],
  };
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

  const nextTask = () => new Promise((resolve) => window.setTimeout(resolve, 0));
  const waitForAppContent = () =>
    new Promise((resolve) => {
      let poll;
      const finish = () => {
        window.clearTimeout(deadline);
        window.clearTimeout(poll);
        resolve();
      };
      const check = () => {
        if (
          document.querySelector(".spike-equation .katex") &&
          document.querySelector(".figure-board svg")
        ) {
          finish();
          return;
        }

        poll = window.setTimeout(check, 50);
      };
      const deadline = window.setTimeout(finish, 5000);
      check();
    });
  const expectedProbeViolationsObserved = (expected) =>
    [...expected].every((key) =>
      smoke.cspViolations.some(
        ({ blockedURI, effectiveDirective }) => \`\${blockedURI}:\${effectiveDirective}\` === key,
      ),
    );

  const waitForProbeViolations = (expected) =>
    new Promise((resolve) => {
      if (expectedProbeViolationsObserved(expected)) {
        resolve();
        return;
      }

      const finish = () => {
        window.removeEventListener("securitypolicyviolation", checkViolations);
        window.clearTimeout(timeout);
        resolve();
      };
      const checkViolations = () => {
        if (expectedProbeViolationsObserved(expected)) {
          finish();
        }
      };
      const timeout = window.setTimeout(finish, 1000);
      window.addEventListener("securitypolicyviolation", checkViolations);
      checkViolations();
    });

  const runCspProbes = async () => {
    await waitForAppContent();
    await nextTask();
    await nextTask();
    smoke.cspViolationsBeforeProbes = [...smoke.cspViolations];

    window.__mathBffEvalProbe = undefined;
    let evalErrorName = null;
    try {
      window.eval("window.__mathBffEvalProbe = true");
    } catch (error) {
      evalErrorName = error?.name ?? null;
    }
    const evalAllowed = window.__mathBffEvalProbe === true;

    window.__mathBffInlineScriptProbe = undefined;
    let inlineScriptErrorName = null;
    try {
      const script = document.createElement("script");
      script.textContent = "window.__mathBffInlineScriptProbe = true;";
      document.head.append(script);
      script.remove();
    } catch (error) {
      inlineScriptErrorName = error?.name ?? null;
    }
    const inlineScriptFlagSet = window.__mathBffInlineScriptProbe === true;

    const probes = {
      eval: {
        allowed: evalAllowed,
        blocked: !evalAllowed,
        errorName: evalErrorName,
      },
      inlineScript: {
        allowed: inlineScriptFlagSet,
        blocked: !inlineScriptFlagSet,
        errorName: inlineScriptErrorName,
        flagSet: inlineScriptFlagSet,
      },
    };
    const expected = new Set();
    if (probes.eval.blocked) {
      expected.add("eval:script-src");
    }
    if (probes.inlineScript.blocked) {
      expected.add("inline:script-src-elem");
    }

    await waitForProbeViolations(expected);
    await nextTask();
    await nextTask();
    smoke.cspProbes = probes;
  };

  window.addEventListener(
    "load",
    () => {
      window.setTimeout(() => {
        void runCspProbes();
      }, 0);
    },
    { once: true },
  );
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
          `<script type="module">await import("@wdio/tauri-plugin");</script>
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
  build: { outDir: "dist-e2e" },
});
