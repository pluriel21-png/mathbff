# Delivery, maintenance and testing

## Zero-cost set-up

| Need | Service |
|---|---|
| Source, installers, content | Public GitHub repository, Releases, Pages |
| CI, including macOS and Windows | GitHub Actions standard runners (free for public repositories) |
| AI-assisted authoring | Copilot Free, subject to its usage limits |

These services and cloud storage are subject to availability, terms and quotas; zero-cost use is not guaranteed at arbitrary scale. Check the current terms before relying on a limit. Pages is for non-commercial, static use and may rate-limit requests. No paid plan is assumed.

## App release

Tag `app-vX.Y.Z` → CI runs all tests, builds a universal macOS app and a per-user Windows NSIS installer, signs update artifacts, creates a **draft** release with `latest.json`. The owner smoke-tests, then publishes. Semantic versioning.

- macOS: ad-hoc signature (`signingIdentity: "-"`), no notarisation. First launch: System Settings → Privacy & Security → Open Anyway.
- Windows: unsigned. SmartScreen: More info → Run anyway. WebView2 is normally already present. A PC where Smart App Control is enforced blocks the app and is not supported; check this before installing.
- Write a one-page French installation guide with screenshots. On macOS it must say to move the app to Applications before opening it, or updates fail.

## Content release

Merge to `main` touching `content/` → validate → build versioned immutable profiles and packs → publish those files while retaining files referenced by previous indexes → verify availability → publish the new signed index envelope. The index and signature travel as one envelope. No app release is needed.

Deployments must not expose an index before all files it references are available. Keep previously referenced files available for older clients and cached indexes. If deployment is interrupted, the previous index and content remain usable; retry the failed deployment. To roll back, publish a new, higher index sequence referencing verified compatible content. Preserve the published ID/version history and tombstones; do not erase them by reverting files without a new compatible release.

A content change that needs new app behaviour raises `minAppVersion`; publish the app first.

## Keys

Two minisign-type key pairs: app updates and content index. Private keys live in GitHub Actions secrets **and** an offline backup held by the owner. Losing the app key means installed apps can no longer update. Never commit them. Signing jobs run only on the protected branch and tags, never on pull requests from forks. Signing runs in its own job, after the builds, which runs no dependency code other than the signing tool; its secrets live in a GitHub environment that needs the owner's approval.

## Regression tests

| Layer | Tool | Covers |
|---|---|---|
| Domain | Vitest | checking; capped one-level progression, resets, independent-success evidence and learnt status; mixed-level and whole-expert selection; seen-topic and prerequisite queue gates; introductions, exact due times and day boundary |
| Scheduler | Vitest golden files | fixed review history gives the same card states; learning steps and early reviews; catches library upgrades |
| Content | validator | every rule in [03](03-content-model.md) |
| Contracts | Vitest | both adapters of each port behave alike |
| Storage | `cargo test` | atomic multi-skill ratings and independent-success reports, seen-topic and introduction persistence, migrations from a fixture database of every released version, consistent backups, confirmed restore and recovery after interruption |
| Compatibility | Vitest | old content and backup fixtures still load |
| UI | Playwright, Chromium and WebKit | mockup's applicable guided interactions, easy/intermediate/expert modes, rating guidance and independence self-report, topic marking, mixed levels, whole expert weakest-step rating, flashcard, figure, keyboard use, figure screenshots |
| Desktop | WebdriverIO `@wdio/tauri-service` embedded provider on macOS and Windows | launch, rate, restart, progress kept, backup written. Restrict its test plugin to test builds. Check the CSP from a script of the page itself: on Windows, scripts injected by the driver are not subject to it |
| Release | manual checklist | clean install, update from previous version, offline use, cloud folder |

On each pull request: lint, type-check, unit, content, UI. Before a release: all of it. Every fixed bug gets a test.

The macOS desktop CI job is optional outside releases, because GitHub often cannot provide a hosted macOS runner in time. Pushes and pull requests run the desktop job on Windows only. Release tags and manual runs of the CI workflow run both platforms.

Content delivery tests include missing or partially published files, mixed index/signature data, bad signatures and hashes, interrupted downloads and installs, stale cached indexes, higher-sequence rollback, unsupported app versions and retained previous content. Restore tests include corrupt or incompatible backups, cancellation, failure to create the pre-restore copy and interruption during replacement. Unreadable-database tests cover restoring a backup and starting fresh, with the unreadable file left unchanged.

Learning regression tests include: an early Easy with an interval above 21 days advances only to intermediate and is not learnt; repeated Good does not skip intermediate; an expert-level independent success is required for learnt; Again and an interval-driven demotion clear evidence; and successful ratings on non-guided items follow the same state transitions. Check that opening answers or hints does not remove rating choices. Check that an Again prerequisite does not unlock a new skill, that any one of a skill's linked topics can qualify it and multiple marked topics do not duplicate it, that marking and unmarking topics updates new selection without hiding due reviews, and that browsing unseen content remains possible and counts against the introduction allowance. Restore must preserve the marks, introductions and independence evidence.

## Maintenance

- Monthly grouped dependency updates (Dependabot), merged only when CI passes.
- Never upgrade `ts-fsrs` if golden files change without a deliberate review.
- A migration is never edited after release.
- Keep `docs/spec/` current.

## References

[Tauri updater](https://v2.tauri.app/plugin/updater/) · [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/) · [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/) · [Tauri WebDriver](https://v2.tauri.app/develop/tests/webdriver/) · [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Copilot plans](https://docs.github.com/en/copilot/get-started/plans) · [SQLite backup API](https://www.sqlite.org/backup.html)
