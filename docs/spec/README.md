# Math trainer: implementation specification

Base material for AI agents implementing the application. Written 2026-12-25.

## Product in one paragraph

MathBFF is a desktop app (macOS and Windows) in French for about five students, designed to be free to build, distribute and use within the limits of its external services. The owner writes math content as files with the help of an AI agent. Each student installs the app, enters a pseudonymous profile code, receives their courses and dedicated content from GitHub, and marks lessons seen in class. FSRS decides which skills come back and when. Progress is stored locally and can be backed up to a folder chosen by the student.

## Reading order

| File | Content | Read it when |
|---|---|---|
| [01-decisions.md](01-decisions.md) | Requirements, decisions, non-goals | Always |
| [02-architecture.md](02-architecture.md) | Stack, modules, storage, updates, security | Any code task |
| [03-content-model.md](03-content-model.md) | Content files, exercise types, figures, profiles | Content, player, validator |
| [04-learning-engine.md](04-learning-engine.md) | FSRS, queue, user data, backup and restore | Scheduling, storage |
| [05-content-authoring.md](05-content-authoring.md) | How an AI agent creates content | Writing content |
| [06-delivery-and-testing.md](06-delivery-and-testing.md) | Releases, CI, regression tests | Build, release, tests |
| [07-implementation-plan.md](07-implementation-plan.md) | Milestones and acceptance criteria | Choosing the next task |

Examples: [exercise](examples/thales.exercise.json), [profile](examples/p-7f3k.profile.json).

## Rules for implementers

1. Work one milestone at a time; a milestone is done only when its acceptance criteria pass.
2. Keep domain logic (scheduling, queue, checking) in pure TypeScript with no React or Tauri imports.
3. Content is data. It never contains code or HTML.
4. Published content IDs are permanent. Local IDs are scoped as specified in [03](03-content-model.md). Never reuse a published ID for different content.
5. Use the latest stable versions of dependencies, commit lockfiles, and check the installed library's types and official docs before using an API. Do not rely on memory.
6. Comments in code only where needed. User-facing text is French; code and identifiers are English.

## Ask the owner before

- Creating the GitHub repository (name and account are not decided) or publishing anything.
- Choosing the app identifier.
- Adding any paid service, account, server, telemetry or third-party data flow.
- Changing anything marked **Owner** in [01-decisions.md](01-decisions.md).
