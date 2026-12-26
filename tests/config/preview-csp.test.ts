// @vitest-environment node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const cspNoncePlaceholder = "__MATHBFF_CSP_NONCE__";
const htmlPaths = [
  "/",
  "/preview",
  "//preview.html",
  "/preview.html?x",
  "/%70review.html",
  "/index.html",
];

describe("content preview CSP", () => {
  let server: ViteDevServer | undefined;
  let baseUrl = "";

  beforeAll(async () => {
    server = await createServer({
      configFile: path.join(repositoryRoot, "app/vite.preview.config.ts"),
      root: path.join(repositoryRoot, "app"),
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();

    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Preview server did not open a TCP listener.");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await server?.close();
  });

  it.each(htmlPaths)(
    "sets a CSP and replaces the nonce placeholder for %s",
    async (requestPath) => {
      const response = await fetch(`${baseUrl}${requestPath}`);
      const html = await response.text();
      const policy = response.headers.get("content-security-policy") ?? "";

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(policy).toContain("default-src 'none'");
      expect(policy).toMatch(/nonce-[^']+/);
      expect(html).not.toContain(cspNoncePlaceholder);

      const nonce = policy.match(/nonce-([^']+)/)?.[1];
      expect(nonce).toBeTruthy();
      expect(html).toContain(`nonce="${nonce}"`);
    },
  );
});
