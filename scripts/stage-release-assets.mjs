import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const bundleDirectories = {
  macos: path.join(
    repositoryRoot,
    "app",
    "src-tauri",
    "target",
    "universal-apple-darwin",
    "release",
    "bundle",
  ),
  windows: path.join(
    repositoryRoot,
    "app",
    "src-tauri",
    "target",
    "release",
    "bundle",
    "nsis",
  ),
};
const assetNames = {
  macos: {
    app: "MathBFF-macos-universal.app.tar.gz",
    dmg: "MathBFF-macos-universal.dmg",
  },
  windows: {
    installer: "MathBFF-windows-x86_64-setup.exe",
  },
};
const unsignedAssets = {
  macos: [assetNames.macos.app, assetNames.macos.dmg],
  windows: [assetNames.windows.installer],
};
const signedAssets = {
  macos: [
    assetNames.macos.app,
    `${assetNames.macos.app}.sig`,
    assetNames.macos.dmg,
  ],
  windows: [
    assetNames.windows.installer,
    `${assetNames.windows.installer}.sig`,
  ],
};

async function findFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isFile()) files.push(filename);
    if (entry.isDirectory()) files.push(...(await findFiles(filename)));
  }
  return files;
}

function exactlyOne(files, predicate, description) {
  const matches = files.filter(predicate);
  if (matches.length !== 1) {
    throw new Error(
      `Expected one ${description}, found ${matches.length}.`,
    );
  }
  return matches[0];
}

function runTar(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn("tar", args, { env, stdio: "ignore" });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`tar exited with status ${code}.`));
    });
  });
}

export async function createMacosUpdaterArchive(
  appBundlePath,
  archivePath,
) {
  const appBundle = path.resolve(appBundlePath);
  const destination = path.resolve(archivePath);
  if (path.basename(appBundle) !== "MathBFF.app") {
    throw new Error("The macOS updater archive must contain MathBFF.app.");
  }
  if (!(await stat(appBundle)).isDirectory()) {
    throw new Error("The macOS updater app bundle is not a directory.");
  }
  if (!destination.endsWith(".app.tar.gz")) {
    throw new Error("The macOS updater archive must use the .app.tar.gz suffix.");
  }

  await runTar(
    [
      "-czf",
      destination,
      "-C",
      path.dirname(appBundle),
      path.basename(appBundle),
    ],
    { ...process.env, COPYFILE_DISABLE: "1" },
  );
}

function checksumRows(filenames, hashes) {
  return filenames
    .map((filename) => `${hashes.get(filename)}  ${filename}`)
    .sort()
    .join("\n");
}

async function writeChecksums(directory, filenames) {
  const hashes = new Map();
  for (const filename of filenames) {
    const bytes = await readFile(path.join(directory, filename));
    hashes.set(filename, createHash("sha256").update(bytes).digest("hex"));
  }
  await writeFile(
    path.join(directory, "SHA256SUMS.txt"),
    `${checksumRows(filenames, hashes)}\n`,
    "utf8",
  );
}

async function verifyChecksums(directory, filenames) {
  const entries = await readdir(directory);
  if (
    entries.sort().join("\n") !==
    [...filenames, "SHA256SUMS.txt"].sort().join("\n")
  ) {
    throw new Error(`Unexpected release assets in ${directory}.`);
  }

  const checksumLines = (await readFile(
    path.join(directory, "SHA256SUMS.txt"),
    "utf8",
  ))
    .trim()
    .split(/\r?\n/);
  if (checksumLines.length !== filenames.length) {
    throw new Error(`Invalid SHA256SUMS.txt in ${directory}.`);
  }
  const checksums = new Map();
  for (const line of checksumLines) {
    const match = /^([a-f0-9]{64})\x20{2}([A-Za-z0-9._-]+)$/.exec(line);
    if (!match || checksums.has(match[2])) {
      throw new Error(`Invalid checksum entry in ${directory}.`);
    }
    checksums.set(match[2], match[1]);
  }
  if (filenames.some((filename) => !checksums.has(filename))) {
    throw new Error(`A release asset checksum is missing in ${directory}.`);
  }

  for (const filename of filenames) {
    const bytes = await readFile(path.join(directory, filename));
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== checksums.get(filename)) {
      throw new Error(`SHA-256 mismatch for ${filename}.`);
    }
  }
}

