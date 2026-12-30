import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createMacosUpdaterArchive,
  verifyUnsignedReleaseChecksums,
} from "./stage-release-assets.mjs";

function runTar(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("tar", args, { stdio: ["ignore", "pipe", "ignore"] });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`tar exited with status ${code}.`));
    });
  });
}

test("verifies downloaded unsigned build hashes before an artifact is signed", async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "mathbff-unsigned-hash-test-"),
  );
  const filename = "MathBFF-windows-x86_64-setup.exe";
  const artifactPath = path.join(temporaryDirectory, filename);
  const bytes = Buffer.from("unsigned installer bytes");
  await writeFile(artifactPath, bytes);
  await writeFile(
    path.join(temporaryDirectory, "SHA256SUMS.txt"),
    `${createHash("sha256").update(bytes).digest("hex")}  ${filename}\n`,
  );

  try {
    await verifyUnsignedReleaseChecksums("windows", temporaryDirectory);
    await writeFile(artifactPath, "changed after upload");
    await assert.rejects(
      verifyUnsignedReleaseChecksums("windows", temporaryDirectory),
      /SHA-256 mismatch/,
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("creates a root-level app archive preserving executable mode and framework symlinks", async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "mathbff-macos-archive-test-"),
  );
  const appPath = path.join(temporaryDirectory, "MathBFF.app");
  const executablePath = path.join(appPath, "Contents", "MacOS", "mathbff");
  const frameworkVersions = path.join(
    appPath,
    "Contents",
    "Frameworks",
    "Example.framework",
    "Versions",
  );
  const archivePath = path.join(temporaryDirectory, "MathBFF.app.tar.gz");
  await mkdir(path.dirname(executablePath), { recursive: true });
  await mkdir(path.join(frameworkVersions, "A"), { recursive: true });
  await writeFile(executablePath, "app binary");
  await chmod(executablePath, 0o751);
  await writeFile(path.join(frameworkVersions, "A", "Example"), "framework");
  await symlink("A", path.join(frameworkVersions, "Current"));

  try {
    await createMacosUpdaterArchive(appPath, archivePath);
    const paths = await runTar(["-tzf", archivePath]);
    const listing = await runTar(["-tvzf", archivePath]);

    assert.ok(
      paths.split("\n").includes("MathBFF.app/"),
      "The app bundle directory itself must be at the archive root.",
    );
    assert.match(listing, /MathBFF\.app\/Contents\/MacOS\/mathbff/);
    assert.match(listing, /rwxr-x--x/);
    assert.match(
      listing,
      /MathBFF\.app\/Contents\/Frameworks\/Example\.framework\/Versions\/Current -> A/,
    );
    assert.equal(
      await readlink(path.join(frameworkVersions, "Current")),
      "A",
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
