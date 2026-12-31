# Implementation plan

Do the milestones in order. The local CMS spike precedes and complements, but does not replace, the M0 distribution spike. Both retire risks that could change the architecture: if one fails, stop and ask the owner.

Agents use a local Git repository and never push (see [01](01-decisions.md)). The local CMS spike does not require publishing anything. The product name is MathBFF; [01](01-decisions.md) records the GitHub repository and app identifier that M0 uses.

## M0-CMS. Local content-management spike

Prove the file-based authoring workflow with a small illustrative guided exercise and only the supporting fixtures needed to exercise the applicable rules. Focus on the CMS, not on producing a chapter or proving pedagogical effectiveness. Reuse the specified stack and content model; implement only the representative slice needed for this spike. Do not modify the root mockups.

- [x] Use Copilot Free in VS Code to draft or revise an illustrative content file; the owner reviews it. Do not send learner progress or personal details to the agent.
- [x] Validate the slice's schema, references, IDs and version changes. Show actionable errors for a broken reference and for changing a simulated published item without increasing its version.
- [x] Preview the fixture locally in easy, intermediate and expert presentations, with card placement, « Vérifier », hints and solution. No rating or scheduling. A content edit is visible after validation without editing application code. Cards are placed by click and keyboard; drag and drop comes with M2 (owner decision).
- [x] Preview every v1 figure element type. Propose the fields that [03](03-content-model.md) does not yet define and get the owner's approval before implementing them.
- [x] Preview an equation, a graph and a geometry figure. After setup, confirm that rendering works with the network disconnected and without executing code from content.
- [x] Simulate owner approval using local fixtures, build a local-only test pack, revise the content with a version increase and build a distinguishable revised pack preserving content identity. Use fixtures that satisfy the applicable publication rules. Use a fixture catalog, never `content/catalog.json`.
- [x] Add focused regression checks: invalid content is rejected, and an unchanged fixture continues to preview correctly.

The test pack is not a production release: do not publish it, install it in a student app or treat it as trusted signed content. This spike does not implement FSRS changes, mastery criteria, new lesson types, student testing, real GitHub publication, signed delivery or full desktop packaging. The later milestones remain responsible for complete schemas, player behavior, authoring tools and delivery.

## M0. Distribution spike

A near-empty Tauri app.

- [x] Installs and launches on a clean Apple Silicon Mac and on Windows 11 without paid certificates.
- [x] Updates itself from 0.0.1 to 0.0.2 through GitHub Releases on both; note any new warning.
- [x] Writes and reads a file in a user-chosen iCloud Drive and OneDrive folder, also after restart.
- [x] One WebDriver smoke test passes in CI on macOS and Windows using the embedded provider in a test build.
- [x] KaTeX and JSXGraph work under the intended CSP without remote assets or executable content.

Verified on 2026-12-31: CI and release runs for `app-v0.0.1` and `app-v0.0.2`; the owner's manual checks for installation, self-update (no new warning) and cloud folders.

## M1. Content schemas and validator

- [ ] Zod schemas and JSON Schema export for every type in [03](03-content-model.md).
- [ ] The three stages of `trois-chemins.js` converted to content with all cards, distractors, hints and diagnostics, extending the [example](examples/thales.exercise.json); each stage also has an independent solution and an easy-mode fixed card.
- [ ] The example and profile files pass; each validator rule has a failing fixture.
- [ ] Recognition variants include configurations where the intended theorem cannot be applied, without giving away the choice in titles or fixed cards.
- [ ] As the converted exercise gives each skill only one item, it stays `draft` until variants exist.

## M2. Player and preview

- [ ] React player reproduces applicable mockup interactions from content only, with KaTeX and the JSXGraph figure, while using the specified automatic levels instead of mockup level selection and writing.
- [ ] `content:preview` shows any item, drafts included.
- [ ] Playwright covers correct path, wrong cards, hints, stage and whole-exercise solutions, all three preview levels and keyboard-only use.

## M3. Storage, FSRS and queue

- [ ] Minimal review history including independent-success self-reports, persisted card states and levels, lesson marks and introductions, migrations and atomic multi-skill reviews.
- [ ] Self-rating per skill-linked stage or once per whole expert exercise, automatic exercise levels, daily queue, free browsing.
- [ ] Golden replay tests; progress survives restart and a forced quit during use.
- [ ] Tests cover the 7-day and 21-day thresholds, one-level-per-success progression, expert-level independent evidence, resets and demotions, exact due times and all-expert exercises that update skills before they are due.
- [ ] Learners can mark topics seen in class; the queue introduces only eligible skills from marked topics with successful prerequisites and a default limit of 5, while due reviews and free browsing remain available.
- [ ] Rating guidance, optional paper-first prompt, independent-success self-report and whole-exercise weakest-step guidance are available without forcing the rating.
- [ ] On the supported Node version and pinned `ts-fsrs` release, verify early Easy ratings and repeated Hard ratings against the configured learning steps and the independent level rules. Record the observed scheduling behavior without changing the owner decisions.
- [ ] A screen lists, per topic: reviewed, learnt, due.

## M4. Backup and restore

- [ ] Export, snapshot history, confirmed restore and warnings as in [04](04-learning-engine.md), including lesson marks, introductions and independent-success evidence; no event merging.
- [ ] Restore preserves a verified pre-restore copy and does not damage existing progress on cancellation, invalid input, interrupted replacement or failed backup creation.
- [ ] Simulated devices keep separate backup files; restoring one snapshot never silently merges divergent progress.
- [ ] With an unreadable database, the learner can load a backup, or start fresh after confirmation when none is usable; the unreadable file is left untouched.

## M5. Profiles and content delivery

- [ ] First-launch flow with a profile code.
- [ ] CI publishes signed packs; the app installs them atomically.
- [ ] Tests: offline, incomplete deployment, mismatched index/signature, bad signature or hash, stale index, higher-sequence rollback, too-new `minAppVersion`, interrupted download or installation, retired skill.

Open, ask the owner before M5: packs are not self-contained, so how does a student get a prerequisite, or a second practice item, that belongs to a course they do not have?

## M6. Flashcards and interactive figures

- [ ] Both types play, check, rate and are validated.
- [ ] Figure goals work with mouse and keyboard.

## M7. Authoring tools

- [ ] Commands, agent file and instructions from [05](05-content-authoring.md).
- [ ] The owner creates and publishes a new skill with variants end to end without editing app code.

## M8. First release

- [ ] Installation guide in French, release checklist executed, keys backed up.
- [ ] One student installs and completes a session.

## Future releases

- Version 2: exam dates in profiles and queue priority. Design it then, with the owner.
- Motivational progression report for the learner: an idea for a future release. Decide its scope, presentation and data with the owner; it does not replace the v1 reviewed, learnt and due screen.
