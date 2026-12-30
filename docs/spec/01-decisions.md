# Requirements and decisions

**Owner** = answered by the owner; do not change without asking.
**Proposal** = architect's default; may be revised with a stated reason.

## Goals

- Free to build, distribute and run.
- Easy to distribute, maintain, update and regression-test.
- Displays equations, graphs and geometry.
- Acts as a content management system able to produce screens like `trois-chemins.html`.
- Content can be created with an AI agent.
- Records what each student has reviewed and learnt.
- Uses FSRS to decide what to present and when.

## Owner decisions

| Topic | Decision |
|---|---|
| Platforms v1 | macOS and Windows only |
| Distribution | Tauri desktop first; a web version may come later |
| Users | The owner plus about five people; students include teenagers |
| Courses | 3e, 1re générale, prépa HEC (ECG), prépa PCSI; more later |
| Profiles | Managed by the owner. One learner per computer. The owner can give a student dedicated content |
| Profile privacy | Public repository with pseudonymous codes; no names or personal details in content |
| Profile and content delivery | From a GitHub repository; the app looks for new releases and content itself |
| Updates | App and content update themselves; content updates separately from the app |
| Unsigned builds | The one-time macOS/Windows security warning is acceptable. A Windows PC on which Smart App Control blocks the app is not supported in v1; no code-signing certificate or signing service |
| Student computers | Apple Silicon Macs and Windows 11 PCs |
| Progress | Local; session-end and quit backups in the student's chosen folder (semi-automatic). Restore requires confirmation and preserves a pre-restore copy |
| Multiple devices | Backup and explicit restore only in v1; no automatic merge |
| Teacher view of progress | None |
| FSRS unit | Skills. Exercises are interchangeable ways to practise them |
| Review variants | Several pre-written variants per skill, AI-drafted and owner-approved |
| Rating | Self-rated (Again / Hard / Good / Easy), per skill-linked question; a whole expert exercise has one rating applied to all its skills |
| Viewing a solution | Does not force the rating |
| Selection | Daily review queue plus free browsing |
| Exercise types v1 | Guided card slots, flashcards, interactive graph/geometry |
| Exercise difficulty | Automatically selected easy, intermediate or expert for each skill, using FSRS interval thresholds and the one-level-per-success progression in [04](04-learning-engine.md). No free-writing mode |
| Exercise presentation | Split by skill unless every skill is expert; an all-expert exercise remains whole and may be offered when any of its skills is due |
| Review timing | Never mark a review due before its exact FSRS timestamp |
| Activity recorded | Difficulty level, rating, independent-success self-report, practice-item identity and the skill, time and scheduler data needed for scheduling; do not log individual hints, checks, errors or solution viewing |
| FSRS model | FSRS-7 through `ts-fsrs` |
| Learning-step override | Keep the configured learning step when it applies; do not allow the model to override it |
| Exercise level thresholds | The 7- and 21-day memory intervals gate intermediate and expert respectively; a successful review advances at most one level, and Again resets to easy |
| "Learnt" | At expert level with a memory interval of at least 21 days and a self-reported independent success at expert level since the last reset or demotion. This is not proof of mastery. "Reviewed" = rated at least once |
| New skills per day | Default 5, configurable per profile |
| Lessons seen in class | The learner marks course topics seen locally. A skill can belong to several lessons and is eligible for automatic introduction when any linked lesson in a profile course is marked seen; existing reviews and free browsing remain available |
| Prerequisites | A prerequisite is satisfied by at least one successful rating (Hard, Good or Easy) |
| CMS form | Content files + AI agent in VS Code + validator + preview screen |
| Content version baseline | A committed catalog of published content (ID, version, content hash), updated when a pack is built from published content. Reformatting a file without changing its meaning needs no new version |
| Course pack | One JSON file per course: course, skills and published exercises, with a pack version number |
| Checks and graph expressions | `+ - * /`, powers, parentheses and square root; numerical checks allow a tiny rounding error. Graph expressions may also use the figure's sliders |
| AI agent | GitHub Copilot Free in VS Code; accept its usage limits |
| Development agents | The app is developed with the custom agents in `.github/agents/` on the owner's GitHub Copilot Business or Enterprise plan. This does not change the content-authoring choice above |
| Local Git | Agents may use a local Git repository with no remote, one commit per approved task |
| Material skill changes | Owner decides case by case how to retain or retire the skill and its history |
| Deleting content | Published content is never physically deleted, only logically: it is flagged `retired` and its file is kept. Content is published for this purpose once committed with status `published` on the current branch |
| Parallel lines in figures | No symbol is drawn on a figure to show that lines are parallel, and the content format has no element for it; the text says it |
| Removing from courses | A skill leaving a course without being retired, or a whole course being retired, is not handled yet |
| Language | French only |
| Product name | MathBFF |
| App identifier | `io.github.pluriel21-png.mathbff`; it decides where installed apps keep their data, so do not change it |
| Repository | `pluriel21-png/mathbff` on GitHub, public |
| Licence | GPL-3.0 or later (`GPL-3.0-or-later`); third-party components keep their own licences |
| Visual style | The mockup's cream, green and terracotta style, serif titles and « tu » |
| Gender-neutral French | Say « sans aide », not the masculine « seul » |
| Skill level | Never named to the learner; only the help shown changes |
| Rating buttons | Do not show the resulting next review date |
| Independent-success question | Asked after every successful rating, at every level, although only expert-level answers count |
| Waiting for a short step | Offer to end the session or browse meanwhile, with a clock time and no countdown |
| Progress screen | By topic only |
| Profile code | Cannot be changed after first launch |
| Unreadable database | Ask the learner to load a backup; without a usable one, allow starting fresh after confirmation. The unreadable file is kept untouched |
| Stack | React, TypeScript, Vite, Tauri 2, SQLite (from `docs/archi/study-init-005.md`) |
| Tooling Node version | Node 26 |

