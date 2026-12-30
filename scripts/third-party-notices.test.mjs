import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  createKaTeXFontNotice,
  formatNotices,
} from "./third-party-notices.mjs";
import * as noticeGenerator from "./third-party-notices.mjs";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const webview2LicenseSha256 =
  "0af8f1b807512aae39c2ac1aa4d0cae65cabecb6fd554b8439a5162a0d6eca55";
const webview2SdkVersion = "1.0.3800.47";

test("formats a package licence identifier and its full notice text", () => {
  const notices = formatNotices([
    {
      name: "react",
      version: "19.3.1",
      license: "MIT",
      source: "https://www.npmjs.com/package/react/v/19.3.1",
      licenseTexts: [{ name: "LICENSE", text: "Permission is hereby granted." }],
    },
  ]);

  assert.match(notices, /react@19\.3\.1/);
  assert.match(notices, /MIT/);
  assert.match(notices, /Permission is hereby granted\./);
});

test("rejects a package with neither licence identifier nor licence text", () => {
  assert.throws(
    () =>
      formatNotices([
        {
          name: "unknown-package",
          version: "1.0.0",
          source: "https://example.invalid/package",
          licenseTexts: [],
        },
      ]),
    /no licence identifier or licence text/,
  );
});

test("rejects a package with a licence identifier but no licence text", () => {
  assert.throws(
    () =>
      formatNotices([
        {
          ecosystem: "Rust crate",
          name: "missing-license-text",
          version: "1.0.0",
          license: "MIT",
          source: "https://crates.io/crates/missing-license-text/1.0.0",
          licenseTexts: [],
        },
      ]),
    /has no licence text/,
  );
});

test("prints the upstream source URL for fallback licence text", () => {
  const notices = formatNotices([
    {
      ecosystem: "Rust crate",
      name: "selectors",
      version: "0.41.0",
      license: "MPL-2.0",
      source: "https://crates.io/crates/selectors/0.41.0",
      licenseDeclarationSource:
        "https://github.com/servo/stylo/blob/34d25f741765a0bdb894f8271852e633299352d8/selectors/Cargo.toml",
      licenseTextSource: "https://www.mozilla.org/MPL/2.0/",
      licenseTexts: [
        {
          name: "LICENSE (bundled fallback)",
          text: "Mozilla Public License Version 2.0\n",
        },
      ],
    },
  ]);

  assert.match(
    notices,
    /Licence declaration source: https:\/\/github\.com\/servo\/stylo\/blob\/34d25f741765a0bdb894f8271852e633299352d8\/selectors\/Cargo\.toml/,
  );
  assert.match(
    notices,
    /Licence text source: https:\/\/www\.mozilla\.org\/MPL\/2\.0\//,
  );
});

test("does not mistake source files named copying.rs for licence text", () => {
  assert.equal(noticeGenerator.isLicenseTextFilename?.("copying.rs"), false);
  assert.equal(noticeGenerator.isLicenseTextFilename?.("COPYING"), true);
  assert.equal(
    noticeGenerator.isLicenseTextFilename?.("LICENSE-MIT.txt"),
    true,
  );
});

test("adds the separate MIT notice for the KaTeX font files", () => {
  const fontNotice = createKaTeXFontNotice({
    version: "0.19.2",
    license: "MIT",
    licenseTexts: [
      {
        name: "LICENSE",
        text: [
          "The MIT License (MIT)",
          "",
          "Copyright (c) 2013-2020 Khan Academy and other contributors",
          "",
          "Permission is hereby granted, free of charge, to any person obtaining a copy",
          "of this software and associated documentation files (the \"Software\"), to deal",
          "in the Software without restriction.",
        ].join("\n"),
      },
    ],
  });

  assert.equal(fontNotice.name, "KaTeX fonts");
  assert.equal(fontNotice.version, "0.19.2");
  assert.equal(fontNotice.license, "MIT");
  assert.equal(
    fontNotice.licenseTexts[0].text.split("\n")[2],
    "Copyright (c) 2018 Khan Academy",
  );
  assert.match(fontNotice.source, /github\.com\/KaTeX\/katex-fonts/);
});

