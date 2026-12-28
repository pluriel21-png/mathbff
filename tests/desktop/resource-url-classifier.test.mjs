import { expect, test } from "vitest";
import { findUnapprovedResourceUrls } from "./resource-url-classifier.mjs";

const pageOrigin = "http://tauri.localhost";

test("allows the exact Tauri IPC origin and local resource protocols", () => {
  expect(
    findUnapprovedResourceUrls(
      [
        "http://tauri.localhost/assets/app.js",
        "http://ipc.localhost/plugin",
        "ipc://localhost/message",
        "tauri://localhost/assets/icon.png",
        "data:image/png;base64,abc",
      ],
      pageOrigin,
    ),
  ).toEqual([]);
});

test("rejects remote origins and IPC-looking hostnames", () => {
  expect(
    findUnapprovedResourceUrls(
      [
        "https://example.com/script.js",
        "http://example.com/image.png",
        "https://ipc.localhost/resource",
        "http://ipc.localhost:444/resource",
        "http://ipc.localhost.evil.com/resource",
        "http://evil.ipc.localhost/resource",
      ],
      pageOrigin,
    ),
  ).toEqual([
    "https://example.com/script.js",
    "http://example.com/image.png",
    "https://ipc.localhost/resource",
    "http://ipc.localhost:444/resource",
    "http://ipc.localhost.evil.com/resource",
    "http://evil.ipc.localhost/resource",
  ]);
});

test("rejects unrelated opaque-origin resources from a Tauri page", () => {
  expect(
    findUnapprovedResourceUrls(
      ["file:///x", "asset://evil/a"],
      "tauri://localhost",
    ),
  ).toEqual(["file:///x", "asset://evil/a"]);
});
