import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.resolve(appDirectory, "..");
const requestedDirectory = process.argv[2];
const contentDirectory = requestedDirectory
  ? path.resolve(repositoryRoot, requestedDirectory)
  : undefined;
const viteCli = path.resolve(repositoryRoot, "node_modules/vite/bin/vite.js");
const viteConfig = path.resolve(appDirectory, "vite.preview.config.ts");

const child = spawn(
  process.execPath,
  [
    viteCli,
    appDirectory,
    "--config",
    viteConfig,
    "--host",
    "127.0.0.1",
    "--strictPort",
  ],
  {
    cwd: repositoryRoot,
    env: {
      ...process.env,
      MATHBFF_CONTENT_DIR: contentDirectory ?? "",
    },
    stdio: "inherit",
  },
);

child.on("error", (error) => {
  console.error(`Unable to start the content preview: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
