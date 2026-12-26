# Content model

The Zod schemas in `packages/content` are the executable form of this document. They generate JSON Schema files so VS Code and agents get validation while editing. **Proposal:** rules that compare several fields are not in the JSON Schemas; `content:validate` is authoritative.

## Layout

```text
content/
  catalog.json                       published IDs, versions and content hashes
  courses.json
  skills/<courseId>.json
  exercises/<courseId>/<exerciseId>.json
  flashcards/<courseId>/<deckId>.json
  dedicated/<profileCode>/...        exercises or cards for one student
  profiles/<profileCode>.json
```

"Dedicated" does not mean private: it is public like the rest.

**Proposal:** `courses.json` is an array of courses and each `skills/<courseId>.json` an array of skills, each listing that course in `courseIds`. An exercise file is named after its ID, and its stages may use skills of any course.

## Catalog and course packs

`content/catalog.json` is committed. Building a pack from published content records each item's ID, version and content hash there; the validator compares the working files against it. **Proposal:** the file name and location.

The content hash is the SHA-256 of the item's JSON normalised to sorted keys and no insignificant whitespace, so reformatting a file needs no new version (owner decision). **Proposal:** it covers the JSON as written, without schema defaults, so adding an optional field to the schema changes no hash.

**Proposal:** the catalog is `{ "schemaVersion": 1, "entries": [{ "id", "version", "status", "contentHash" }], "packs": [{ "courseId", "version", "contentHash" }] }`; a retired entry may add `replacedBy`, and `packs` keeps the last pack built for each course so that pack versions never restart. A pack file is named `course-<courseId>-<version>.json` and is never overwritten with different content.

A course pack is one JSON file holding the course, its skills, its published exercises and retired tombstones, with a pack version number. **Proposal:** its fields are `schemaVersion`, `version`, `course`, `skills`, `exercises` and `tombstones`, and the pack builder increases `version` when the pack content changes. A pack need not be self-contained: prerequisites, the two-practice-item rule and `replacedBy` targets are checked across all content (owner decision). Flashcard, interactive-figure and dedicated packs are not yet specified.

## Numerical expressions

`checks` and graph `expr` use numbers with a decimal point, `+ - * /`, `^`, parentheses and `sqrt()`. A graph expression also uses the variable `x`. A check compares two expressions with `==` and allows a tiny rounding error (**Proposal:** relative tolerance `1e-9`, with an absolute tolerance of `1e-12` so that comparisons with zero work). As in usual notation, `^` binds tighter than a leading minus: `-2^2` is `-4`. Multiplication is always written `*`. Parse expressions; never evaluate them as code. **Proposal:** an expression is at most 1000 characters, and one that is longer or does not give a finite number is an error.

## Common rules

- Course, topic, skill, exercise, flashcard and interactive-task IDs are lowercase kebab-case, permanent and unique across those content entities. A guided stage ID is unique within its exercise; its practice-item identity is the pair `(exerciseId, stageId)`. Slot IDs are unique within a stage; card and distractor IDs share a separate namespace unique within that stage. Figure element IDs are unique within a figure. Local IDs may use the casing shown in the figure examples. References resolve in their corresponding scope.
- Each independently versioned content entity has `schemaVersion`, `id`, `version` (bump on any change) and `status`: `draft`, `published` or `retired`. Profiles use `code` rather than `id`, have a `version` and follow their own schema. Embedded elements inherit their containing entity's version and status.
- Only published items are playable. Published content is never physically deleted: to delete it, set its `status` to `retired`, increase its `version` and keep its file (owner decision). Content counts as published once it is committed with `status: published` on the current branch, or recorded in the catalog; drafts that never reached that state may be removed (owner decision). Keep previously published IDs as retired tombstones in the content catalog and packs so references and history remain identifiable; a retired skill may name `replacedBy`. It names a published item other than itself: when a replacement is itself replaced, update every earlier `replacedBy` to the new item and increase those versions (owner decision). Never reuse a retired ID.
- A material change to what a published skill tests requires an owner decision, recorded with the change, about preserving the skill and history or retiring it and introducing a different skill ID. Never silently reinterpret or transfer past ratings.
- `RichText`: a string; inline math between `$…$`, display math between `$$…$$`, `**bold**`, `*italic*`. No HTML, no links.
- Assets are declarative figures. Raster images are not needed in v1.

## Course and skill

```json
{ "schemaVersion": 1, "id": "3e-maths", "version": 1, "status": "published", "title": "Mathématiques 3e", "topics": [{ "id": "thales", "title": "Théorème de Thalès" }] }
```

```json
{
  "schemaVersion": 1, "id": "thales-recognise", "version": 1, "status": "published",
  "courseIds": ["3e-maths"], "topicIds": ["thales"],
  "title": "Reconnaître une configuration de Thalès",
  "prerequisites": []
}
```

