import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";

describe("content preview root route", () => {
  let server: ViteDevServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("redirects the preview root to its dedicated entry page", async () => {
    server = await createServer({
      configFile: path.resolve(process.cwd(), "app/vite.preview.config.ts"),
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") throw new Error("Vite did not expose a port.");

    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      redirect: "manual",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/preview.html");
  });
});
