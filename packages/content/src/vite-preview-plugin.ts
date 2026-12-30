import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { loadPreviewContentDirectory } from "./preview-adapter.ts";

export const CONTENT_PREVIEW_VIRTUAL_MODULE = "virtual:mathbff-content-preview";

const resolvedVirtualModule = `\0${CONTENT_PREVIEW_VIRTUAL_MODULE}`;

export type ContentPreviewPluginOptions = {
  directory?: string;
};

const defaultContentDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../content",
);

export function contentPreviewPlugin(
  options: ContentPreviewPluginOptions = {},
): Plugin {
  const directory = path.resolve(options.directory ?? defaultContentDirectory);
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;

  return {
    name: "mathbff-content-preview",
    apply: "serve",
    resolveId(id) {
      return id === CONTENT_PREVIEW_VIRTUAL_MODULE ? resolvedVirtualModule : null;
    },
    load(id) {
      if (id !== resolvedVirtualModule) return null;
      return `export default ${JSON.stringify(loadPreviewContentDirectory(directory))};`;
    },
    configureServer(server) {
      server.watcher.add(directory);
      const reloadPreview = (changedPath: string) => {
        const absolutePath = path.resolve(changedPath);
        const relativePath = path.relative(directory, absolutePath);
        if (
          relativePath === ".." ||
          relativePath.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relativePath)
        ) {
          return;
        }
        if (reloadTimer) clearTimeout(reloadTimer);
        // Wait beyond Chokidar's 50 ms per-path change throttle so reload reads the final write.
        reloadTimer = setTimeout(() => {
          reloadTimer = undefined;
          const clientGraph = server.environments.client.moduleGraph;
          const module = clientGraph.getModuleById(resolvedVirtualModule);
          if (module) clientGraph.invalidateModule(module);
          server.ws.send({ type: "full-reload" });
        }, 100);
      };
      server.watcher.on("add", reloadPreview);
      server.watcher.on("change", reloadPreview);
      server.watcher.on("unlink", reloadPreview);
      server.watcher.on("addDir", reloadPreview);
      server.watcher.on("unlinkDir", reloadPreview);
    },
    closeServer() {
      if (reloadTimer) {
        clearTimeout(reloadTimer);
        reloadTimer = undefined;
      }
    },
  };
}
