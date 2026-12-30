import { createHash, createPublicKey, verify } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  copyFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const macAssets = [
  "MathBFF-macos-universal.dmg",
  "MathBFF-macos-universal.app.tar.gz",
  "MathBFF-macos-universal.app.tar.gz.sig",
];
const windowsAssets = [
  "MathBFF-windows-x86_64-setup.exe",
  "MathBFF-windows-x86_64-setup.exe.sig",
];
const assetNames = {
  mac: "MathBFF-macos-universal.app.tar.gz",
  windows: "MathBFF-windows-x86_64-setup.exe",
};
const publicKeyDerPrefix = Buffer.from("302a300506032b6570032100", "hex");
const trustedCommentPrefix = "trusted comment: ";

function decodeBase64(value) {
  if (typeof value !== "string") {
    throw new Error("Expected base64 text.");
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.toString("base64") !== value) {
    throw new Error("Invalid canonical base64 text.");
  }
  return decoded;
}

function parsePublicKey(encodedPublicKey) {
  const publicKeyText = new TextDecoder("utf-8", { fatal: true }).decode(
    decodeBase64(encodedPublicKey),
  );
  const publicKeyLines = publicKeyText.replace(/\r?\n$/, "").split(/\r?\n/);
  if (
    publicKeyLines.length !== 2 ||
    !publicKeyLines[0].startsWith("untrusted comment: ") ||
    !publicKeyLines[1]
  ) {
    throw new Error("Invalid Minisign public key.");
  }

  const publicKey = decodeBase64(publicKeyLines[1]);
  if (
    publicKey.length !== 42 ||
    !["Ed", "ED"].includes(publicKey.toString("ascii", 0, 2))
  ) {
    throw new Error("Unsupported Minisign public key.");
  }
  return {
    keyId: publicKey.subarray(2, 10),
    key: createPublicKey({
      key: Buffer.concat([publicKeyDerPrefix, publicKey.subarray(10, 42)]),
      format: "der",
      type: "spki",
    }),
  };
}

function parseSignature(encodedSignature) {
  const signatureText = new TextDecoder("utf-8", { fatal: true })
    .decode(decodeBase64(encodedSignature))
    .replace(/\r?\n$/, "");
  const lines = signatureText.split(/\r?\n/);
  if (
    lines.length !== 4 ||
    !lines[0].startsWith("untrusted comment: ") ||
    !lines[2].startsWith(trustedCommentPrefix)
  ) {
    throw new Error("Invalid Minisign signature.");
  }

  const signatureBlock = decodeBase64(lines[1]);
  const globalSignature = decodeBase64(lines[3]);
  if (
    signatureBlock.length !== 74 ||
    signatureBlock.toString("ascii", 0, 2) !== "ED" ||
    globalSignature.length !== 64
  ) {
    throw new Error("Unsupported Minisign signature.");
  }
  return {
    keyId: signatureBlock.subarray(2, 10),
    signature: signatureBlock.subarray(10),
    globalSignature,
    trustedComment: lines[2].slice(trustedCommentPrefix.length),
  };
}

export function verifyTauriSignature({
  artifact,
  signature,
  publicKey: encodedPublicKey,
  version,
}) {
  try {
    const parsedPublicKey = parsePublicKey(encodedPublicKey);
    const parsedSignature = parseSignature(signature);
    if (!parsedSignature.keyId.equals(parsedPublicKey.keyId)) {
      return false;
    }

    const signedVersion = parsedSignature.trustedComment
      .split("\t")
      .find((field) => field.startsWith("version:"))
      ?.slice("version:".length);
    if (
      !signedVersion ||
      signedVersion.replace(/^v(?=\d)/, "") !== version
    ) {
      return false;
    }

    const signaturePrehash = createHash("blake2b512")
      .update(artifact)
      .digest();
    if (
      !verify(
        null,
        signaturePrehash,
        parsedPublicKey.key,
        parsedSignature.signature,
      )
    ) {
      return false;
    }

    const trustedCommentPayload = Buffer.concat([
      parsedSignature.signature,
      Buffer.from(parsedSignature.trustedComment, "utf8"),
    ]);
    return verify(
      null,
      trustedCommentPayload,
      parsedPublicKey.key,
      parsedSignature.globalSignature,
    );
  } catch {
    return false;
  }
}

