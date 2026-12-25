A useful way to think about it is: **one web application, delivered in two forms**.

1. As a **website**, opened in a browser and optionally installed as a web app.
2. As a **desktop application**, where Tauri displays the same interface inside a native Windows or macOS window.

Below is an illustrative design, not a decision to implement every feature.

## 1. Overall architecture

```text
                    Your content creation
              VS Code + AI agent + validation
                            |
                    Versioned content files
                            |
              +-------------+-------------+
              |                           |
       Desktop package                Web release
       Tauri + web app                Hosted web app
              |                           |
       Windows / macOS              Browser / mobile
              |                           |
       Local user data              Local browser data
```

The shared web application handles:

- Displaying exercises, equations, graphs and geometry.
- Checking answers and recording activity.
- Reading content and presenting feedback.
- Exporting and importing progress.

Tauri adds the desktop window, installers and, if needed, access to native capabilities. The browser version uses browser APIs instead. Code that depends directly on Tauri needs a browser alternative; it does not automatically work on the web. [Tauri documentation](https://v2.tauri.app/develop/).

**It is one shared application, but not zero platform-specific work.** Packaging, storage and testing still need attention for each target.

## 2. What the user experiences

### Desktop

1. You send the user a Windows or macOS installer.
2. They install and open it like another desktop app.
3. Exercises and progress work without internet.
4. You send a new installer or content pack when there is an update.
5. The user can export a backup of their progress.

For Windows, Tauri’s default installer may need internet to download WebView2 if it is missing. An offline installer can bundle the required runtime, at the cost of a larger download. [Tauri Windows installer options](https://v2.tauri.app/distribute/windows-installer/).

### Browser

1. The user visits a hosted URL.
2. The app downloads its interface, libraries and content.
3. Once offline preparation has completed successfully, the available features work without internet.
4. The user can optionally install it as a web app where supported.
5. They can export a backup of their progress.

This option generally requires an **initial online visit**. A PWA uses a service worker to cache what it needs; this must be deliberately implemented and tested. [MDN service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).

**Desktop and browser data are separate.** A user switching between them would export from one and import into the other. There is no automatic synchronization unless we build it.

## 3. Content and user data

### Core content

You maintain exercises as structured files, for example:

```json
{
  "id": "fractions-addition-001",
  "type": "single-answer",
  "question": "Calculate $\\frac{1}{2} + \\frac{1}{4}$",
  "answer": "3/4"
}
```

This is only an illustration; a real schema would specify answer formats, explanations, images and interactive elements.

Your authoring workflow could be:

1. Ask an AI agent in VS Code to draft exercises.
2. Run automatic checks for format, duplicate IDs and supported content.
3. Review mathematical correctness and explanations.
4. Publish a new application release or export a **content pack**.

An MCP server could eventually give the agent dedicated actions such as “validate exercise” or “create content pack.” It is **not required initially**: an agent can already work with files and validation commands. [GitHub MCP documentation](https://docs.github.com/copilot/concepts/context/mcp).

### User activity

Store progress separately from the content: for example, attempts, answers and completion status. Content should use stable IDs so progress remains connected when content is updated.

Two viable storage approaches:

- **Simpler shared starting point:** IndexedDB in both the browser and the Tauri webview. Less platform-specific code, but persistence and upgrade behavior must be tested on each platform.
- **More desktop-oriented:** SQLite through Tauri for desktop, IndexedDB for browsers. This gives desktop a conventional database but requires two storage implementations behind a shared interface. [Tauri SQL plugin](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/sql/README.md).

Either way, users need **export and restore**. Browser storage in particular can be cleared or evicted, so it should not be treated as an automatic backup. [MDN storage limits](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

## 4. How updates would work

There are two independent types of update:

| Update | Example | Simple distribution method |
|---|---|---|
| **Application** | New feature or bug fix | Send a new desktop installer; publish a new web version. |
| **Content** | New exercises or corrected explanation | Initially ship with the application; optionally add importable content packs later. |

For safe updates, the application should validate content versions before installing a pack, retain user progress separately, and handle changed or removed exercise IDs explicitly. An update should not silently discard existing data.

An **automatic updater** is possible later, but it introduces hosting, signing and update-management work. Manual distribution is simpler for four or five users.

## 5. Math display

A possible web stack is:

- **KaTeX** for equations.
- **JSXGraph** for interactive graphs and geometry.
- Bundled fonts and assets, so they work offline.

A user could drag points or explore a graph. A full geometry-construction interface—with tools, saved constructions and correctness checks—would be additional application development, not something obtained automatically by installing a library.

## 6. Maintenance and testing

A practical automated test pipeline would cover:

- Content validation and mathematical test cases.
- Answer checking and progress persistence.
- Export, restore and compatibility with older data.
- Browser exercise flows, including offline operation.
- Desktop installation, launch and update on Windows and macOS.

Most interface tests can run against the web app. A smaller set should run against the actual desktop packages because Tauri uses operating-system webviews. Tauri documents an approach for [automated desktop testing](https://v2.tauri.app/develop/tests/webdriver/).

## Suggested first milestone

I would build a small vertical slice:

1. One exercise with an equation.
2. One interactive graph or geometry example.
3. Local progress and backup/restore.
4. One manually distributed content update.
5. The same slice running in a browser and packaged with Tauri for Windows and macOS.
6. Automated tests, including an offline test.

This would expose the important costs and limitations before committing to a full application. Native macOS signing remains a separate distribution decision: avoiding the paid developer program may mean users must manually approve an unsigned build.