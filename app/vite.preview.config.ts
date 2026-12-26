import { randomBytes } from "node:crypto";
import react from "@vitejs/plugin-react";
import { contentPreviewPlugin } from "@mathbff/content/vite-plugin";
import { defineConfig, type Plugin } from "vite";

const contentDirectory = process.env.MATHBFF_CONTENT_DIR;
const cspNoncePlaceholder = "__MATHBFF_CSP_NONCE__";

function contentPreviewCsp(): Plugin {
  return {
    name: "mathbff-content-preview-csp",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        delete request.headers["if-none-match"];
        delete request.headers["if-modified-since"];

        const nonce = randomBytes(32).toString("base64");
        const address = server.httpServer?.address();
        const port =
          address && typeof address !== "string" ? address.port : 5173;
        const policy = [
          "default-src 'none'",
          "base-uri 'none'",
          "object-src 'none'",
          "frame-ancestors 'none'",
          "form-action 'none'",
          `script-src 'self' 'nonce-${nonce}'`,
          "script-src-attr 'none'",
          `style-src 'self' 'nonce-${nonce}'`,
          "style-src-attr 'none'",
          "img-src 'self'",
          "font-src 'self' data:",
          `connect-src 'self' ws://127.0.0.1:${port}`,
        ].join("; ");
        const originalEnd = response.end;
        response.end = new Proxy(originalEnd, {
          apply(target, thisArgument, argumentsList: unknown[]) {
            const [chunk] = argumentsList;
            const contentType = response.getHeader("Content-Type");
            const isHtml =
              (typeof contentType === "string"
                ? contentType
                : Array.isArray(contentType)
                  ? contentType.join(";")
                  : ""
              )
                .toLowerCase()
                .startsWith("text/html");

            if (isHtml) {
              response.setHeader("Content-Security-Policy", policy);
              response.setHeader("Cache-Control", "no-store");
              response.removeHeader("ETag");

              if (typeof chunk === "string" || chunk instanceof Uint8Array) {
                const html = Buffer.from(chunk)
                  .toString("utf8")
                  .replaceAll(cspNoncePlaceholder, nonce);
                argumentsList[0] = Buffer.from(html);
                response.removeHeader("Content-Length");
                response.setHeader("Content-Length", Buffer.byteLength(html));
              }
            }

            return Reflect.apply(target, thisArgument, argumentsList);
          },
        }) as typeof response.end;
        next();
      });
    },
  };
}

function redirectPreviewRoot(): Plugin {
  return {
    name: "mathbff-content-preview-root",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== "/") {
          next();
          return;
        }
        response.statusCode = 302;
        response.setHeader("Location", "/preview.html");
        response.end();
      });
    },
  };
}

export default defineConfig({
  html: { cspNonce: cspNoncePlaceholder },
  server: { host: "127.0.0.1" },
  plugins: [
    react(),
    contentPreviewCsp(),
    redirectPreviewRoot(),
    contentPreviewPlugin(
      contentDirectory ? { directory: contentDirectory } : {},
    ),
  ],
});
