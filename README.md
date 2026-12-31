# Math trainer

The application is specified in [docs/spec/](docs/spec/README.md). This workspace holds two sets of GitHub Copilot custom agents in `.github/agents/`: one to build the app, one to design math-learning games.

## Development agents

| Agent | Role | Model |
|---|---|---|
| **Dev Coordinator** | Plans one milestone, waits for your approval, delegates, commits locally | `claude-sonnet-5.6` |
| **Domain Developer** | `packages/`: scheduling, queue, checking, content schemas and validator | `gpt-6-luna` |
| **Tauri Developer** | Rust, storage, backup, updater, security settings, CI | `gpt-6-luna` |
| **UI Developer** | React screens from the storyboard and mockups | `gpt-6-luna` |
| **Tester** | Verifies acceptance criteria; Playwright and WebdriverIO tests | `gpt-6-luna` |
| **Code Reviewer** | Reviews each change; cannot edit files | `claude-sonnet-5.6` |

To start, open Copilot Chat with the **Copilot** harness, select **Dev Coordinator** and ask: « Plan the next milestone ». Each task goes developer → Tester → Code Reviewer, with at most three passes, and is committed only when both pass. Nothing is pushed or published.

Before the first run:

- Install Node 26.12.1 or later in the 26 line.
- Check that both model IDs appear in your model picker. If your organisation does not offer one, change the `model` line of the agent.

Every agent preloads the [project-rules](.github/skills/project-rules/SKILL.md) skill. The other skills are third-party copies, pinned and reproducible with `scripts/vendor-skills.sh`; see [third-party notices](.github/THIRD-PARTY-NOTICES.md). Review the diff before committing an update, because agents follow these files as instructions.

The content-authoring agent of [spec 05](docs/spec/05-content-authoring.md) is not included yet; it belongs to milestone M7.

## Content commands

The local content-management spike ([spec 07](docs/spec/07-implementation-plan.md), M0-CMS) is in `packages/` and `app/`. With Node 26, run `npm ci` first. There is no `content/` folder yet, so pass the example fixtures:

- `npm run content:validate -- packages/content/fixtures/thales` checks a content folder.
- `npm run content:preview -- packages/content/fixtures/thales` previews it in a browser at <http://127.0.0.1:5173/>. Saving a file refreshes the page; no progress is recorded and nothing is published.
- `npm run content:pack -- <folder> --out <output folder>` builds a local test pack. It also updates the folder's `catalog.json`, so run it on a copy of the fixtures. A test pack is not a release.

To run the checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:ui`. The last needs `npx playwright install chromium webkit` once.

## Desktop app

The Tauri app is in `app/src-tauri/`. It is still the near-empty shell of the distribution spike (M0). Building it needs Rust 1.92 or later and, on macOS, Xcode.

- `npm run desktop:dev` starts the desktop app for development. It uses the same port as the content preview.
- `npm run desktop:build` builds the app and installer for this computer, into `app/src-tauri/target/release/bundle/`. Do not share a locally built file: it contains local folder paths.
- `npm run cargo:fmt:check`, `npm run cargo:clippy` and `npm run cargo:test` check the Rust code.

## Releasing

A tag `app-vX.Y.Z` builds a signed **draft** release ([release.yml](.github/workflows/release.yml)). The version must already be `X.Y.Z` in `app/package.json` and `app/src-tauri/Cargo.toml`.

Releases rely on these repository settings:

1. **Environments:** create `release`, with yourself as required reviewer, "Prevent self-review" off, administrator bypass off, and only **tags** matching `app-v*` allowed.
2. Add `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets of that environment only. Keep an offline backup of the key.
3. **Rules → Rulesets:** restrict creating, updating and deleting `app-v*` tags, and block force pushes and deletion of `main`.

For each release:

1. Push `main` and wait for the checks to pass. They skip the macOS desktop tests, so also run **Actions → CI → Run workflow** and wait for it to pass before tagging. If GitHub cancels a macOS job for lack of a runner, use **Re-run failed jobs**.
2. `git tag app-vX.Y.Z && git push origin app-vX.Y.Z`
3. Approve the signing job when GitHub asks, after checking that the commit is yours.
4. Smoke-test the draft release, then publish it. Installed apps see only published releases.

Students must move the app to **Applications** on macOS before opening it, or updates fail.

## Licence

[GPL-3.0](LICENSE) or, at your option, any later version. Third-party components keep their own licences.

## Game design agents

Six agents design and review learning experiences:

- **Math Game Coordinator** — runs the full sequential design and review workflow.
- **Game Designer** and **UX Designer** — create and jointly revise the proposal.
- **Learning & Memory Reviewer**, **Pedagogical Math Teacher**, and **Struggling Math Student** — review in that order.