export function createLatestManifest({
  version,
  tag,
  repository,
  artifacts,
  publicKey,
}) {
  const parsedTag = /^app-v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(
    tag,
  );
  if (!parsedTag || parsedTag[0].slice(5) !== version) {
    throw new Error("The release tag version must match manifest version.");
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error("Invalid GitHub repository name.");
  }
  for (const [platform, expectedFilename] of Object.entries(assetNames)) {
    const item = artifacts[platform];
    if (
      !Buffer.isBuffer(item?.bytes) ||
      typeof item?.signature !== "string" ||
      item.signature.trim() === "" ||
      !verifyTauriSignature({
        artifact: item.bytes,
        signature: item.signature,
        publicKey,
        version,
      })
    ) {
      throw new Error(
        `The ${platform} signature does not verify against the configured updater key and version ${version}.`,
      );
    }
    if (item.filename && item.filename !== expectedFilename) {
      throw new Error(`Unexpected ${platform} updater artifact filename.`);
    }
  }

  const releaseUrl = (filename) =>
    `https://github.com/${repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(filename)}`;
  const mac = {
    signature: artifacts.mac.signature,
    url: releaseUrl("MathBFF-macos-universal.app.tar.gz"),
  };
  const windows = {
    signature: artifacts.windows.signature,
    url: releaseUrl("MathBFF-windows-x86_64-setup.exe"),
  };

  return {
    version,
    notes: "Mise à jour de MathBFF.",
    platforms: {
      "darwin-aarch64": mac,
      "darwin-aarch64-app": mac,
      "darwin-x86_64": mac,
      "darwin-x86_64-app": mac,
      "windows-x86_64": windows,
      "windows-x86_64-nsis": windows,
    },
  };
}

export async function verifyAndCopyAssets(
  sourceDirectory,
  destinationDirectory,
  expected,
) {
  const entries = await readdir(sourceDirectory);
  const expectedEntries = [...expected, "SHA256SUMS.txt"].sort();
  if (entries.sort().join("\n") !== expectedEntries.join("\n")) {
    throw new Error(
      `Unexpected release asset set in ${sourceDirectory}; refusing to use it.`,
    );
  }

  const checksumLines = (await readFile(
    path.join(sourceDirectory, "SHA256SUMS.txt"),
    "utf8",
  ))
    .trim()
    .split(/\r?\n/);
  if (checksumLines.length !== expected.length) {
    throw new Error(`Invalid SHA256SUMS.txt in ${sourceDirectory}.`);
  }
  const checksums = new Map();
  for (const line of checksumLines) {
    const match = /^([a-f0-9]{64})\x20{2}([A-Za-z0-9._-]+)$/.exec(line);
    if (!match || checksums.has(match[2])) {
      throw new Error(`Invalid checksum entry in ${sourceDirectory}.`);
    }
    checksums.set(match[2], match[1]);
  }
  if (expected.some((filename) => !checksums.has(filename))) {
    throw new Error(`A release asset checksum is missing in ${sourceDirectory}.`);
  }

  const verified = [];
  for (const filename of expected) {
    const sourcePath = path.join(sourceDirectory, filename);
    const bytes = await readFile(sourcePath);
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== checksums.get(filename)) {
      throw new Error(`SHA-256 mismatch for ${filename}.`);
    }
    verified.push({ filename, sourcePath });
  }

  await mkdir(destinationDirectory, { recursive: true });
  for (const { filename, sourcePath } of verified) {
    await copyFile(sourcePath, path.join(destinationDirectory, filename));
  }
}

async function createReleaseAssets(outputDirectory, macDirectory, windowsDirectory) {
  const existing = await readdir(outputDirectory).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (existing?.length) {
    throw new Error(`Release output directory is not empty: ${outputDirectory}.`);
  }
  await mkdir(outputDirectory, { recursive: true });
  await verifyAndCopyAssets(
    macDirectory,
    outputDirectory,
    macAssets,
  );
  await verifyAndCopyAssets(
    windowsDirectory,
    outputDirectory,
    windowsAssets,
  );
  return outputDirectory;
}

async function main() {
  const tag = process.env.RELEASE_TAG ?? "";
  const version = tag.startsWith("app-v") ? tag.slice(5) : "";
  const repository = process.env.RELEASE_REPOSITORY ?? "";
  const outputDirectory = path.resolve(
    repositoryRoot,
    process.argv[2] ?? "release-assets",
  );
  const macDirectory = path.resolve(
    repositoryRoot,
    process.argv[3] ?? "release-macos-assets",
  );
  const windowsDirectory = path.resolve(
    repositoryRoot,
    process.argv[4] ?? "release-windows-assets",
  );
  await createReleaseAssets(outputDirectory, macDirectory, windowsDirectory);
  const macSignature = await readFile(
    path.join(outputDirectory, macAssets[2]),
    "utf8",
  );
  const windowsSignature = await readFile(
    path.join(outputDirectory, windowsAssets[1]),
    "utf8",
  );
  const macArtifact = await readFile(
    path.join(outputDirectory, "MathBFF-macos-universal.app.tar.gz"),
  );
  const windowsArtifact = await readFile(
    path.join(outputDirectory, "MathBFF-windows-x86_64-setup.exe"),
  );
  const tauriConfig = JSON.parse(
    await readFile(
      path.join(repositoryRoot, "app", "src-tauri", "tauri.conf.json"),
      "utf8",
    ),
  );
  const manifest = createLatestManifest({
    version,
    tag,
    repository,
    publicKey: tauriConfig.plugins.updater.pubkey,
    artifacts: {
      mac: { bytes: macArtifact, signature: macSignature },
      windows: { bytes: windowsArtifact, signature: windowsSignature },
    },
  });
  await writeFile(
    path.join(outputDirectory, "latest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  console.log(
    "Verified release asset hashes and updater signatures; generated latest.json.",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