A skill is what FSRS schedules. Make it small enough to be practised in one stage and self-rated honestly. It needs at least two practice items before publication; three or more are preferred.

A **practice item** is one stage of a guided exercise, one flashcard, or one interactive task. Each names exactly one `skillId`. Topic records are embedded in their course and inherit its version and status. A course topic is the unit the learner marks as a lesson seen in class. A skill's nonempty `topicIds` lists all its associated lessons, which can span its `courseIds`; each topic belongs to exactly one course. Validate that every topic resolves in an associated course and that each associated course contains at least one linked topic. A single skill and its history are shared across its lessons.

## Type `guided-slots` (the mockup)

See the [example](examples/thales.exercise.json): the first of the mockup's three stages, with the figure. The draft examples [non-parallel](examples/thales-non-parallel.exercise.json) and [missing-alignment](examples/thales-missing-alignment.exercise.json) practise recognising when the stated configuration does not justify applying Thalès.

| Field | Meaning |
|---|---|
| `statement` | Text, list of known values, goal |
| `figure` | Optional figure |
| `stages[]` | Ordered stages |
| `solution` | Ordered list of RichText steps for the whole exercise |
| `checks` | Optional arithmetic assertions verified by the validator |

Stage:

| Field | Meaning |
|---|---|
| `id`, `skillId`, `title`, `description` | Identity and skill-linked question, usable independently |
| `given` | What earlier stages established. Required for every stage but the first, so a stage can be reviewed alone |
| `solution` | Ordered RichText answer to this stage, usable independently |
| `graphDescription`, `edges` | Predefined arrows between slot IDs |
| `slots[]` | `id`, `label`, `accept` (card IDs), `fixed` (card pre-placed in easy mode), `wide`, exactly three progressive `hints`. Each stage has at least one valid `fixed` card |
| `cards[]` | Correct or acceptable cards |
| `distractors[]` | Wrong cards with `diagnostic`: one RichText or a progressive list |
| `distractorCount` | How many distractors are drawn each time (default 3) |

Behaviour, as in `trois-chemins.js`:

- For an exercise containing any non-expert skill, show skill-linked questions separately. Each stage uses its own automatically selected level: easy pre-places its `fixed` cards; intermediate starts with all slots empty; expert shows the question, relevant statement, figure and `given` only, with no guided steps or hints.
- If all the exercise's skills are expert, show the original exercise as a whole: question and relevant figure, without guided steps or hints. The learner solves it independently, reveals the complete solution and gives one rating for all the exercise's skills. No written input is required.
- In easy and intermediate modes, cards and drawn distractors are shuffled. A card fills at most one slot. "Vérifier" is available at any time; a stage is validated when every slot holds an accepted card. Hints are offered per slot after checking; a distractor shows its diagnostic as soon as the stage is checked, and a progressive diagnostic advances with the slot's hints.
- The appropriate stage solution, or the complete solution for a whole exercise, can be opened without changing the learner's work.
- Before revealing an answer, encourage the learner to write their reasoning and calculations on paper. This is optional and is not checked or collected by the app.
- An unfinished stage can be resumed. A draft is discarded if the exercise `version` changed.

There are no level buttons, and the level is never named to the learner; only the help shown changes. The levels apply to guided exercises, not automatically to flashcards or interactive figures; see [04](04-learning-engine.md).

## Type `flashcard`

```json
{
  "schemaVersion": 1, "type": "flashcard", "id": "fc-identite-remarquable-1", "version": 1,
  "status": "draft", "skillId": "identities-expand",
  "front": "Développer $(a+b)^2$.",
  "back": "$(a+b)^2 = a^2 + 2ab + b^2$",
  "explanation": "Le terme $2ab$ vient des deux produits croisés."
}
```

Show front, reveal back, then rate.

## Type `interactive-figure`

```json
{
  "schemaVersion": 1, "type": "interactive-figure", "id": "thales-drag-parallel-1", "version": 1,
  "status": "draft", "skillId": "thales-converse",
  "prompt": "Déplace $E$ pour que $(DE)$ soit parallèle à $(BC)$.",
  "figure": { "…": "see Figures" },
  "goal": [{ "check": "parallel", "lines": [["D", "E"], ["B", "C"]], "toleranceDegrees": 1 }],
  "solution": ["$E$ doit vérifier $\\frac{AE}{AC} = \\frac{AD}{AB}$."]
}
```

Allowed goal checks (all must hold): `near` (point, target, tolerance), `distance`, `ratio`, `parallel`, `perpendicular`, `collinear`, `parameter` (slider value). Extending the list requires code and tests. The check gives feedback; the learner still self-rates.

## Figures

A declarative description rendered by an adapter over JSXGraph, so content never depends on the library's API.

