# Creating content with an AI agent

The owner works in VS Code with GitHub Copilot. The content management system is: files, schemas, validator, preview, Git review.

The local CMS spike in [07](07-implementation-plan.md) tests a small representative part of this workflow before the complete authoring tools are built. Its simulated approval and test packs are not real publication.

## Workflow

1. The owner asks, for example: « 3 variantes pour la compétence thales-recognise ».
2. The agent reads the course, the skill, existing items and the schemas.
3. It writes files with `"status": "draft"`.
4. It runs `npm run content:validate` and fixes every error.
5. It solves each item again from the statement alone, without looking at the expected answer, and reports any difference.
6. Reviews with the existing agents in `.github/agents/`: Pedagogical Math Teacher, Learning & Memory Reviewer, Struggling Math Student.
7. The owner checks in `npm run content:preview` (runs the player in a browser on the working files, drafts included, with a preview-only switch for easy, intermediate and expert; **Proposal:** in expert, a second switch shows either the whole exercise or one question at a time).
8. Only the owner changes `draft` to `published`.
9. Commit and merge; CI publishes.

## Rules for the authoring agent

- Ask when the level, the chapter or the intended skill is unclear.
- Follow the official French programme for the course; check the current text on [éduscol](https://eduscol.education.fr) rather than relying on memory, and cite what was used.
- Write original content. Never copy textbooks, exam papers or websites into this public repository.
- French text, correct mathematical notation, decimal comma.
- One skill per stage. Variants of a skill change the situation, not only the numbers.
- For a recognition skill, include examples where the conditions are satisfied and others where they are not, when mathematically relevant. Do not reveal the tested choice in the title or in easy-mode fixed cards.
- Give each stage an independently usable question and solution, and at least one valid fixed card for easy mode. The full exercise also needs its own question and solution for whole-exercise expert mode.
- For a material change to a published skill, obtain and document the owner's case-by-case decision before changing its relationship to existing history.
- Each distractor reflects a plausible mistake; its diagnostic guides without giving the answer.
- Three hints go from observation, to method, to answer.
- Figures must match the data or say « Figure non nécessairement à l'échelle ».
- Add `checks` for every numerical result.
- Never delete a published item or its file; flag it `retired`.
- Never put a name, school or personal detail in any file, ID or commit message, including dedicated content. Describe the need neutrally.

## Tooling to build

- `npm run content:new -- --type guided-slots --course 3e-maths`: skeleton file.
- `npm run content:validate`, `content:preview`, `content:pack`. **Proposal:** each takes the content folder as an argument (default `content/`); `content:pack` writes to `dist/packs/` or to `--out <folder>`, and updates the catalog of the content folder.
- `npm run content:report`: skills with too few variants, items per course, drafts.
- `.github/agents/content-author.agent.md` and `.github/instructions/content.instructions.md` carrying the rules above.

An MCP server is not needed in v1: the agent uses files and these commands.

Copilot Free has limited usage. When its allowance is exhausted, authoring can continue manually and the AI-assisted workflow waits for availability; no paid plan is assumed. Never send learner progress or personal details to the authoring agent.
