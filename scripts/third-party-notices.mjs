import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  readdir,
  readFile,
  rename,
  mkdir,
  writeFile,
  rm,
} from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "..");
const appRoot = path.join(repositoryRoot, "app");
const licenseFallbackDirectory = path.join(
  scriptDirectory,
  "third-party-license-fallbacks",
);
const cargoTargets = [
  ["aarch64-apple-darwin", "macOS arm64"],
  ["x86_64-apple-darwin", "macOS x86_64"],
  ["x86_64-pc-windows-msvc", "Windows x86_64"],
];
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx", ".css"]);
const importPattern =
  /(?:\bfrom\s*|\bimport\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;
const licenseFilename = /^(?:licen[cs]e|copying|notice)(?:$|[-_.])/i;
const katexCopyright =
  "Copyright (c) 2013-2020 Khan Academy and other contributors";
const webview2StaticLoader = {
  crateVersion: "0.39.1",
  sdkVersion: "1.0.3800.47",
  loaderSha256:
    "89c6b872783b8f6c3cedbff618adb42082d455c615453ae10cfc753f1e8f25d8",
};
const nonTextExtensions = new Set([
  ...sourceExtensions,
  ".c",
  ".cc",
  ".cpp",
  ".cs",
  ".go",
  ".h",
  ".hh",
  ".hpp",
  ".java",
  ".json",
  ".kt",
  ".lock",
  ".m",
  ".mm",
  ".php",
  ".py",
  ".rb",
  ".rs",
  ".sh",
  ".sql",
  ".swift",
  ".toml",
  ".xml",
  ".yaml",
  ".yml",
]);
const objc2LicenseTextSource =
  "https://github.com/madsmtm/objc2/blob/ee9a7ada2131f5944b8750428e265c15632f2a19/LICENSE-MIT.txt";
const objc2Licenses = [
  ["block2@0.6.2", "b4167b582b2f75f9a1be75495c41b765344fd03c", false],
  ["dispatch2@0.3.1", "8852b424193ca41602281b3d7540d7c8ed51e49a", true],
  ["objc2@0.6.5", "d7d2fa23ceaa5e6096c923b081040e5d81b3b9df", false],
  ["objc2-encode@4.1.0", "8d214f5477365ffcbcbb7de058c86ed9a518efb7", false],
  ["objc2-exception-helper@0.1.1", "8d214f5477365ffcbcbb7de058c86ed9a518efb7", true],
  ["objc2-app-kit@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-core-foundation@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-core-graphics@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-foundation@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", false],
  ["objc2-io-surface@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-osa-kit@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-quartz-core@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
  ["objc2-web-kit@0.3.2", "7b1abfd750a2cacaea71d6a56ecfb83cb7de560b", true],
].map(([packageId, commit, chosen]) => [
  packageId,
  {
    filename: "objc2-MIT.txt",
    selectedLicense: chosen ? "MIT (selected licence option)" : null,
    declarationSource: `https://github.com/madsmtm/objc2/blob/${commit}/LICENSE.md`,
    textSource: objc2LicenseTextSource,
  },
]);
const rustLicenseFallbacks = new Map([
  ...objc2Licenses,
  [
    "alloc-stdlib@0.3.0",
    {
      filename: "alloc-stdlib-BSD-3-Clause.txt",
      selectedLicense: null,
      declarationSource:
        "https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/alloc-stdlib/Cargo.toml",
      textSource:
        "https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE",
    },
  ],
  [
    "selectors@0.41.0",
    {
      filename: "selectors-MPL-2.0.txt",
      selectedLicense: null,
      declarationSource:
        "https://github.com/servo/stylo/blob/34d25f741765a0bdb894f8271852e633299352d8/selectors/Cargo.toml",
      textSource: "https://www.mozilla.org/MPL/2.0/",
    },
  ],
  [
    "tauri-plugin@2.8.1",
    {
      filename: "tauri-plugin-MIT.txt",
      selectedLicense: "MIT (selected licence option)",
      declarationSource:
        "https://github.com/tauri-apps/tauri/blob/e8a798648533627cda58889c09ec970a47e56dc8/crates/tauri-plugin/Cargo.toml",
      textSource:
        "https://github.com/tauri-apps/tauri/blob/e8a798648533627cda58889c09ec970a47e56dc8/LICENSE-MIT",
    },
  ],
  [
    "webview2-com@0.39.1",
    {
      filename: "webview2-com-MIT.txt",
      selectedLicense: null,
      declarationSource:
        "https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/crates/webview2-com/Cargo.toml",
      textSource:
        "https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE",
    },
  ],
  [
    "webview2-com-macros@0.8.1",
    {
      filename: "webview2-com-MIT.txt",
      selectedLicense: null,
      declarationSource:
        "https://github.com/wravery/webview2-rs/blob/dffa41a8a46d3f5565eefbff2de57d38d399f158/crates/callback-macros/Cargo.toml",
      textSource:
        "https://github.com/wravery/webview2-rs/blob/dffa41a8a46d3f5565eefbff2de57d38d399f158/LICENSE",
    },
  ],
  [
    "webview2-com-sys@0.39.1",
    {
      filename: "webview2-com-MIT.txt",
      selectedLicense: null,
      declarationSource:
        "https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/crates/bindings/Cargo.toml",
      textSource:
        "https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE",
    },
  ],
]);

function packageNameFromSpecifier(specifier) {
  if (
    specifier.startsWith(".") ||
    specifier.startsWith("/") ||
    specifier.startsWith("#") ||
    specifier.startsWith("node:") ||
    specifier.startsWith("virtual:")
  ) {
    return null;
  }
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

async function sourcePackages() {
  const found = new Set();
  const roots = [
    "app/src",
    "packages/domain/src",
    "packages/content/src",
  ].map((relative) => path.join(repositoryRoot, relative));

  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (
        entry.name.startsWith(".") ||
        entry.name === "__tests__" ||
        entry.name === "vite-preview-plugin.ts"
      ) {
        continue;
      }
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(filename);
      } else if (
        entry.isFile() &&
        sourceExtensions.has(path.extname(entry.name)) &&
        !/\.(?:test|spec)\.[^.]+$/.test(entry.name)
      ) {
        const source = await readFile(filename, "utf8");
        for (const match of source.matchAll(importPattern)) {
          const packageName = packageNameFromSpecifier(match[1]);
          if (packageName) found.add(packageName);
        }
      }
    }
  }

  for (const root of roots) await visit(root);
  return found;
}

