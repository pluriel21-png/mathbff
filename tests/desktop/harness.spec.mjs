/* global browser, describe, it */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { throwHarnessFailures } from "./harness-failures.mjs";
import { findUnapprovedResourceUrls } from "./resource-url-classifier.mjs";

const embeddedDriverPort = 4445;
const expectedAppVersion = JSON.parse(
  readFileSync(new URL("../../app/package.json", import.meta.url), "utf8"),
).version;

function mathBffProcessIds() {
  if (process.platform === "win32") {
    const output = execFileSync(
      "tasklist.exe",
      ["/FO", "CSV", "/NH", "/FI", "IMAGENAME eq mathbff.exe"],
      { encoding: "utf8" },
    );
    return [...output.matchAll(/^"mathbff\.exe","(\d+)"/gim)].map((match) => Number(match[1]));
  }

  const output = execFileSync("ps", ["-A", "-o", "pid=,comm="], { encoding: "utf8" });
  return output
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      return match && basename(match[2]).toLowerCase() === "mathbff" ? [Number(match[1])] : [];
    });
}

async function waitForProcessExit(pid) {
  const deadline = Date.now() + 10_000;

  while (Date.now() < deadline) {
    if (!mathBffProcessIds().includes(pid)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert.fail(`MathBFF process ${pid} remained after the application was closed`);
}

async function assertEmbeddedDriverPortIsFree() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(embeddedDriverPort, "127.0.0.1", () => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
}

describe("MathBFF desktop WebDriver harness", () => {
  it("renders the French Thalès screen under CSP and exits cleanly", async () => {
    const isolatedConfigDirectory = process.env.MATHBFF_E2E_CONFIG_DIR;
    assert.ok(isolatedConfigDirectory, "WDIO must provide an isolated app config directory");

    const settingsPath = join(isolatedConfigDirectory, "backup-folder.json");
    assert.equal(
      existsSync(settingsPath),
      false,
      "the E2E app config must start without remembered-folder settings",
    );

    const appProcesses = mathBffProcessIds();
    assert.equal(
      appProcesses.length,
      1,
      appProcesses.length > 1
        ? `Found ${appProcesses.length} MathBFF processes; close any already running MathBFF instance before running the desktop harness`
        : "The WebDriver service must launch one MathBFF process",
    );
    const appPid = appProcesses[0];
    let selectedFolder;
    let untrustedFolder;
    let testFailed = false;
    let testError;

    try {
      assert.equal(await browser.getTitle(), "MathBFF — Atelier de contenus");

      const heading = await browser.$("main h1");
      await heading.waitForDisplayed();
      assert.equal(await heading.getText(), "Atelier de contenus");

      const runningVersion = await browser.$(".running-version");
      await browser.waitUntil(
        async () =>
          (await runningVersion.getText()) === `Version ${expectedAppVersion}`,
        {
          timeout: 10_000,
          timeoutMsg: `The desktop updater adapter did not report version ${expectedAppVersion}`,
        },
      );

      const paragraph = await browser.$("main p");
      assert.equal(await paragraph.getText(), "Préparation des outils locaux de MathBFF.");

      const initialBackupState = await browser.tauri.execute(async ({ core }) => ({
        rememberedFolder: await core.invoke("get_remembered_backup_folder"),
        probeResult: await core.invoke("probe_remembered_backup_folder"),
      }));
      assert.deepEqual(initialBackupState, {
        rememberedFolder: null,
        probeResult: {
          status: "failure",
          reason: "no-folder-chosen",
        },
      });

      const appVersion = await browser.tauri.execute(({ core }) =>
        core.invoke("get_running_version"),
      );
      assert.equal(appVersion, expectedAppVersion);

      const appUpdateCheck = await browser.tauri.execute(({ core }) =>
        core.invoke("check_for_app_update"),
      );
      assert.deepEqual(appUpdateCheck, {
        status: "failure",
        reason: "unreachable",
      });

      let updaterPluginPermission;
      try {
        updaterPluginPermission = await browser.execute(async () => {
          const internals = window.__TAURI_INTERNALS__;
          if (typeof internals?.invoke !== "function") {
            return { available: false, rejected: false };
          }

          await internals.invoke("plugin:updater|check");
          return { available: true, rejected: false };
        });
      } catch (error) {
        updaterPluginPermission = {
          available: true,
          rejected: true,
          error: String(error),
        };
      }
      assert.equal(
        updaterPluginPermission.available,
        true,
        "The webview did not expose its Tauri invoke bridge for the permission probe",
      );
      assert.equal(
        updaterPluginPermission.rejected,
        true,
        `The webview must not have updater plugin permission: ${updaterPluginPermission.error ?? "the command resolved"}`,
      );
      assert.match(
        updaterPluginPermission.error ?? "",
        /updater\.check not allowed/,
        "The updater plugin invocation must be rejected specifically by Tauri permissions",
      );

      const updateStatus = await browser.$(".app-update-status");
      await browser.waitUntil(
        async () =>
          (await updateStatus.getText()) ===
          "Vérification des mises à jour reportée.",
        {
          timeout: 10_000,
          timeoutMsg:
            "The failed loopback update check was not reported discreetly",
        },
      );
      assert.equal(await browser.$('[role="dialog"]').isDisplayed(), false);

      const parameterizedUpdateCheck = await browser.tauri.execute(
        async ({ core }) => {
          try {
            return {
              rejected: false,
              result: await core.invoke("check_for_app_update", {
                endpoint: "https://example.invalid/latest.json",
                pubkey: "untrusted-test-key",
                version: "99.0.0",
              }),
            };
          } catch {
            return { rejected: true };
          }
        },
      );
      if (!parameterizedUpdateCheck.rejected) {
        assert.deepEqual(parameterizedUpdateCheck.result, {
          status: "failure",
          reason: "unreachable",
        });
      }

      const installWithoutOffer = await browser.tauri.execute(
        async ({ core }) => {
          try {
            return {
              rejected: false,
              result: await core.invoke("install_app_update_and_restart", {
                endpoint: "https://example.invalid/latest.json",
                pubkey: "untrusted-test-key",
                version: "99.0.0",
              }),
            };
          } catch {
            return { rejected: true };
          }
        },
      );
      if (!installWithoutOffer.rejected) {
        assert.deepEqual(installWithoutOffer.result, {
          status: "failure",
          reason: "nothing-pending",
        });
      }

      assert.deepEqual(
        await browser.execute(() =>
          performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter((url) => url.includes("github.com")),
        ),
        [],
        "the test build must not contact GitHub from the webview",
      );

      selectedFolder = mkdtempSync(join(tmpdir(), "mathbff-wdio-selected-folder-"));
      untrustedFolder = mkdtempSync(join(tmpdir(), "mathbff-wdio-untrusted-folder-"));
      const unrelatedFile = join(selectedFolder, "keep.txt");
      writeFileSync(unrelatedFile, "keep this file");

      const pathArgumentResult = await browser.tauri.execute(
        async ({ core }, folder) => {
          try {
            return {
              rejected: false,
              result: await core.invoke("probe_remembered_backup_folder", {
                folder,
              }),
            };
          } catch {
            return { rejected: true };
          }
        },
        untrustedFolder,
      );
      if (!pathArgumentResult.rejected) {
        assert.deepEqual(pathArgumentResult.result, {
          status: "failure",
          reason: "no-folder-chosen",
        });
      }
      assert.equal(existsSync(join(untrustedFolder, "math-trainer")), false);

      mkdirSync(isolatedConfigDirectory, { recursive: true });
      writeFileSync(
        settingsPath,
        JSON.stringify({ backupFolder: selectedFolder }),
      );

      const rememberedFolder = await browser.tauri.execute(({ core }) =>
        core.invoke("get_remembered_backup_folder"),
      );
      assert.equal(rememberedFolder, selectedFolder);

      const probeOutcome = await browser.tauri.execute(
        async ({ core }, folder) => {
          try {
            return {
              rejected: false,
              result: await core.invoke("probe_remembered_backup_folder", {
                folder,
              }),
            };
          } catch {
            return { rejected: true };
          }
        },
        untrustedFolder,
      );
      const effectiveProbeResult = probeOutcome.rejected
        ? await browser.tauri.execute(({ core }) =>
            core.invoke("probe_remembered_backup_folder"),
          )
        : probeOutcome.result;
      assert.deepEqual(effectiveProbeResult, { status: "success" });
      assert.match(
        readFileSync(join(selectedFolder, "math-trainer", "essai-mathbff.txt"), "utf8"),
        /^Essai MathBFF du dossier de sauvegarde\.\nHorodatage UTC : .+\n$/,
      );
      assert.equal(existsSync(join(untrustedFolder, "math-trainer")), false);
      assert.equal(readFileSync(unrelatedFile, "utf8"), "keep this file");

      const equation = await browser.$(".spike-equation .katex");
      await equation.waitForDisplayed();
      await browser.$(".figure-board svg").waitForDisplayed();

      await browser.waitUntil(
        async () => browser.execute(() => Boolean(window.__mathBffDesktopSmoke.cspProbes)),
        {
          timeout: 10_000,
          timeoutMsg: "The page-context CSP probes did not finish",
        },
      );

      const initialWebviewState = await browser.execute(async () => {
        await document.fonts.ready;

        const smoke = window.__mathBffDesktopSmoke;
        const equationElement = document.querySelector(".spike-equation .katex");
        const figure = document.querySelector(".figure-renderer");
        const figureBoard = document.querySelector(".figure-board");
        const svg = figureBoard?.querySelector("svg");

        return {
          language: document.documentElement.lang,
          pageOrigin: location.origin,
          cspViolationsBeforeProbes: smoke?.cspViolationsBeforeProbes ?? null,
          resourceUrls: [
            ...(smoke?.resourceUrls ?? []),
            ...performance.getEntriesByType("resource").map((entry) => entry.name),
          ],
          equationRendered: Boolean(
            equationElement?.querySelector(".katex-html .mfrac"),
          ),
          equationFontFamily: equationElement
            ? getComputedStyle(equationElement).fontFamily
            : null,
          loadedKaTeXFonts: [...document.fonts]
            .filter(
              (fontFace) =>
                fontFace.family === "KaTeX_Main" && fontFace.status === "loaded",
            )
            .map((fontFace) => fontFace.family),
          figureLabel: figure?.getAttribute("aria-label") ?? null,
          figureSvgCount: figureBoard?.querySelectorAll("svg").length ?? 0,
          figureSvgLabels: [
            ...(svg?.querySelectorAll("text") ?? []),
          ]
            .map((label) => label.textContent?.trim() ?? "")
            .filter(Boolean),
          bridgeLoaded: typeof window.wdioTauri?.waitForInit === "function",
        };
      });
      assert.equal(initialWebviewState.language, "fr");
      assert.deepEqual(
        initialWebviewState.cspViolationsBeforeProbes,
        [],
        "CSP probe failed: the pre-probe CSP snapshot was missing or contained app-rendering violations",
      );
      assert.equal(initialWebviewState.equationRendered, true);
      assert.match(initialWebviewState.equationFontFamily, /KaTeX_Main/);
      assert.ok(
        initialWebviewState.loadedKaTeXFonts.includes("KaTeX_Main"),
        "KaTeX_Main must be loaded before asserting CSP compatibility",
      );
      assert.equal(
        initialWebviewState.figureLabel,
        "Triangle ABC ; D sur [AB], E sur [AC], (DE) est parallèle à (BC).",
      );
      assert.ok(initialWebviewState.figureSvgCount > 0);
      for (const label of ["A", "B", "C", "D", "E"]) {
        assert.ok(
          initialWebviewState.figureSvgLabels.includes(label),
          `The JSXGraph SVG must render label ${label}`,
        );
      }
      assert.deepEqual(
        findUnapprovedResourceUrls(
          initialWebviewState.resourceUrls,
          initialWebviewState.pageOrigin,
        ),
        [],
      );
      assert.equal(initialWebviewState.bridgeLoaded, true);

      // Windows WebView2 host-injected scripts may bypass page CSP.
      // The E2E asset runs these probes in page context instead.
      const { probes, cspViolations } = await browser.execute(() => ({
        probes: window.__mathBffDesktopSmoke.cspProbes,
        cspViolations: window.__mathBffDesktopSmoke.cspViolations,
      }));
      assert.equal(
        probes.eval.allowed,
        false,
        "CSP probe failed: eval() was allowed in the page context",
      );
      assert.equal(
        probes.eval.blocked,
        true,
        "CSP probe failed: eval() was not reported as blocked in the page context",
      );
      assert.equal(
        probes.eval.errorName,
        "EvalError",
        "CSP probe failed: blocked eval() did not throw EvalError",
      );
      assert.equal(
        probes.inlineScript.allowed,
        false,
        "CSP probe failed: the injected inline <script> was allowed in the page context",
      );
      assert.equal(
        probes.inlineScript.blocked,
        true,
        "CSP probe failed: the injected inline <script> was not reported as blocked",
      );
      assert.equal(
        probes.inlineScript.flagSet,
        false,
        "CSP probe failed: the injected inline <script> set its execution flag",
      );
      assert.equal(
        probes.inlineScript.errorName,
        null,
        "CSP probe failed: injecting the inline <script> raised an unexpected error",
      );

      const expectedViolations = [
        { blockedURI: "eval", effectiveDirective: "script-src" },
        { blockedURI: "inline", effectiveDirective: "script-src-elem" },
      ];
      const sortViolations = (violations) =>
        [...violations].sort((left, right) =>
          `${left.blockedURI}:${left.effectiveDirective}`.localeCompare(
            `${right.blockedURI}:${right.effectiveDirective}`,
          ),
        );
      assert.deepEqual(
        sortViolations(cspViolations),
        sortViolations(expectedViolations),
        "Unexpected CSP violations occurred: expected only the eval() and inline <script> probes, with no violations from app rendering",
      );
    } catch (error) {
      testFailed = true;
      testError = error;
    } finally {
      try {
        await browser.closeWindow();
      } catch {
        // Closing the window can stop the embedded WebDriver before its response is returned.
      }

      const cleanupErrors = [];
      try {
        await waitForProcessExit(appPid);
      } catch (error) {
        cleanupErrors.push(error);
      }
      try {
        await assertEmbeddedDriverPortIsFree();
      } catch (error) {
        cleanupErrors.push(error);
      }
      for (const temporaryFolder of [selectedFolder, untrustedFolder]) {
        if (temporaryFolder) {
          try {
            rmSync(temporaryFolder, { recursive: true, force: true });
          } catch (error) {
            cleanupErrors.push(error);
          }
        }
      }

      throwHarnessFailures(testFailed, testError, cleanupErrors);
    }
  });
});
