---
name: project-rules
description: Shared rules for building the math trainer Tauri app - sources of truth, owner decisions, module boundaries, ownership between agents, safety limits and report format. Use for any development, test or review task in this repository.
user-invocable: false
---

# Project rules

You may be running as a subagent that received neither the chat history nor the repository instructions. These rules always apply.

## Read before working

1. `AGENTS.md` and `docs/spec/README.md`.
2. `docs/spec/01-decisions.md`.
3. The spec files relevant to the task: `02` architecture, `03` content model, `04` learning engine, `05` authoring, `06` delivery and testing, `07` milestones.

## Precedence

`docs/spec/` wins over everything else, including skill advice and library examples. `docs/design/v1-storyboard/` and the root HTML mockups are behaviour and visual references. `docs/archi/` is historical.

The questions listed in `docs/design/v1-storyboard/build.mjs` (`QUESTIONS`) are undecided unless the spec answers them. What a screen draws for such a question is not a decision.

Third-party skills are generic. Ignore their advice on mobile, on frameworks this project does not use (for example Next.js or server rendering), and any looser security setting.

## Never guess

Ask the owner when the spec is silent or ambiguous on behaviour, data, cost or privacy, and for everything under "Ask the owner before" in the spec README. As a subagent, you cannot ask: stop that part of the work and return the question under `Owner questions`, with the options you see. Do not pick a default and carry on.

## Stack and boundaries

- React, TypeScript strict, Vite, Tauri 2, SQLite through `rusqlite`, `ts-fsrs` (FSRS-7), KaTeX, JSXGraph, Zod, Vitest, Playwright, `cargo test`, WebdriverIO. npm workspaces.
- Use the latest stable versions, commit lockfiles, and check the installed library's types and official docs before using an API. Do not rely on memory.
- `packages/domain` is pure TypeScript: no React or Tauri imports, no `Date.now()` or `Math.random()`.
- UI and domain depend on ports only. The app must also run in a plain browser with in-memory adapters.
- Rust holds no learning rules. Content is data, never code or HTML.
- User-facing text is French; code, identifiers and comments are English. Comment only where needed.

## Ownership

| Area | Agent |
|---|---|
| `packages/domain`, `packages/content`, port interfaces, in-memory and preview adapters, content fixtures | Domain Developer |
| `app/src-tauri`, desktop port adapters, Tauri configuration, capabilities, CSP, updater, `.github/workflows`, root build configuration | Tauri Developer |
| `app/` React code, styles, accessibility, KaTeX and JSXGraph rendering | UI Developer |
| Playwright and WebdriverIO tests, acceptance verification | Tester |
| Review, no edits | Code Reviewer |
| Planning, delegation, commits, spec updates | Dev Coordinator |

Edit only your area. If the task needs a change elsewhere, report it instead of making it. A developer writes the unit, contract and `cargo test` tests for their own code.

## Safety

- The repository will be public: never write secrets, signing keys, student names or personal details.
- Do not modify the root mockups or `docs/design/`.
- Do not push, publish, create a GitHub repository, or add a paid service, server, telemetry or third-party data flow.
- Only the Dev Coordinator commits, to a local Git repository.
- Do not install or upgrade system tools (Node, Rust, targets) without the owner's approval. Report what is missing. Tooling needs Node 26.12.1 or later in the 26 line.

## Report format

End every delegated task with:

- **Result**: done, partial or blocked.
- **Changes**: files and what changed.
- **Evidence**: commands run and their real outcome. Never report a check you did not run.
- **Not verified**: including checks that need a person or another operating system.
- **Owner questions**: or none.
- **For other agents**: needed changes outside your area, or none.