function readPackageLock() {
  return JSON.parse(
    readFileSync(path.join(repositoryRoot, "package-lock.json"), "utf8"),
  );
}

function workspacePackageNames(rootPackage) {
  const names = new Set([rootPackage.name]);
  for (const workspace of rootPackage.workspaces ?? []) {
    const manifestPath = path.join(repositoryRoot, workspace, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    names.add(manifest.name);
  }
  return names;
}

function resolveLockLocation(lock, packageName, parentLocation = "") {
  if (parentLocation) {
    const levels = parentLocation.split("/node_modules/");
    for (let count = levels.length; count > 0; count -= 1) {
      const base = levels.slice(0, count).join("/node_modules/");
      const candidate = `${base}/node_modules/${packageName}`;
      if (lock.packages[candidate]) return candidate;
    }
  }
  const rootCandidate = `node_modules/${packageName}`;
  return lock.packages[rootCandidate] ? rootCandidate : null;
}

async function npmPackages() {
  const lock = readPackageLock();
  const rootPackage = JSON.parse(
    readFileSync(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  const workspaces = workspacePackageNames(rootPackage);
  const pending = [...(await sourcePackages())];
  const visited = new Set();
  const results = [];

  while (pending.length > 0) {
    const packageName = pending.pop();
    if (workspaces.has(packageName)) continue;
    const location = resolveLockLocation(lock, packageName);
    if (!location) {
      throw new Error(
        `Imported npm package "${packageName}" is missing from package-lock.json.`,
      );
    }
    if (visited.has(location)) continue;
    visited.add(location);

    const packageDirectory = path.join(repositoryRoot, location);
    const manifestPath = path.join(packageDirectory, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const lockEntry = lock.packages[location];
    for (const dependencyName of Object.keys({
      ...lockEntry.dependencies,
      ...lockEntry.optionalDependencies,
    })) {
      if (workspaces.has(dependencyName)) continue;
      const dependencyLocation = resolveLockLocation(
        lock,
        dependencyName,
        location,
      );
      if (dependencyLocation) {
        pending.push(dependencyName);
      } else if (!lockEntry.optionalDependencies?.[dependencyName]) {
        throw new Error(
          `Dependency "${dependencyName}" of ${manifest.name}@${manifest.version} is missing from package-lock.json.`,
        );
      }
    }

    const declaredLicense =
      typeof manifest.license === "string"
        ? manifest.license
        : manifest.license?.type ??
          manifest.licenses?.map((item) => item.type).filter(Boolean).join(" OR ");
    const licenseTexts = await findLicenseTexts(
      packageDirectory,
      null,
      manifest.name === "jsxgraph",
    );
    if (manifest.name === "jsxgraph" && licenseTexts.length === 0) {
      throw new Error("JSXGraph's selected MIT licence text is missing.");
    }
    const npmPackage = {
      ecosystem: "npm",
      name: manifest.name,
      version: manifest.version,
      license: declaredLicense,
      selectedLicense:
        manifest.name === "jsxgraph" ? "MIT (selected licence option)" : null,
      source: `https://www.npmjs.com/package/${encodeURIComponent(manifest.name)}/v/${manifest.version}`,
      target: null,
      licenseTexts,
    };
    results.push(npmPackage);
    if (manifest.name === "katex") {
      results.push(createKaTeXFontNotice(npmPackage));
    }
  }

  return results;
}

export function createKaTeXFontNotice(katexPackage) {
  const katexText = katexPackage.licenseTexts.find(
    (licenseText) => licenseText.name === "LICENSE",
  )?.text;
  if (
    katexPackage.license !== "MIT" ||
    !katexText?.startsWith("The MIT License (MIT)\n\n") ||
    !katexText.includes(katexCopyright)
  ) {
    throw new Error(
      "Cannot derive the KaTeX font MIT notice from the installed KaTeX licence.",
    );
  }

  return {
    ecosystem: "npm font assets",
    name: "KaTeX fonts",
    version: katexPackage.version,
    license: "MIT",
    selectedLicense: null,
    source: "https://github.com/KaTeX/katex-fonts/blob/master/LICENSE",
    target: null,
    licenseTexts: [
      {
        name: "LICENSE (bundled fonts)",
        text: katexText.replace(katexCopyright, "Copyright (c) 2018 Khan Academy"),
      },
    ],
  };
}

export function createWebView2SdkNotice({
  crateVersion,
  loaderSha256,
  licenseText,
}) {
  if (
    crateVersion !== webview2StaticLoader.crateVersion ||
    loaderSha256 !== webview2StaticLoader.loaderSha256
  ) {
    throw new Error(
      "The bundled WebView2 loader version is not verified; update its SDK licence notice.",
    );
  }
  if (!licenseText.trim()) {
    throw new Error("The Microsoft.Web.WebView2 SDK licence fallback is empty.");
  }

  return {
    ecosystem: "Microsoft NuGet package",
    name: "Microsoft.Web.WebView2",
    version: webview2StaticLoader.sdkVersion,
    license: null,
    selectedLicense: null,
    licenseTextSource:
      "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3800.47/microsoft.web.webview2.1.0.3800.47.nupkg",
    source:
      "https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47",
    target: ["Windows x86_64"],
    licenseTexts: [{ name: "LICENSE.txt", text: licenseText }],
  };
}

export function createRustStandardLibraryNotice({ mitLicense, apacheLicense }) {
  if (!mitLicense.trim() || !apacheLicense.trim()) {
    throw new Error("The Rust standard library licence fallback is incomplete.");
  }

  return {
    ecosystem: "Rust toolchain",
    name: "standard library",
    version: "1.100.0",
    license: "MIT OR Apache-2.0",
    selectedLicense: null,
    source: "https://github.com/rust-lang/rust/tree/1.100.0",
    target: cargoTargets.map(([, label]) => label),
    licenseTexts: [
      { name: "LICENSE-MIT", text: mitLicense.trim() },
      { name: "LICENSE-APACHE", text: apacheLicense.trim() },
    ],
  };
}

export function isLicenseTextFilename(filename) {
  const basename = path.basename(filename);
  return (
    licenseFilename.test(basename) &&
    !nonTextExtensions.has(path.extname(basename).toLowerCase())
  );
}

async function findLicenseTexts(packageDirectory, declaredLicenseFile, jsxgraph) {
  const files = [];
  if (declaredLicenseFile) {
    const resolved = path.resolve(packageDirectory, declaredLicenseFile);
    if (!resolved.startsWith(`${path.resolve(packageDirectory)}${path.sep}`)) {
      throw new Error(`Licence file escapes its package directory: ${resolved}`);
    }
    if (!nonTextExtensions.has(path.extname(resolved).toLowerCase())) {
      files.push(resolved);
    }
  } else {
    async function visit(directory, depth) {
      if (depth < 0) return;
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isFile() && isLicenseTextFilename(entry.name)) {
          files.push(filename);
        } else if (entry.isDirectory() && depth > 0) {
          await visit(filename, depth - 1);
        }
      }
    }
    await visit(packageDirectory, 2);
  }

  const selected = jsxgraph
    ? files.filter((filename) => /license[._-]mit(?:[._-]|$)/i.test(path.basename(filename)))
    : files;
  const uniqueFiles = [...new Set(selected)].sort();
  const texts = [];
  for (const filename of uniqueFiles) {
    const text = (await readFile(filename, "utf8")).trim();
    if (text) texts.push({ name: path.relative(packageDirectory, filename), text });
  }
  return texts;
}

function rustPackageGraph(metadata) {
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const visited = new Set();

  function visit(packageId) {
    if (visited.has(packageId)) return;
    visited.add(packageId);
    const node = nodes.get(packageId);
    if (!node) return;
    for (const dependency of node.deps ?? []) {
      const kinds = dependency.dep_kinds ?? [];
      if (kinds.length === 0 || kinds.some((kind) => kind.kind !== "dev")) {
        visit(dependency.pkg);
      }
    }
  }

  visit(metadata.resolve.root);
  return [...visited]
    .map((packageId) => packages.get(packageId))
    .filter((pkg) => pkg?.source);
}

async function rustPackages() {
  const packages = new Map();
  let webview2SdkNoticeAdded = false;
  for (const [targetTriple, label] of cargoTargets) {
    const output = execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--format-version",
        "1",
        "--manifest-path",
        path.join(appRoot, "src-tauri", "Cargo.toml"),
        "--filter-platform",
        targetTriple,
      ],
      {
        cwd: repositoryRoot,
        encoding: "utf8",
        maxBuffer: 128 * 1024 * 1024,
      },
    );
    const metadata = JSON.parse(output);
    for (const pkg of rustPackageGraph(metadata)) {
      const key = `${pkg.name}@${pkg.version}:${pkg.source}`;
      const existing = packages.get(key);
      if (existing) {
        existing.target.push(label);
        continue;
      }
      const packageDirectory = path.dirname(pkg.manifest_path);
      let licenseTexts = await findLicenseTexts(
        packageDirectory,
        pkg.license_file,
        false,
      );
      let selectedLicense = null;
      let licenseDeclarationSource = null;
      let licenseTextSource = null;
      if (licenseTexts.length === 0) {
        const fallback = rustLicenseFallbacks.get(`${pkg.name}@${pkg.version}`);
        if (!fallback) {
          throw new Error(
            `Rust crate ${pkg.name}@${pkg.version} has no licence text and no pinned fallback.`,
          );
        }
        const text = await readFile(
          path.join(licenseFallbackDirectory, fallback.filename),
          "utf8",
        );
        if (!text.trim()) {
          throw new Error(
            `Rust crate ${pkg.name}@${pkg.version} has an empty licence fallback.`,
          );
        }
        licenseTexts = [
          { name: `LICENSE (${fallback.filename})`, text: text.trim() },
        ];
        selectedLicense = fallback.selectedLicense;
        licenseDeclarationSource = fallback.declarationSource;
        licenseTextSource = fallback.textSource;
      }
      packages.set(key, {
        ecosystem: "Rust crate",
        name: pkg.name,
        version: pkg.version,
        license: pkg.license,
        selectedLicense,
        licenseDeclarationSource,
        licenseTextSource,
        source: `https://crates.io/crates/${encodeURIComponent(pkg.name)}/${pkg.version}`,
        target: [label],
        licenseTexts,
      });
      if (pkg.name === "webview2-com-sys") {
        const loaderPath = path.join(
          packageDirectory,
          "x64",
          "WebView2LoaderStatic.lib",
        );
        const loaderSha256 = createHash("sha256")
          .update(await readFile(loaderPath))
          .digest("hex");
        const sdkLicenseText = await readFile(
          path.join(licenseFallbackDirectory, "microsoft-webview2-sdk-LICENSE.txt"),
          "utf8",
        );
        const sdkNotice = createWebView2SdkNotice({
          crateVersion: pkg.version,
          loaderSha256,
          licenseText: sdkLicenseText,
        });
        packages.set(
          `${sdkNotice.name}@${sdkNotice.version}:nuget`,
          sdkNotice,
        );
        webview2SdkNoticeAdded = true;
      }
    }
  }
  if (!webview2SdkNoticeAdded) {
    throw new Error(
      "The Windows dependency graph did not contain the expected static WebView2 loader.",
    );
  }
  return [...packages.values()];
}