## Architect proposals

| Topic | Proposal | Reason |
|---|---|---|
| Database access | Own Rust commands (`rusqlite`), not the Tauri SQL plugin | A review must be saved in one transaction and backups need the same control; the plugin uses a connection pool that does not give this across calls |
| User data model | Review history and persisted card states, saved transactionally | Deterministic scheduling, recent-variant selection and recoverable progress without multi-device merge |
| Content hosting | GitHub Pages of the same repository | Static hosting independent of app releases, subject to GitHub's limits |
| Content integrity | Signed content index and hashed packs | Detects corruption and tampering |
| Recovery settings | Keep the profile code and backup folder outside the database | They are needed to restore when the database cannot be read |

## Non-goals for v1

iOS, Android, Linux, web deployment, an application-operated server or learner accounts, telemetry, teacher dashboard, free-writing or automatically graded open answers, numeric-answer and multiple-choice types, visual content editor, in-app AI, FSRS parameter optimisation, automatic multi-device merge, several learners on one installation.

## Future-release backlog

- **Exam dates** (Owner, version 2): a profile can hold exam or test dates that raise the priority of the related topics. v1 only needs to keep the profile schema extensible.
- **Motivational progression report** (Owner): explore a learner-facing report that helps motivate the learner by showing progress. Its scope, presentation, data and release remain to be decided with the owner. This is separate from the v1 topic-level reviewed, learnt and due screen.

## Known trade-offs

- Pseudonymous is not private: everything in the repository, including dedicated content and its Git history, is readable by anyone, and profile codes can be listed. Requests for profile-specific files also disclose the requested code to the hosting service.
- Unsigned apps show a warning at first install. A school- or parent-managed computer may block them entirely, and so does Windows [Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/overview) when it is enforced, with no per-app exception.
- 3e students are usually 14-15. The design sends no student data to the owner; if that ever changes, privacy and parental-consent duties must be reviewed first.
- Even 5 new skills per day can create a heavy review load after a few weeks. The value is configurable per profile.
- Ratings and independent-success reports are self-assessments. The app does not check written calculations or prove that a skill has been learnt.
- A cloud folder does not guarantee that a file has been uploaded.
- A crash or device loss before the session-end export can leave the backup behind local progress.
- Copilot Free is subject to usage limits and may not always be available for authoring.
- FSRS-7 is recent (in `ts-fsrs` since October 2026). The pinned version, golden replay tests and the full review log limit the risk.
