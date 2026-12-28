import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));
const executableName = process.platform === "win32" ? "mathbff.exe" : "mathbff";
const appBinaryPath = join(
  projectRoot,
  "app",
  "src-tauri",
  "target",
  "debug",
  executableName,
);
const specGlob = join(projectRoot, "tests", "desktop", "*.spec.mjs").replaceAll("\\", "/");
const isolatedConfigDirectory = join(tmpdir(), "mathbff-e2e");

if (!process.env.WDIO_WORKER_ID && existsSync(isolatedConfigDirectory)) {
  throw new Error(
    `Refusing to use a non-fresh E2E app directory at ${isolatedConfigDirectory}; inspect and remove only this test directory before rerunning`,
  );
}

process.env.MATHBFF_E2E_CONFIG_DIR = isolatedConfigDirectory;

export const config = {
  runner: "local",
  specs: [specGlob],
  maxInstances: 1,
  capabilities: [{ browserName: "tauri" }],
  services: [
    [
      "@wdio/tauri-service",
      {
        appBinaryPath,
        driverProvider: "embedded",
        embeddedPort: 4445,
      },
    ],
  ],
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 60_000,
  },
  logLevel: "info",
  waitforTimeout: 10_000,
  connectionRetryTimeout: 90_000,
  connectionRetryCount: 1,
  onComplete: () => {
    rmSync(isolatedConfigDirectory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  },
};