async function rustStandardLibraryNotice() {
  const [mitLicense, apacheLicense] = await Promise.all([
    readFile(
      path.join(licenseFallbackDirectory, "rust-stdlib-LICENSE-MIT.txt"),
      "utf8",
    ),
    readFile(
      path.join(licenseFallbackDirectory, "rust-stdlib-LICENSE-APACHE.txt"),
      "utf8",
    ),
  ]);
  return createRustStandardLibraryNotice({ mitLicense, apacheLicense });
}

export function formatNotices(packages) {
  const sortedPackages = [...packages].sort(
    (left, right) =>
      left.ecosystem.localeCompare(right.ecosystem) ||
      left.name.localeCompare(right.name) ||
      left.version.localeCompare(right.version),
  );
  for (const pkg of sortedPackages) {
    const hasLicenseText = (pkg.licenseTexts ?? []).some(
      (licenseText) =>
        typeof licenseText.text === "string" && licenseText.text.trim(),
    );
    if (!pkg.license && !hasLicenseText) {
      throw new Error(
        `${pkg.ecosystem} ${pkg.name}@${pkg.version} has no licence identifier or licence text.`,
      );
    }
    if (!hasLicenseText) {
      throw new Error(
        `${pkg.ecosystem} ${pkg.name}@${pkg.version} has no licence text.`,
      );
    }
  }

  const lines = [
    "THIRD-PARTY NOTICES",
    "",
    "Generated at desktop build time from package-lock.json, installed npm packages and Cargo metadata.",
    "The application is GPL-3.0-or-later; third-party components retain their own licences.",
    "",
    "Packages",
    "--------",
  ];
  const textGroups = new Map();

  for (const pkg of sortedPackages) {
    const packageId = `${pkg.name}@${pkg.version}`;
    const licenseDescription = pkg.selectedLicense
      ? `${pkg.selectedLicense} (declared ${pkg.license ?? "licence text"})`
      : (pkg.license ?? "identifier not declared; see included licence text");
    lines.push(
      `- ${pkg.ecosystem} ${packageId} — Licence: ${licenseDescription}.`,
    );
    if (pkg.target?.length) {
      lines.push(`  Targets: ${[...new Set(pkg.target)].sort().join(", ")}.`);
    }
    if (pkg.licenseDeclarationSource) {
      lines.push(`  Licence declaration source: ${pkg.licenseDeclarationSource}`);
    }
    if (pkg.licenseTextSource) {
      lines.push(`  Licence text source: ${pkg.licenseTextSource}`);
    }
    if (pkg.name === "katex") {
      lines.push("  Includes the KaTeX fonts shipped in the npm package.");
    }
    lines.push(`  Source: ${pkg.source}`);

    for (const licenseText of pkg.licenseTexts ?? []) {
      const digest = createHash("sha256").update(licenseText.text).digest("hex");
      const group = textGroups.get(digest) ?? {
        text: licenseText.text,
        references: new Set(),
      };
      group.references.add(`${packageId} — ${licenseText.name}`);
      textGroups.set(digest, group);
    }
  }

  lines.push("", "Licence texts", "-------------");
  if (textGroups.size === 0) {
    lines.push("No licence text files were included by the package sources.");
  }
  for (const [index, group] of [...textGroups.values()].entries()) {
    lines.push(
      "",
      `Text ${index + 1} (${[...group.references].sort().join("; ")})`,
      "",
      group.text,
    );
  }
  return `${lines.join("\n")}\n`;
}

export async function generateThirdPartyNotices() {
  const packages = [
    ...(await npmPackages()),
    ...(await rustPackages()),
    await rustStandardLibraryNotice(),
  ];
  const noticeText = formatNotices(packages);
  const destination = path.join(
    appRoot,
    "src-tauri",
    "resources",
    "THIRD-PARTY-NOTICES.txt",
  );
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, noticeText, { flag: "wx" });
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return { destination, packageCount: packages.length };
}

async function main() {
  const result = await generateThirdPartyNotices();
  console.log(
    `Generated ${result.packageCount} third-party notices at ${path.relative(repositoryRoot, result.destination)}.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