```json
{
  "boundingBox": [-1, 8, 11, -1],
  "keepAspectRatio": true,
  "axes": false,
  "alt": "Triangle ABC ; D sur [AB], E sur [AC], (DE) parallèle à (BC).",
  "caption": "Figure non nécessairement à l'échelle.",
  "elements": [
    { "id": "A", "kind": "point", "at": [5, 7], "label": "A" },
    { "id": "B", "kind": "point", "at": [0, 0], "label": "B" },
    { "id": "AB", "kind": "segment", "points": ["A", "B"] },
    { "id": "D", "kind": "pointOn", "on": "AB", "ratio": 0.6667, "label": "D", "draggable": false },
    { "id": "mAD", "kind": "lengthLabel", "points": ["A", "D"], "text": "4 cm" }
  ]
}
```

`ratio` runs from the segment's first point to its second. The optional `caption` is visible text, for example when a figure is not to scale.

Element kinds for v1: `point`, `pointOn`, `segment`, `line`, `circle`, `polygon`, `angle`, `rightAngle`, `parallelMarks`, `lengthLabel`, `functionGraph` (`"expr": "x^2 - 2*x"`), `slider`, `text`. References point to earlier element IDs.

Fields of each element, besides `id` and `kind` (owner approved); `?` marks an optional field:

| Kind | Fields |
|---|---|
| `point` | `at` `[x, y]`, `label?`, `draggable?` (default false) |
| `pointOn` | `on` (a `segment` or `line`), `ratio`, `label?`, `draggable?` |
| `segment`, `line` | `points` (two), `dashed?` |
| `circle` | `center`, then either `through` or `radius`; `dashed?` |
| `polygon` | `points` (three or more), `filled?` |
| `angle` | `points` (side, vertex, side; anticlockwise), `label?`, `marks?` (1 to 3) |
| `rightAngle` | `points` (side, vertex, side) |
| `parallelMarks` | `segments` (two or more), `count?` (1 to 3) |
| `lengthLabel` | `points` (two), `text` |
| `functionGraph` | `expr`, `domain?` `[min, max]` (default: visible width), `label?`, `dashed?` |
| `slider` | `at`, `min`, `max`, `step`, `value`, `label` |
| `text` | `at`, `text` |

A point reference names a `point` or a `pointOn`. `parallelMarks` is accepted but draws nothing: no symbol shows on a figure that lines are parallel, so the statement, `alt` or caption says it (owner decision). **Proposal:** on a `segment`, `ratio` is between 0 and 1 (on a `line` it is free); a reference list does not repeat an element; `radius` and `step` are positive; a slider has `min` < `max` with `value` between them; `domain` is ordered; `boundingBox` is `[xmin, ymax, xmax, ymin]` with a positive width and height; `expr`, the `text` fields and a slider `label` are not empty. Labels and texts are plain text without LaTeX, and colours come from the app, not from content (owner approved). A graph expression may use `x` and the IDs of earlier sliders (owner decision), so a slider ID is letters, digits and `_`, and is neither `x` nor `sqrt` (**Proposal**).

**Proposal:** the app draws a slider's track 20% as wide as the bounding box, starting at `at` and increasing to the right (shortened if it would leave the box), and an arrow key moves a draggable point by 10 screen pixels.

## Profile

See the [example](examples/p-7f3k.profile.json). The code is random (`p-` plus four or more characters), never derived from a name. `courses` selects course packs; `dedicated` adds the profile's own pack; `settings` overrides defaults. Unknown future fields (such as exam dates) must be ignored by older apps.

## Validator

`npm run content:validate` fails on:

- schema errors, duplicate IDs, broken references, a skill topic outside its associated courses or an associated course with no linked topic, prerequisite cycles;
- any formula KaTeX cannot render;
- a slot with no accepted card, a `fixed` card not in `accept`, fewer distractors than `distractorCount`, hints not equal to three;
- a stage without a fixed card or an independently usable solution, or without `given` (except the first);
- a published skill with fewer than two published practice items;
- invalid figure references or expressions, or an interactive goal already satisfied at start;
- a false `checks` assertion;
- a previously published content ID absent from the current catalog, including its retired tombstones (regression guard);
- a published ID in the catalog whose item is missing or back to `draft` (keep it published with a higher `version`, or retire it). A newly published item not yet in the catalog is allowed, because the pack build adds it. Likewise, a `retired` file with a higher `version` than its catalog entry, whether that entry says `published` or `retired` (for example to change `replacedBy`), is a pending update: the pack build updates the entry;
- a physical deletion: a course, skill or exercise committed as `published` or `retired` on the current branch, or recorded in a catalog committed there, that is now missing. Other branches and stashes are not searched. An old file that cannot be read is searched for the IDs it still shows, with a warning (owner decisions). Outside a Git repository this check cannot run, and the validator says so (**Proposal**). History is read by path, so renaming the content folder loses it; this is an accepted limit (owner decision);
- a published skill with a prerequisite that is not published, or a `replacedBy` that does not name a published skill;
- a changed item whose `version` did not increase.
