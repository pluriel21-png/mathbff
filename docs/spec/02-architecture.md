# Architecture

## Overview

```text
Owner (VS Code + Copilot)
   │  content files, review, merge
   ▼
GitHub public repository ── CI ──► Releases (installers, latest.json)
                              └──► Pages (signed content index + packs)
                                        │ HTTPS, download only
                                        ▼
                    Desktop app (Tauri 2) on the student's computer
                    React UI ─ domain (TS) ─ ports ─ Rust commands
                                        │
                              SQLite + installed packs
                                        │
                          Student's iCloud/OneDrive/Drive folder
```

There is no application-operated server or learner account. Update and content requests go to GitHub: the provider receives network metadata such as an IP address, and a profile-specific request reveals the requested pseudonymous code. Backups go to the chosen folder and, if it is cloud-synced, to that provider. No learning progress is sent to the owner by the app.

## Stack

| Concern | Choice | Licence |
|---|---|---|
| UI | React + TypeScript (strict) + Vite | MIT |
| Desktop | Tauri 2 (updater, dialog plugins) | MIT/Apache-2.0 |
| Storage | SQLite via `rusqlite` with bundled SQLite | MIT |
| Scheduling | `ts-fsrs`, FSRS-7 | MIT |
| Equations | KaTeX, fonts bundled | MIT |
| Graphs, geometry | JSXGraph | MIT or LGPL (use MIT) |
| Schemas | Zod, exporting JSON Schema | MIT |
| Tests | Vitest, Playwright, `cargo test`, WebdriverIO Tauri service | MIT/Apache-2.0 |

Use Node 26.12.1 or later in the 26 line for tooling (owner decision): `ts-fsrs` v6 (the library version) requires Node 24 or later, and `@wdio/tauri-service` 2.0 requires that minimum in the 26 line. Create the scheduler with an explicit `version: 'FSRS-7'` (the model version) and pin the package version. Do not use the deprecated `fsrs()` / `FSRS` API, which runs FSRS-6.

## Repository layout

```text
app/                    React application
app/src-tauri/          Rust: storage, backup, content install, updater
packages/domain/        pure TS: checking, exercise level, scheduler, queue
packages/content/       Zod schemas, validator CLI, pack builder
content/                authored content (see 03)
docs/spec/              this specification
```

Use npm workspaces. The root mockups stay where they are.

## Ports

The UI and domain depend on interfaces only, so the whole app also runs in a plain browser with in-memory adapters for tests and content preview.

| Port | Desktop adapter | Test/preview adapter |
|---|---|---|
| `ProgressStore` | Rust + SQLite | memory |
| `ContentRepository` | installed packs | files from `content/` |
| `BackupTarget` | Rust, chosen folder | memory |
| `Updater` | Tauri updater + content sync | no-op |
| `Clock` | system | fixed |

No domain code calls `Date.now()` or `Math.random()` directly; inject clock and random source.

## Rust commands

Keep Rust small and free of learning rules. Indicative commands:

`record_reviews(reviews, cardStates)` (one transaction), `load_state()`, `mark_topic_seen`, `record_introduction`, `save_draft`, `export_backup`, `scan_backups`, `restore_backup`, `choose_backup_folder`, `sync_content`, `get_content`.

TypeScript computes each new FSRS state and exercise progression; Rust persists all reviews and states for one rating in a single transaction. This includes a single rating applied to several skills in a whole expert exercise. Seen topics and skill introductions are persisted locally and included in backups. Folder access stays in Rust, so the webview needs no general filesystem permission.

## Content delivery

1. On launch, then at most daily, fetch a single signed index envelope from GitHub Pages. Its JSON fields are `payloadBase64` (the exact UTF-8 index payload bytes encoded in Base64) and `signature` (the detached signature over those decoded bytes). Verify the decoded bytes rather than reserializing JSON, so a client cannot pair an index with a signature from a different deployment.
2. Verify the signature with the public key embedded in the app before using the payload. Reject an index sequence older than the last successfully installed sequence.
3. If the index requires a newer `minAppVersion`, retain the installed content and suggest updating the app.
4. Download the profile and changed packs to a temporary folder; verify their SHA-256 hashes and validate their schemas and references.
5. Install the complete set atomically, keeping the previous installed version for recovery. Never replace content during a session.
6. On a network, signature, hash, validation or installation failure, keep the previous content and show a status. Retry later; offline use remains available if content was installed previously.

The publisher uploads immutable, versioned profile and pack files before publishing the signed index, and retains files referenced by previously published indexes. Publishing an index never relies on a simultaneous replacement of several mutable files. A rollback is a new, higher index sequence pointing to verified compatible content. See [06](06-delivery-and-testing.md) for deployment tests.

Illustrative decoded index payload:

```json
{
  "schemaVersion": 1,
  "sequence": 12,
  "contentVersion": "2027.01.12-1",
  "minAppVersion": "1.0.0",
  "profiles": [{ "code": "p-7f3k", "url": "profiles/p-7f3k-3.json", "sha256": "…" }],
  "packs": [{ "id": "course-3e", "version": 12, "url": "packs/course-3e-12.json", "sha256": "…", "bytes": 48211 }]
}
```

One pack per course, plus one per profile with dedicated content. A student downloads only the packs their profile lists.

## Application updates

Tauri updater reading `latest.json` from the latest GitHub Release. Ask before installing. Its signature cannot be disabled; see [06](06-delivery-and-testing.md) for keys.

## First launch

1. Enter the profile code (internet required once). It cannot be changed afterwards.
2. Download profile and packs.
3. Choose a backup folder (may be skipped, with a persistent reminder).
4. If backups for this profile exist there, offer to restore them.
5. Let the learner mark the course topics already seen in class. They can change this selection later; do not infer it from the profile or content order.

## Security and privacy

- Strict Content Security Policy; no remote scripts, styles or fonts; no `eval` or `Function`. Verify KaTeX and JSXGraph compatibility with the actual policy in the desktop spike rather than weakening it silently.
- KaTeX with `trust: false`. Rich text is parsed, never injected as HTML.
- Graph expressions go through a restricted parser with an allow-list of functions.
- Minimal Tauri capabilities.
- No analytics, no crash upload.

## Accessibility and ergonomics

Keep the mockup's behaviours: every drag action also works by click and keyboard, points can be moved with arrow keys, figures have a text description, feedback is announced (`aria-live`), no timer.
