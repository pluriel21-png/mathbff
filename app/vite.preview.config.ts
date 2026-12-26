import react from "@vitejs/plugin-react";
import { contentPreviewPlugin } from "@mathbff/content/vite-plugin";
import { defineConfig, type Plugin } from "vite";

const contentDirectory = process.env.MATHBFF_CONTENT_DIR;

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
  plugins: [
    react(),
    redirectPreviewRoot(),
    contentPreviewPlugin(
      contentDirectory ? { directory: contentDirectory } : {},
    ),
  ],
});
