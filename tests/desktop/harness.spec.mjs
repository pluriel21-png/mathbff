/* global browser, describe, it */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { basename } from "node:path";
import { throwHarnessFailures } from "./harness-failures.mjs";
import { findUnapprovedResourceUrls } from "./resource-url-classifier.mjs";

const embeddedDriverPort = 4445;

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
  it("renders the bundled French screen under CSP and exits cleanly", async () => {
    const appProcesses = mathBffProcessIds();
    assert.equal(
      appProcesses.length,
      1,
      appProcesses.length > 1
        ? `Found ${appProcesses.length} MathBFF processes; close any already running MathBFF instance before running the desktop harness`
        : "The WebDriver service must launch one MathBFF process",
    );
    const appPid = appProcesses[0];
    let testFailed = false;
    let testError;

    try {
      assert.equal(await browser.getTitle(), "MathBFF — Atelier de contenus");

      const heading = await browser.$("main h1");
      await heading.waitForDisplayed();
      assert.equal(await heading.getText(), "Atelier de contenus");

      const paragraph = await browser.$("main p");
      assert.equal(await paragraph.getText(), "Préparation des outils locaux de MathBFF.");

      const initialWebviewState = await browser.execute(() => {
        const smoke = window.__mathBffDesktopSmoke;
        return {
          language: document.documentElement.lang,
          pageOrigin: location.origin,
          cspViolations: smoke?.cspViolations ?? null,
          resourceUrls: [
            ...(smoke?.resourceUrls ?? []),
            ...performance.getEntriesByType("resource").map((entry) => entry.name),
          ],
          bridgeLoaded: typeof window.wdioTauri?.waitForInit === "function",
        };
      });
      assert.equal(initialWebviewState.language, "fr");
      assert.deepEqual(initialWebviewState.cspViolations, []);
      assert.deepEqual(
        findUnapprovedResourceUrls(
          initialWebviewState.resourceUrls,
          initialWebviewState.pageOrigin,
        ),
        [],
      );
      assert.equal(initialWebviewState.bridgeLoaded, true);

      const compatibility = await browser.execute(
        () => window.__mathBffDesktopSmoke.compatibility ?? null,
      );
      assert.deepEqual(compatibility, {
        katexRendered: true,
        jsxgraphRendered: true,
      });

      const evalAttempt = await browser.execute(() => {
        try {
          window.eval("window.__mathBffCspProbe = true");
          return { blocked: false, errorName: null };
        } catch (error) {
          return { blocked: true, errorName: error.name };
        }
      });
      assert.deepEqual(evalAttempt, { blocked: true, errorName: "EvalError" });

      await browser.waitUntil(
        async () =>
          browser.execute(() =>
            window.__mathBffDesktopSmoke.cspViolations.some(
              ({ blockedURI, effectiveDirective }) =>
                blockedURI === "eval" && effectiveDirective === "script-src",
            ),
          ),
        {
          timeout: 5_000,
          timeoutMsg: "The webview did not report the blocked eval attempt through CSP",
        },
      );

      const cspViolations = await browser.execute(
        () => window.__mathBffDesktopSmoke.cspViolations,
      );
      assert.deepEqual(cspViolations, [
        { blockedURI: "eval", effectiveDirective: "script-src" },
      ]);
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

      throwHarnessFailures(testFailed, testError, cleanupErrors);
    }
  });
});
