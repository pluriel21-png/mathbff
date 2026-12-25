## Short answer

For your requirements, I would **evaluate a web-based application first**, then optionally package it as a desktop app using **Tauri**. This gives you a shared foundation for Windows, macOS and browsers, with a possible path to mobile.

That is a recommendation to investigate, **not a final design choice**: the main trade-off is whether you prefer the easiest distribution through a browser or a more conventional desktop installation with local files.

## Architecture options

| Option | Advantages | Drawbacks | Fit |
|---|---|---|---|
| **Offline-capable web app (PWA)** | One application for desktop and mobile browsers; simple updates; no app-store installation; web math libraries work naturally. | Usually needs a first online visit; browser storage can be cleared or evicted; offline updates and backup need care. | **Best for simple distribution and broad reach.** |
| **Web app + Tauri desktop package** | Shared web interface, plus Windows and macOS installers and access to native capabilities. Tauri also targets mobile. | More build and testing work; Rust/toolchain involvement; browser and native storage need an explicit design. Native APIs do not automatically work in a browser. | **Best if desktop experience and local files matter most.** |
| **Web app + Electron desktop package** | Shared web interface; established desktop ecosystem; bundles its own Chromium engine, reducing some rendering differences. | Larger applications; desktop only, so mobile requires a separate approach; packaging and signing still require maintenance. | Good desktop alternative if ecosystem maturity matters more than package size. |
| **Flutter** | One framework targets desktop, mobile and web; integrated testing and a consistent UI. | Dart and Flutter-specific tooling; integrating web-based math and geometry libraries may require extra work; browser output differs from a conventional HTML app. | Attractive if native-style mobile apps become more important than using web math libraries directly. |

Sources: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), [Tauri browser/native API distinction](https://v2.tauri.app/develop/), [Flutter desktop](https://docs.flutter.dev/platform-integration/desktop), [Flutter web](https://docs.flutter.dev/platform-integration/web).

### An important cost and distribution caveat

All of these can be developed with open-source tools, but **zero-cost, frictionless native distribution is not guaranteed**:

- On macOS, unsigned apps can require manual security overrides. Standard Developer ID signing and notarization generally involve Apple’s paid developer program, currently **$99/year** according to [Tauri’s documentation](https://v2.tauri.app/distribute/sign/macos/).
- Windows may also warn users about unsigned apps. See [Electron’s signing guidance](https://www.electronjs.org/docs/latest/tutorial/code-signing).
- Native iOS distribution has additional restrictions; Apple’s free development provisioning expires after seven days. A web app avoids an app-store installation, although it has browser limitations. [Apple developer account documentation](https://developer.apple.com/help/account/basics/about-your-developer-account).

For only four or five users, manually distributing unsigned desktop builds may be acceptable, but that is a usability trade-off.

## Data architecture

I recommend keeping the two kinds of data separate regardless of framework:

| Data | Proposed approach | Benefit |
|---|---|---|
| **Core content** | Versioned, structured files—such as JSON—containing exercise definitions and references to bundled images or other assets. | Easy to edit in VS Code, review in version control, validate and distribute as a content pack. |
| **User activity** | Stored locally, separately from application and content files. For example, IndexedDB in a browser or SQLite in a desktop app. | Content updates need not overwrite progress; no server or login is required. |

Use **stable content IDs**, content/schema versions, and a defined policy for exercises that change or disappear. Provide explicit **export and restore** of user data, and test upgrades against older data. Manual export is a backup and transfer mechanism—not automatic multi-device synchronization.

For a PWA, browser storage is normally *best effort*: the browser or user can remove it. Persistent storage can be requested but should not replace backups. Offline support also requires deliberately caching the app, libraries and content; service workers generally require HTTPS or localhost. See [MDN storage](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) and [service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).

### Privacy

A local-only design needs **no login and no personal information by default**. Separate local profiles could distinguish users, but they would not constitute strong authentication or protect data from someone with access to the device.

If you later want automatic synchronization, you would need a server or hosted service, an account or another identity mechanism, conflict handling and a recovery policy. That adds privacy and maintenance obligations; it is not necessary for the initial local-only option.

## Math and content creation

For a web-based interface, two promising open-source libraries are:

- [KaTeX](https://github.com/KaTeX/KaTeX): equation rendering, MIT licensed.
- [JSXGraph](https://jsxgraph.org/home/index.html): interactive graphs and geometry, MIT/LGPL licensed.

Bundle them locally rather than relying on a CDN so they remain available offline. JSXGraph supplies interactive building blocks; a complete student-facing geometry construction tool would still require interface and feature development. Accessibility should be tested with actual keyboard and assistive-technology use.

[GeoGebra](https://www.geogebra.org/license) is another option, but its source code and distributed materials have different licensing terms; assess those before integrating it into an open-source product.

For authoring, an AI agent can work with structured content files in VS Code. **MCP is optional**: start with a documented content format and validators; add a local MCP server if useful authoring operations justify it. [GitHub’s MCP overview](https://docs.github.com/copilot/concepts/context/mcp) explains the integration model. AI-generated exercises still need mathematical review.

## Maintenance and regression testing

Whichever option you choose, automate:

1. **Content validation:** schema, IDs, broken references and expected mathematical answers.
2. **Application tests:** exercise flow, progress saving, import/export and old-data migrations.
3. **Offline tests:** launch and complete representative activities with the network disabled.
4. **Platform smoke tests:** install, update and reopen on Windows and macOS; test target browsers separately.
5. **Visual and interaction checks:** equations, graphs and geometry, including a small set of real-device checks.

[Playwright](https://playwright.dev/docs/browsers) supports browser automation across Chromium, Firefox and WebKit. It does not eliminate the need to test packaged desktop builds and actual mobile devices. [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) offers free standard hosted runners for public repositories, subject to its current terms.

## Suggested next step

Build a **small proof of concept**, not the whole application: one equation, one interactive graph, one geometry example, local progress, export/import, and a content-pack update—all usable offline. Test it first as a PWA, then assess whether a Tauri package materially improves the Windows/macOS experience.

The decision to confirm before implementation is: **browser-first distribution, or desktop installers first?** The proposed proof of concept keeps both paths open.