test("includes the verbatim pinned WebView2 loader licence for Windows only", async () => {
  const cargoLock = await readFile(
    path.join(repositoryRoot, "app", "src-tauri", "Cargo.lock"),
    "utf8",
  );
  assert.match(
    cargoLock,
    /^name = "webview2-com-sys"\r?\nversion = "0\.39\.1"$/m,
    "Review the WebView2 NuGet SDK version when this crate version changes.",
  );

  const fallbackDirectory = path.join(
    repositoryRoot,
    "scripts",
    "third-party-license-fallbacks",
  );
  const fallbackFiles = await readdir(fallbackDirectory);
  let officialLicense;
  for (const filename of fallbackFiles) {
    const text = await readFile(path.join(fallbackDirectory, filename));
    if (createHash("sha256").update(text).digest("hex") === webview2LicenseSha256) {
      officialLicense = text;
      break;
    }
  }
  assert.ok(
    officialLicense,
    `Commit the verbatim LICENSE.txt from Microsoft.Web.WebView2 ${webview2SdkVersion}.`,
  );

  const { destination } = await noticeGenerator.generateThirdPartyNotices();
  const notices = await readFile(destination, "utf8");
  const webview2Entries = [
    ...notices.matchAll(
      new RegExp(
        `^- [^\\n]*WebView2[^\\n]*${webview2SdkVersion}[^\\n]*\\r?\\n\\s+Targets: ([^\\r\\n]+)$`,
        "gm",
      ),
    ),
  ];

  assert.equal(webview2Entries.length, 1);
  assert.equal(webview2Entries[0][1], "Windows x86_64.");
  assert.ok(notices.includes(officialLicense.toString("utf8").trim()));
});

test("adds the Microsoft WebView2 SDK licence for the pinned static loader", () => {
  const licenseText = "Microsoft WebView2 SDK terms\n";
  const createNotice = noticeGenerator.createWebView2SdkNotice;
  const loaderSha256 =
    "89c6b872783b8f6c3cedbff618adb42082d455c615453ae10cfc753f1e8f25d8";
  assert.equal(typeof createNotice, "function");

  const notice = createNotice({
    crateVersion: "0.39.1",
    loaderSha256,
    licenseText,
  });

  assert.equal(notice.name, "Microsoft.Web.WebView2");
  assert.equal(notice.version, "1.0.3800.47");
  assert.match(notice.source, /nuget\.org\/packages\/Microsoft\.Web\.WebView2\/1\.0\.3800\.47/);
  assert.equal(notice.licenseTexts[0].name, "LICENSE.txt");
  assert.equal(notice.licenseTexts[0].text, licenseText);
  assert.throws(
    () => createNotice({ crateVersion: "0.39.2", loaderSha256, licenseText }),
    /bundled WebView2 loader version is not verified/,
  );
  assert.throws(
    () =>
      createNotice({
      crateVersion: "0.39.1",
      loaderSha256: "changed loader",
      licenseText,
      }),
    /bundled WebView2 loader version is not verified/,
  );
});

test("includes both Rust standard-library licence texts", () => {
  const createNotice = noticeGenerator.createRustStandardLibraryNotice;
  assert.equal(typeof createNotice, "function");

  const notice = createNotice({
    mitLicense: "Rust MIT terms",
    apacheLicense: "Rust Apache terms",
  });

  assert.equal(notice.name, "standard library");
  assert.equal(notice.version, "1.100.0");
  assert.equal(notice.license, "MIT OR Apache-2.0");
  assert.deepEqual(
    notice.licenseTexts.map(({ name, text }) => [name, text]),
    [
      ["LICENSE-MIT", "Rust MIT terms"],
      ["LICENSE-APACHE", "Rust Apache terms"],
    ],
  );
  assert.throws(
    () => createNotice({ mitLicense: "Rust MIT terms", apacheLicense: " " }),
    /licence fallback is incomplete/,
  );
});
