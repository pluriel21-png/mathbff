import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import {
  createLatestManifest,
  verifyAndCopyAssets,
} from "./release-manifest.mjs";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const cliPath = path.join(
  repositoryRoot,
  "node_modules",
  "@tauri-apps",
  "cli",
  "tauri.js",
);
const assetNames = {
  mac: "MathBFF-macos-universal.app.tar.gz",
  windows: "MathBFF-windows-x86_64-setup.exe",
};
let temporaryDirectory;
let publicKey;
let otherPublicKey;
let privateKeyPath;
let signedArtifacts;
let otherVersionSignature;

function testCliEnvironment(password) {
  const env = { ...process.env };
  for (const name of [
    "TAURI_SIGNING_PRIVATE_KEY",
    "TAURI_SIGNING_PRIVATE_KEY_PATH",
    "TAURI_SIGNING_PRIVATE_KEY_PASSWORD",
    "TAURI_PRIVATE_KEY",
    "TAURI_PRIVATE_KEY_PATH",
    "TAURI_PRIVATE_KEY_PASSWORD",
  ]) {
    delete env[name];
  }
  if (password !== undefined) {
    env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = password;
  }
  return env;
}

function runCli(args, env = testCliEnvironment()) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      env,
      stdio: "ignore",
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Tauri CLI exited with status ${code}.`));
    });
  });
}

async function signFixture(filename, bytes, version, keyPath) {
  const artifactPath = path.join(temporaryDirectory, filename);
  await writeFile(artifactPath, bytes);
  await runCli([
    "signer",
    "sign",
    "--private-key-path",
    keyPath,
    "--app-version",
    version,
    artifactPath,
  ], filename === assetNames.windows ? testCliEnvironment("") : testCliEnvironment());
  return {
    bytes,
    signature: await readFile(`${artifactPath}.sig`, "utf8"),
  };
}

before(async () => {
  temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "mathbff-release-manifest-test-"),
  );
  privateKeyPath = path.join(temporaryDirectory, "temporary-test-key");
  await runCli([
    "signer",
    "generate",
    "--password",
    "",
    "--write-keys",
    privateKeyPath,
  ]);
  publicKey = await readFile(`${privateKeyPath}.pub`, "utf8");
  const otherPrivateKeyPath = path.join(temporaryDirectory, "other-test-key");
  await runCli([
    "signer",
    "generate",
    "--password",
    "",
    "--write-keys",
    otherPrivateKeyPath,
  ]);
  otherPublicKey = await readFile(`${otherPrivateKeyPath}.pub`, "utf8");
  signedArtifacts = {
    mac: await signFixture(
      assetNames.mac,
      Buffer.from("Tauri macOS updater test payload"),
      "2.0.0",
      privateKeyPath,
    ),
    windows: await signFixture(
      assetNames.windows,
      Buffer.from("Tauri Windows updater test payload"),
      "2.0.0",
      privateKeyPath,
    ),
  };
  otherVersionSignature = (
    await signFixture(
      assetNames.windows,
      signedArtifacts.windows.bytes,
      "2.0.1",
      privateKeyPath,
    )
  ).signature;
});

after(async () => {
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("creates the updater manifest only from artifacts cryptographically signed for the release version", () => {
  const manifest = createLatestManifest({
    version: "2.0.0",
    tag: "app-v2.0.0",
    repository: "pluriel21-png/mathbff",
    artifacts: signedArtifacts,
    publicKey,
  });

  assert.deepEqual(Object.keys(manifest.platforms).sort(), [
    "darwin-aarch64",
    "darwin-aarch64-app",
    "darwin-x86_64",
    "darwin-x86_64-app",
    "windows-x86_64",
    "windows-x86_64-nsis",
  ]);
  assert.equal(manifest.version, "2.0.0");
  assert.equal(
    manifest.platforms["darwin-aarch64-app"].signature,
    signedArtifacts.mac.signature,
  );
  assert.match(
    manifest.platforms["darwin-x86_64"].url,
    /MathBFF-macos-universal\.app\.tar\.gz$/,
  );
  assert.equal(
    manifest.platforms["windows-x86_64-nsis"].signature,
    signedArtifacts.windows.signature,
  );
});

test("rejects a tag and manifest version that do not match", () => {
  assert.throws(
    () =>
      createLatestManifest({
        version: "0.0.1",
        tag: "app-v0.0.2",
        repository: "pluriel21-png/mathbff",
        artifacts: signedArtifacts,
        publicKey,
      }),
    /tag version must match manifest version/,
  );
});

test("rejects a signature produced for another updater key", () => {
  assert.notEqual(otherPublicKey, publicKey);
  assert.throws(
    () =>
      createLatestManifest({
        version: "2.0.0",
        tag: "app-v2.0.0",
        repository: "pluriel21-png/mathbff",
        artifacts: signedArtifacts,
        publicKey: otherPublicKey,
      }),
    /signature does not verify against the configured updater key/,
  );
});

test("rejects a correctly signed artifact whose signed version differs", () => {
  assert.throws(
    () =>
      createLatestManifest({
        version: "2.0.0",
        tag: "app-v2.0.0",
        repository: "pluriel21-png/mathbff",
        artifacts: {
          ...signedArtifacts,
          windows: {
            ...signedArtifacts.windows,
            signature: otherVersionSignature,
          },
        },
        publicKey,
      }),
    /signature does not verify against the configured updater key and version 2\.0\.0/,
  );
});

test("rejects a signature if either the updater bytes or trusted comment are altered", () => {
  const signatureText = Buffer.from(
    signedArtifacts.mac.signature,
    "base64",
  ).toString("utf8");
  const alteredTrustedComment = Buffer.from(
    signatureText.replace("version:2.0.0", "version:2.0.1"),
  ).toString("base64");

  for (const mac of [
    { ...signedArtifacts.mac, bytes: Buffer.from("changed artifact") },
    { ...signedArtifacts.mac, signature: alteredTrustedComment },
  ]) {
    assert.throws(
      () =>
        createLatestManifest({
          version: "2.0.0",
          tag: "app-v2.0.0",
          repository: "pluriel21-png/mathbff",
          artifacts: { ...signedArtifacts, mac },
          publicKey,
        }),
      /signature does not verify against the configured updater key and version 2\.0\.0/,
    );
  }
});

test("refuses to stage a downloaded artifact with a mismatched SHA-256", async () => {
  const sourceDirectory = path.join(temporaryDirectory, "hash-source");
  const destinationDirectory = path.join(temporaryDirectory, "hash-destination");
  const filename = assetNames.mac;
  await mkdir(sourceDirectory);
  await mkdir(destinationDirectory);
  await writeFile(path.join(destinationDirectory, "previous.json"), "keep");
  await writeFile(path.join(sourceDirectory, filename), "tampered artifact");
  const expectedHash = createHash("sha256")
    .update("original artifact")
    .digest("hex");
  await writeFile(
    path.join(sourceDirectory, "SHA256SUMS.txt"),
    `${expectedHash}  ${filename}\n`,
  );

  await assert.rejects(
    verifyAndCopyAssets(sourceDirectory, destinationDirectory, [filename]),
    /SHA-256 mismatch/,
  );
  assert.deepEqual(await readdir(destinationDirectory), ["previous.json"]);
  assert.equal(
    await readFile(path.join(destinationDirectory, "previous.json"), "utf8"),
    "keep",
  );
});

test("the signing CLI lock pins the exact CLI version used by app builds", async () => {
  const appPackage = JSON.parse(
    await readFile(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  const signingPackage = JSON.parse(
    await readFile(
      path.join(repositoryRoot, "scripts", "release-sign", "package.json"),
      "utf8",
    ),
  );
  const signingLock = JSON.parse(
    await readFile(
      path.join(repositoryRoot, "scripts", "release-sign", "package-lock.json"),
      "utf8",
    ),
  );
  const cliVersion = appPackage.devDependencies["@tauri-apps/cli"];

  assert.equal(signingPackage.dependencies["@tauri-apps/cli"], cliVersion);
  assert.equal(
    signingLock.packages["node_modules/@tauri-apps/cli"].version,
    cliVersion,
  );
  assert.deepEqual(Object.keys(signingPackage.dependencies), ["@tauri-apps/cli"]);
});

test("only the isolated signing job receives the updater secrets and release environment", async () => {
  const workflow = await readFile(
    path.join(repositoryRoot, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const matches = [...workflow.matchAll(/^ {2}([a-z][a-z-]+):\s*$/gm)];
  const jobs = new Map(
    matches.map((match, index) => [
      match[1],
      workflow.slice(match.index, matches[index + 1]?.index ?? workflow.length),
    ]),
  );

  assert.equal(
    [...workflow.matchAll(/^\s+name:\s*release\s*$/gm)].length,
    1,
  );
  for (const [jobName, job] of jobs) {
    if (jobName !== "sign") {
      assert.doesNotMatch(job, /secrets\.TAURI_SIGNING_PRIVATE_KEY/);
    }
  }
  assert.doesNotMatch(jobs.get("macos-universal"), /environment:|secrets\./);
  assert.doesNotMatch(jobs.get("windows-nsis"), /environment:|secrets\./);
  assert.doesNotMatch(jobs.get("draft-release"), /environment:|secrets\./);

  const signJob = jobs.get("sign");
  assert.match(signJob, /environment:\s*\n\s+name:\s*release/);
  const hashVerificationStep = signJob.match(
    /- name: Verify unsigned build hashes before signing([\s\S]*?)(?= {6}- name:|$)/,
  )?.[1];
  const signingStep = signJob.match(
    /- name: Sign updater artifacts([\s\S]*?)(?= {6}- name:|$)/,
  )?.[1];
  assert.ok(
    hashVerificationStep,
    "The downloaded unsigned assets must be checked before invoking the signer.",
  );
  assert.doesNotMatch(hashVerificationStep, /secrets\./);
  assert.match(hashVerificationStep, /verify-unsigned macos/);
  assert.match(hashVerificationStep, /verify-unsigned windows/);
  assert.ok(signingStep, "The sign job needs one clearly isolated signing step.");
  assert.ok(
    signJob.indexOf("- name: Verify unsigned build hashes before signing") <
      signJob.indexOf("- name: Sign updater artifacts"),
    "Hash verification must precede signing.",
  );
  assert.equal(
    [...signingStep.matchAll(/secrets\.TAURI_SIGNING_PRIVATE_KEY(?:_PASSWORD)?/g)]
      .length,
    2,
  );
  assert.equal(
    [...signJob.matchAll(/secrets\.TAURI_SIGNING_PRIVATE_KEY(?:_PASSWORD)?/g)]
      .length,
    2,
  );
  assert.deepEqual(
    [...signJob.matchAll(/\bnpm\s+(?:ci|install)\b[^\r\n]*/g)].map((match) =>
      match[0].trim(),
    ),
    ["npm ci --ignore-scripts --prefix scripts/release-sign"],
    "The signing job must install only its isolated, pinned signing CLI.",
  );
  assert.match(signingStep, /signer sign --app-version/);
  assert.match(
    signingStep,
    /cli_path="scripts\/release-sign\/node_modules\/@tauri-apps\/cli\/tauri\.js"/,
  );
  assert.equal(
    [...signingStep.matchAll(/signer sign --app-version/g)].length,
    2,
  );
  assert.doesNotMatch(signingStep, /npm|npx|cargo|\.bin/);
});

test("overwrites same-name release artifacts on workflow reruns", async () => {
  const workflow = await readFile(
    path.join(repositoryRoot, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const uploadActions = [
    ...workflow.matchAll(/^\s*uses:\s*actions\/upload-artifact@/gm),
  ];

  assert.equal(uploadActions.length, 4);
  for (const uploadAction of uploadActions) {
    const stepStart = workflow.lastIndexOf("\n      - name:", uploadAction.index);
    const nextStepStart = workflow.indexOf("\n      - name:", uploadAction.index);
    const step = workflow.slice(
      stepStart,
      nextStepStart === -1 ? workflow.length : nextStepStart,
    );
    assert.match(step, /^\s+overwrite:\s*true\s*$/m);
  }
});

test("creates publishable French GitHub release notes", async () => {
  const workflow = await readFile(
    path.join(repositoryRoot, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const notes = workflow.match(
    /^\s+gh release create .*--notes "([^"]+)"\s*$/m,
  )?.[1];

  assert.ok(notes, "The draft release must have human-readable release notes.");
  assert.match(
    notes,
    /nouvelle version|mise à jour|correctifs|améliorations|nouveautés/i,
    "Release notes must be in French.",
  );
  assert.doesNotMatch(notes, /brouillon|à vérifier avant publication/i);
});

test("release build jobs disable automatic updater artifact generation and skip npm lifecycle scripts", async () => {
  const workflow = await readFile(
    path.join(repositoryRoot, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const releaseConfig = JSON.parse(
    await readFile(
      path.join(repositoryRoot, "app", "src-tauri", "tauri.release.conf.json"),
      "utf8",
    ),
  );
  const jobs = [...workflow.matchAll(/^ {2}([a-z][a-z-]+):\s*$/gm)];
  const jobSections = new Map(
    jobs.map((match, index) => [
      match[1],
      workflow.slice(match.index, jobs[index + 1]?.index ?? workflow.length),
    ]),
  );
  const buildJobs = ["macos-universal", "windows-nsis"].map((jobName) =>
    jobSections.get(jobName),
  );

  assert.equal(releaseConfig.bundle.createUpdaterArtifacts, false);
  assert.ok(
    buildJobs.every((job) => /npm ci --ignore-scripts/.test(job)),
    "Both untrusted build jobs must install dependencies without lifecycle scripts.",
  );
});

test("keeps release build artifacts available for a seven-day failed-job rerun", async () => {
  const workflow = await readFile(
    path.join(repositoryRoot, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const retentionDays = [
    ...workflow.matchAll(/^\s*retention-days:\s*(\d+)\s*$/gm),
  ].map((match) => Number(match[1]));

  assert.equal(
    retentionDays.length,
    4,
    "Both unsigned and signed platform artifacts need explicit retention.",
  );
  assert.ok(
    retentionDays.every((days) => days === 7),
    `Release artifacts must be retained for seven days: ${retentionDays.join(", ")}`,
  );
});
