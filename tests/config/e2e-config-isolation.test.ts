// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, it } from "vitest";

const appConfigDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../app/src-tauri",
);

const productionConfig = JSON.parse(
  readFileSync(path.join(appConfigDirectory, "tauri.conf.json"), "utf8"),
) as {
  app: {
    appDirectoriesOverride?: unknown;
    security: { capabilities: unknown[] };
  };
};

const e2eConfig = JSON.parse(
  readFileSync(path.join(appConfigDirectory, "tauri.e2e.conf.json"), "utf8"),
) as {
  app: {
    appDirectoriesOverride?: string;
    security: { capabilities: { permissions: string[] }[] };
  };
};

it("keeps the normal app config directory at its platform default", () => {
  expect(productionConfig.app.appDirectoriesOverride).toBeUndefined();
});

it("uses a temp-only config directory for the E2E app", () => {
  expect(e2eConfig.app.appDirectoriesOverride).toBe("$TEMP/mathbff-e2e");
  expect(e2eConfig.app.security.capabilities).toEqual([
    {
      identifier: "mathbff-e2e",
      description: "Embedded WebDriver permission for test builds",
      windows: ["main"],
      permissions: ["wdio:allow-get-window-states", "wdio-webdriver:default"],
    },
  ]);
});

it("allows a WDIO worker to load after the launcher-created app directory appears", () => {
  const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "mathbff-wdio-config-"));
  const isolatedConfigDirectory = path.join(temporaryRoot, "mathbff-e2e");
  const configUrl = pathToFileURL(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../desktop/wdio.conf.mjs"),
  ).href;
  const workerEnvironment: NodeJS.ProcessEnv = {
    ...process.env,
    TMPDIR: temporaryRoot,
    TMP: temporaryRoot,
    TEMP: temporaryRoot,
  };
  delete workerEnvironment.WDIO_WORKER_ID;
  const loadConfig = [
    "await import(process.argv[1]);",
    "if (process.env.MATHBFF_E2E_CONFIG_DIR !== process.argv[2]) {",
    '  throw new Error("WDIO config did not use the isolated test temp directory");',
    "}",
  ].join("\n");

  try {
    execFileSync(
      process.execPath,
      ["--input-type=module", "-e", loadConfig, configUrl, isolatedConfigDirectory],
      { env: workerEnvironment, stdio: "pipe" },
    );

    mkdirSync(isolatedConfigDirectory);

    execFileSync(
      process.execPath,
      ["--input-type=module", "-e", loadConfig, configUrl, isolatedConfigDirectory],
      { env: { ...workerEnvironment, WDIO_WORKER_ID: "0" }, stdio: "pipe" },
    );
  } finally {
    rmSync(temporaryRoot, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
});
