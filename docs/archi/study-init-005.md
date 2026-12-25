## Recommended stack

| Concern | Recommendation |
|---|---|
| Web interface | **React + TypeScript + Vite** |
| Desktop application | **Tauri 2**, using the same web interface |
| Math | **KaTeX** for equations; **JSXGraph** for graphs and geometry |
| Desktop user data | **SQLite**, stored locally |
| Core content | Versioned JSON files and bundled assets |
| Tests | **Vitest** for logic; **Playwright** for browser flows; desktop-specific smoke tests |
| Editor | **VS Code** |
| Remote backend | **None initially** |

This is a recommended starting point, not the only workable stack. React is a pragmatic choice with a large ecosystem; Vue or Svelte could also work.

## 1. Creating the web application

Build a **single-page application**: the interface, exercise logic and math rendering run on the user’s device. Bundle the math libraries, fonts and content so desktop use does not depend on the internet.

```text
React interface
      │
      ▼
Shared TypeScript application logic
      │
      ├── Content reader → versioned content files
      │
      └── Progress interface
             ├── Tauri desktop → SQLite
             └── Browser       → IndexedDB
```

The shared progress interface prevents desktop-specific database calls from spreading throughout the application. Browser and desktop implementations still need separate testing.

For the browser version, add PWA offline support: after an initial online visit and successful download, exercises and assets should remain available offline. Browser storage is **not a substitute for backup**.

[KaTeX](https://github.com/KaTeX/KaTeX) renders equations; [JSXGraph](https://jsxgraph.org/home/index.html) supports interactive graphs and geometry. A full geometry construction tool remains additional development.

## 2. VS Code development environment

Install:

1. **VS Code** with Git and your preferred AI-agent integration.
2. **Node.js and npm** for the web application and development tools.
3. **Rust and Cargo** for Tauri.
4. **rust-analyzer** for Rust editing; TypeScript support is built into VS Code.
5. Platform prerequisites: **Xcode on macOS**; Microsoft C++ build tools and WebView2 for Windows development.

Use the official [Tauri project generator](https://v2.tauri.app/start/create-project/) and select the React/TypeScript template. This gives you a web app plus a `src-tauri` desktop project. Consult [Tauri’s prerequisites](https://v2.tauri.app/start/prerequisites/) for current versions; iOS development requires macOS and Xcode.

A typical workflow would be:

```text
Edit in VS Code
  → run web app locally for fast feedback
  → run unit and browser tests
  → run the same interface inside Tauri
  → build and test Windows/macOS packages
```

Use Git from the beginning, commit dependency lockfiles, and automate checks in CI. For desktop releases, test on both operating systems; browser tests alone cannot verify installation or native file access.

## 3. Development languages

| Language | Purpose |
|---|---|
| **TypeScript** | Most application code: interface, exercise flow, validation and shared logic. |
| **HTML/CSS** | Structure and appearance. |
| **SQL** | Desktop database schema and queries. |
| **Rust** | Tauri setup and native functionality not covered by plugins. Keep this layer small. |
| **JSON** | Structured exercise content and configuration—not executable code. |

For content, define a schema and validate every pack. Give exercises stable IDs and versions, so updating content does not silently break progress. AI agents can help create content, but generated mathematics still needs review.

## 4. Backend: local, not remote

“Backend” can mean two different things:

- **Local native backend:** Tauri/Rust provides desktop capabilities such as database and file access.
- **Remote server backend:** a service on the internet managing accounts, databases or synchronization.

I recommend the **local backend only initially**. Exercises, progress and backup creation can work without a remote server or application login. Tauri provides an official [SQL plugin](https://v2.tauri.app/plugin/sql/) for SQLite.

For your durability requirement, the desktop implementation must also include:

- Transactional saves and tested database migrations.
- Consistent, versioned backups to a user-selected cloud-synced folder.
- Backup failure and stale-backup warnings.
- Tested restore without silently overwriting current data.

The SQL plugin alone does not establish that backup workflow; it needs to be designed and tested. A file saved in a cloud folder is not necessarily uploaded yet.

**Privacy:** avoiding your own server means you do not receive progress data. It does not automatically prevent the cloud provider from reading backups. If that is required, use established end-to-end encryption and define how users recover their key.

## 5. Testing and future synchronization

Start with automated tests for answer checking, content validation, saving progress, backup/restore and upgrades. Use [Playwright](https://playwright.dev/docs/browsers) for browser flows, then add real Tauri tests on Windows and macOS.

For future macOS/iOS synchronization, use stable activity IDs and a versioned portable format from the start. **Backup snapshots are not automatic two-way synchronization**: merging offline changes from multiple devices requires additional design.

The first milestone should prove the whole path: **one exercise → save progress → close and reopen → back up → restore**, then test it offline in both desktop packages.