export async function verifyUnsignedReleaseChecksums(platform, directory) {
  const filenames = unsignedAssets[platform];
  if (!filenames) {
    throw new Error(`Unsupported release platform: ${platform}.`);
  }
  await verifyChecksums(directory, filenames);
}

export async function refreshReleaseChecksums(platform, directory) {
  const unsignedFiles = unsignedAssets[platform];
  const signedFiles = signedAssets[platform];
  if (!unsignedFiles || !signedFiles) {
    throw new Error(`Unsupported release platform: ${platform}.`);
  }
  const files = await readdir(directory);
  if (
    files.filter((filename) => filename !== "SHA256SUMS.txt").sort().join("\n") !==
    [...signedFiles].sort().join("\n")
  ) {
    throw new Error(`Unexpected signed release assets in ${directory}.`);
  }
  await writeChecksums(directory, signedFiles);
}

async function stage(platform) {
  if (!(platform in bundleDirectories)) {
    throw new Error(`Unsupported release platform: ${platform}.`);
  }
  const files = await findFiles(bundleDirectories[platform]);
  const destinationDirectory = path.join(
    repositoryRoot,
    "app",
    "src-tauri",
    "target",
    "release-assets",
    platform,
  );
  await mkdir(destinationDirectory, { recursive: true });
  if ((await readdir(destinationDirectory)).length > 0) {
    throw new Error(
      `Release asset directory is not empty: ${destinationDirectory}.`,
    );
  }

  const staged = [];
  if (platform === "macos") {
    const appBundlePath = path.join(bundleDirectories.macos, "macos", "MathBFF.app");
    const appArchive = path.join(
      destinationDirectory,
      assetNames.macos.app,
    );
    await createMacosUpdaterArchive(appBundlePath, appArchive);
    const dmg = exactlyOne(
      files,
      (filename) => filename.endsWith(".dmg"),
      "macOS first-install DMG",
    );
    staged.push([dmg, assetNames.macos.dmg]);
  } else {
    const installerFiles = files.filter((filename) =>
      filename.toLowerCase().endsWith(".exe"),
    );
    const installer = exactlyOne(
      installerFiles,
      (filename) => filename.toLowerCase().endsWith(".exe"),
      "Windows NSIS installer",
    );
    if (path.dirname(installer) !== bundleDirectories.windows) {
      throw new Error("Unexpected Windows NSIS bundle directory.");
    }
    staged.push([installer, assetNames.windows.installer]);
  }

  for (const [source, filename] of staged) {
    await copyFile(source, path.join(destinationDirectory, filename));
  }
  const checksummedFiles =
    platform === "macos"
      ? [assetNames.macos.app, assetNames.macos.dmg]
      : [assetNames.windows.installer];
  await writeChecksums(destinationDirectory, checksummedFiles);
  console.log(`Staged unsigned ${platform} release assets.`);
}

async function main() {
  const [command, platform, directory] = process.argv.slice(2);
  if (command === "verify-unsigned") {
    if (!directory) {
      throw new Error("An unsigned asset directory is required to verify hashes.");
    }
    await verifyUnsignedReleaseChecksums(platform, path.resolve(directory));
    console.log(`Verified unsigned ${platform} release asset hashes.`);
    return;
  }
  if (command === "refresh-checksums") {
    if (!directory) {
      throw new Error("A signed asset directory is required to refresh checksums.");
    }
    await refreshReleaseChecksums(platform, path.resolve(directory));
    console.log(`Updated signed ${platform} release asset hashes.`);
    return;
  }
  await stage(command ?? "");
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