## Interactive mockup

Open [index.html](./index.html) in a browser to try the French Thales mission. The mockup works without installing dependencies or starting a server. It includes a single guided exercise, hints and browser-local progress; clearing browser data can remove that progress. It is a design prototype, not a complete learning or assessment system.

For an alternative approach, open [carte-des-pistes.html](./carte-des-pistes.html): learners assemble and connect reasoning cards before calculating. Additional cards appear as relevant cards are placed; their appearance does not establish that they are correct. Cards can be dragged onto and around the board; links can be drawn from a card or created by selecting a source and destination. Only predefined related pairs can be newly linked, but an accepted link is not a mathematical validation. Direction buttons and a link form provide alternatives to dragging. It saves separately from the original mockup and supports local export and import, including older saves and their personal cards and typed links. Creating new personal cards is no longer available; links involving existing personal cards cannot be verified. Feedback checks only a few predefined cards, not the links or complete reasoning.

Open [chemin-guide.html](./chemin-guide.html) for the third, guided mockup: three short stages lead from identifying Thales to calculating EC. The learner chooses cards and directed links, and requests feedback with **Vérifier**. The checker requires specific cards, values and links; extra links are not checked, and success does not validate the whole proof or demonstrate lasting mastery. Progress is stored separately in this browser; clearing browser data can remove it. The mockup works offline and does not change the other two saves.

Open [trois-chemins.html](./trois-chemins.html) for the fourth mockup. Beginner and intermediate modes use guided card slots, predefined arrows, optional hints and one example equation; expert mode lets the learner write freely and compare with a solution without automatic marking. Each mode has separate local progress, isolated from the earlier mockups. Returning from expert to a fresh intermediate exercise requires confirmation because it erases the expert draft and previous intermediate progress. Clearing browser data can erase local progress; completion does not establish lasting mastery.

## Use

Open Copilot Chat in VS Code, select **Math Game Coordinator**, and describe the math topic, intended learners, and desired outcome. The coordinator asks for material missing context, then delegates each stage to the named custom agents as subagents.

Each reviewer gets at most three total review passes, including the first review. If the third pass still needs changes, the coordinator stops and asks you how to proceed. The designers own revisions; reviewers only assess and suggest.

All six game-design profiles set `tools: ['*']` so they can use all tools exposed to the active GitHub Copilot session. This includes file and command tools, internet tools, user interaction, and VS Code integrated-browser tools **when those tools are available to the session**. It does not enable tools that are disabled by VS Code, an extension, or organization policy.

The integrated browser is built into VS Code; no browser MCP server is required. If browser tools are missing, check VS Code's `workbench.browser.enableChatTools` setting and the **Configure Tools** picker under **Built-in > Browser**. No VS Code settings, extensions, or MCP servers were installed or changed for this collection. Ask before changing browser setup or sharing a signed-in browser page.

## Existing resources researched

These public resources were reviewed as prior art. The profiles are tailored to this math-learning workflow rather than copied wholesale; no third-party skill files or scripts were installed.

- [VS Code custom agents](https://code.visualstudio.com/docs/agent-customization/custom-agents) and [subagents](https://code.visualstudio.com/docs/agents/run/subagents) — supported workspace format and sequential custom-agent delegation.
- [VS Code browser tools](https://code.visualstudio.com/docs/agents/run/browser-tools) — integrated browser capabilities and availability requirements.
- GitHub's [SE: UX Designer agent](https://github.com/github/awesome-copilot/blob/main/agents/se-ux-ui-designer.agent.md) — existing UX/JTBD and journey-mapping prior art; adapted here to math-game ergonomics.
- [Game Designer Agent Skill](https://github.com/setcodes/gamedev-skills/tree/main/skills/game-designer) — game concepts, mechanics, testable specs, and playtesting.
- [Education Agent Skills Library](https://github.com/GarethManning/education-agent-skills) — memory and learning science skills including retrieval practice, spacing, interleaving, cognitive load, and feedback. Its license is CC BY-SA 4.0; this collection links to it but does not copy its files.
- [K-12 Check for Understanding skill](https://github.com/learning-commons-org/agent-skills/tree/main/skills/k12-check-for-understanding) — math-focused formative assessment prior art.
- [Math Teacher skill](https://github.com/jamesrochabrun/skills/tree/main/skills/math-teacher) — interactive math-learning prior art. Its included scripts use machine-specific paths, so they were not copied or invoked.

No exact ready-made Copilot profiles were found for the learning/memory reviewer, pedagogical math teacher, simulated struggling student, or this coordinator workflow in the sources checked.
