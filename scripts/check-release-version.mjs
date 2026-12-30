import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export function verifyReleaseVersion({ tag, appVersion, cargoVersion }) {
  const match = /^app-v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(
    tag,
  );
  if (!match) {
    throw new Error("Tag must use the app-vMAJOR.MINOR.PATCH format.");
  }
  const tagVersion = match[0].slice(5);
  if (tagVersion !== appVersion || tagVersion !== cargoVersion) {
    throw new Error(
      `Version mismatch: tag=${tagVersion}, app=${appVersion}, Cargo=${cargoVersion}.`,
    );
  }
  return tagVersion;
}

async function main() {
  const tag = process.env.RELEASE_TAG ?? "";
  const appPackage = JSON.parse(
    await readFile(path.join(repositoryRoot, "app", "package.json"), "utf8"),
  );
  const cargoManifest = await readFile(
    path.join(repositoryRoot, "app", "src-tauri", "Cargo.toml"),
    "utf8",
  );
  const cargoVersion = /^\s*version\s*=\s*"([^"]+)"/m.exec(cargoManifest)?.[1];
  if (!cargoVersion) throw new Error("Cargo.toml package version is missing.");
  const version = verifyReleaseVersion({
    tag,
    appVersion: appPackage.version,
    cargoVersion,
  });
  console.log(`Release tag ${tag} matches app and Cargo version ${version}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
