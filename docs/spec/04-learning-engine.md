# Learning engine and user data

Background: [ts-fsrs quick start](https://open-spaced-repetition.github.io/ts-fsrs/guide/quick-start), [FSRS-7 model](https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-7).

FSRS was designed for recall of facts. Applying it to multi-step skills with variants is a design choice of this product; observe real use and revisit intervals if they feel wrong.

## Scheduler settings

| Setting | Value |
|---|---|
| Model | FSRS-7, its 34 default weights |
| Intervals | fractional days; keep full timestamps, never round to dates |
| Desired retention | 0.90 (profile can override) |
| Learning and relearning steps | `10m` |
| Model override of steps | Off (`allowModelOverride: false`); keep the library's rating-specific learning-step policies |
| Fuzz | off, so replay is deterministic |
| Card | one per skill |
| Day boundary | 04:00 local time |

Ratings are self-assessed:

| Rating | French explanation |
|---|---|
| 1 Again | « À revoir : je n'ai pas réussi sans aide, ou j'ai eu besoin de la réponse. » |
| 2 Hard | « Difficile : j'ai réussi sans aide, avec effort. » |
| 3 Good | « Bien : j'ai réussi sans aide, avec quelques hésitations. » |
| 4 Easy | « Facile : j'ai réussi sans aide, facilement. » |

French wording is gender-neutral: say « sans aide », not « seul ». This also applies to text shown in the storyboard. The rating buttons do not show the resulting next review date.

Recommend « À revoir » when the learner needed the solution or an answer-revealing hint, including a third hint. Explain that Hard, Good and Easy are successes for FSRS. Do not force a rating or infer it from help or solution use; all four choices remain available.

## When a rating is recorded

- Guided exercise: after each stage, once it is validated, or once the learner has opened the solution and chooses to finish the stage.
- Expert skill-linked question: after revealing its answer.
- Whole expert exercise: after revealing the complete answer, ask for one rating based on the weakest step and apply it to every skill in the exercise in one transaction. This can review some skills before they are due.
- Flashcard: after revealing the back.
- Interactive figure: after the goal is met or the solution is opened.
- Leaving before rating records no review; the draft is kept.

Before revealing an answer, encourage the learner to write their reasoning and calculations on paper; neither writing nor submission is required. After a successful rating, ask whether the learner solved the relevant question independently before seeing the answer, without guided cards, hints or other help. Ask this at every exercise level: « As-tu résolu cette question avant de voir la réponse, sans cartes guidées, indices ni autre aide ? » For a whole exercise, ask whether this was true of every step. Record the yes/no self-report; for Again record no independent success. This is the learner's assessment, not an app check or a record of individual hints, checks, errors or solution views. Never change the rating based on the report. Explain that the app does not check written work and that « learnt » is an estimate, not proof.

## Definitions

| Term | Meaning |
|---|---|
| Reviewed | the skill has at least one rating |
| Memory interval | `scheduler.model.nextInterval(card, 0.9)`: days until predicted recall falls to 90%, computed after each review |
| Due | the current instant is at or after `dueAt`, regardless of interval or learning state |
| Successful review | a self-rating of Hard, Good or Easy; Again is not a success |
| Independent success | a successful review with the learner's yes self-report, made while the skill's level before the review was expert |
| Learnt | current level is expert, memory interval is at least 21 days, and there has been an independent success since the last reset or demotion; this is a self-reported estimate, not proof of mastery |

In FSRS-7, `stability` and `stabilityFast` are internal values. Neither is the interval at 90% recall, so never compare them with a number of days. The memory interval always uses 0.9, even when a profile changes desired retention.

Pin the library and every effective scheduler policy, including maximum interval, chronology and rounding; verify the installed API and behavior. Preserve fractional elapsed time and full timestamps. If the chosen scheduler cannot satisfy these rules, stop and resolve it before implementation. A ten-minute step applies according to the library's rating-specific rules; disabling model override does not mean every rating always schedules exactly ten minutes.

## Exercise level

Replaces the mockup's level buttons for guided exercises. Each skill has a persisted level, initially easy, even if practised using a flashcard or interactive figure. Those item types keep their own presentations; their ratings still advance or reset the skill's level. Use the skill's level before the review for its presentation and independence eligibility.

After each rating, calculate the new FSRS state and memory interval first, then update the level:

1. Again resets it to **easy** and clears independent-success evidence.
2. Otherwise, compute the interval cap: easy below 7 days, intermediate from 7 to under 21 days, expert at 21 days or above.
3. If the previous level is above the cap, demote to the cap and clear independent-success evidence. Otherwise promote by at most one level, without exceeding the cap. A success at the cap retains the current level.
4. A successful review whose **previous** level was expert and whose independent-success answer is yes establishes evidence only if the resulting level is still expert. Evidence persists until a reset or demotion.

Thus a single early Easy cannot skip intermediate or establish « learnt »: even a large interval first promotes easy to intermediate; a later success can promote intermediate to expert; an independent success while already expert is still required. A self-report on the promotion review is not expert-level evidence. A reset or demotion removes « learnt »; the interval and expert-level independent success must be regained.

| Level | Guided exercise presentation |
|---|---|
| Easy | guided slots with fixed cards pre-placed |
| Intermediate | guided slots, none pre-placed |
| Expert | question only, then reveal the answer for self-comparison |

In easy and intermediate modes, predefined arrows and hints remain available. No written input is required in expert mode. For mixed levels, present skill-linked stages separately; for an all-expert exercise present the whole exercise and apply its single rating and independence self-report to all its skills, updating each skill's state separately.

## Daily queue

A pure function of (content, profile, seen topics, skill introductions, card states, review history, clock, random source).

1. **Due reviews** of published skills in the profile's courses, lowest retrievability first.
2. **Unrated skills** with at least one linked topic in the profile's courses that the learner marked seen, whose prerequisites have each received at least one successful rating. Include previously introduced skills without consuming another allowance, then include not-yet-introduced skills up to `newSkillsPerDay` (default 5) minus distinct skills already introduced today. Within each group, order by the first eligible marked topic, then content order; include each skill only once even if multiple linked topics are marked.
3. Interleave topics and courses; never the same skill twice in a row unless nothing else is left. The 04:00 local boundary counts new skills introduced on a study day; it does not make reviews due early.
4. A card in a learning step, or with an interval under 24 h, returns in the same session once due.
5. For each queued skill pick one practice item: the least recently seen, random among ties. Store practice-item identity for this purpose.
6. For a guided exercise with any non-expert skill, show a selected skill-linked stage on its own with its `given` block as applicable. When several new skills belong to successive stages, they may be played together as separate skill-linked questions.
7. If every skill in the selected guided exercise is expert, show the whole exercise when any of its skills is due. Apply the resulting single rating to all its skills, including those not yet due, and remove or recompute any now-obsolete entries in the queue.

The learner can stop at any time. Show the remaining count, without streaks or penalties.

**Waiting for a short step**: when the only cards left to return are not yet due, say from which clock time they return, never with a countdown. Offer « Terminer la séance » (the default) or « Explorer en attendant ». When the time arrives, offer « Revoir maintenant ». A card not reviewed is offered at the next session.

**Lessons seen in class**: initially no topics are marked. Show the learner the topics for their profile's courses, allow marking and unmarking them at any time, and recompute the queue after changes. Identify a mark by `(courseId, topicId)`; a skill may be linked to multiple lessons and qualifies for automatic introduction when at least one linked lesson in a profile course is marked. Other queue eligibility rules still apply. If no eligible new skills exist, explain that the learner can mark lessons seen or browse freely. Unmarking a topic only prevents automatic introduction when no other linked profile topic remains marked; it never suppresses existing due reviews or erases progress. Preserve marks for temporarily missing or retired topics, without using them to qualify skills; restore their effect if the same topic returns.

**Introduction**: a skill is introduced when the learner first starts its practice item, not when the item is merely listed or a rating is recorded. Persist the timestamp before starting, including when leaving without rating; resuming it does not count again. In a multi-stage exercise, introduce each skill when its stage starts. Count distinct first introductions since the latest 04:00 local study-day boundary, including those from free browsing; clamp the remaining daily allowance to zero.

**Free browsing**: any published item of the profile can be opened, including from an unmarked topic or with unmet prerequisites. Its rating is recorded and updates FSRS like any review. It is not blocked by the daily limit, but skills first introduced this way count towards it. An already introduced but unrated skill remains eligible for automatic selection once its topic and prerequisites qualify; resuming it does not consume another daily allowance.

## User data

Persist review history for scheduling and least-recently-seen selection, the learner's independent-success self-report, skill introductions and seen-topic marks, and the full FSRS card state and level for each skill. One rating and its affected card states are committed together. Store no individual hint, check, error or solution-viewing activity.

```sql
CREATE TABLE review (
  id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL UNIQUE, -- local review order, preserved in backups
  skill_id TEXT NOT NULL,
  item_id TEXT NOT NULL,            -- exercise, flashcard or interactive task
  stage_ids TEXT,                   -- JSON array for guided stages, null for other item types
  occurred_at TEXT NOT NULL,        -- UTC ISO 8601
  rating INTEGER NOT NULL,          -- 1..4
  exercise_level TEXT,              -- easy | intermediate | expert; null for other item types
  independently_solved INTEGER NOT NULL, -- self-report: 0 or 1; 0 for Again
  scheduler TEXT NOT NULL           -- JSON: model, library/config/weights identity and retention
);

CREATE TABLE card_state (
  skill_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,              -- serialised card, incl. stability, stabilityFast, difficulty
  due_at TEXT NOT NULL,             -- UTC ISO 8601 timestamp
  memory_days REAL NOT NULL,        -- memory interval at 90% recall
  level TEXT NOT NULL,              -- easy | intermediate | expert
  expert_independent_success INTEGER NOT NULL, -- 0 or 1 since last reset/demotion
  last_reviewed_at TEXT NOT NULL
);

CREATE TABLE draft (item_id TEXT, stage_id TEXT, item_version INTEGER, state TEXT, updated_at TEXT,
  PRIMARY KEY (item_id, stage_id));

CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE seen_topic (
  course_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  PRIMARY KEY (course_id, topic_id)
);

CREATE TABLE skill_introduction (
  skill_id TEXT PRIMARY KEY,
  introduced_at TEXT NOT NULL      -- UTC ISO 8601
);
```

- For a whole expert exercise, insert one review per skill with the same rating, independence self-report, time, exercise ID and expert level; record that skill's stage IDs as seen for variant selection. A split guided stage records its own stage ID. For non-guided items, `exercise_level` remains null; the previous skill level used for evidence is recovered from the ordered state transitions. Store the IDs seen at review time rather than reconstructing them from future content.
- Replay tests use the persisted local sequence and the scheduler configuration recorded for each review. Preserve the sequence on restore. If the system clock would put a review before the last review of an affected skill, do not record it; warn the learner to correct the clock. Library or model upgrades must define and test how old state and history remain usable; never silently reinterpret past ratings.
- Schema changes use numbered migrations run in a transaction, after creating and verifying a consistent database snapshot with the SQLite backup API or an equivalent SQLite-supported method. Do not copy a live database file as a snapshot.
- A database that cannot be read is never overwritten or deleted (same rule as the mockup). The app says so and asks the learner to load a backup, or to retry. Before restoring, set the unreadable file aside untouched; this replaces the verified pre-restore copy. If no usable backup exists or the learner cancels, offer to start fresh after explicit confirmation, also setting the file aside untouched. Keep the profile code and backup folder outside the database so that this recovery works.

## Backup and restore

```text
<chosen folder>/math-trainer/<profileCode>/
    <deviceId>.json                  latest export of that device
    history/<deviceId>-<date>.json    retained daily snapshots
```

```json
{ "formatVersion": 1, "profileCode": "p-7f3k", "deviceId": "…", "exportedAt": "…",
  "appVersion": "1.0.0", "reviews": [], "cardStates": [], "seenTopics": [],
  "skillIntroductions": [], "settings": {} }
```

- Export a consistent snapshot when the learner explicitly ends a session and on app quit; provide an end-session action for both the daily queue and free browsing. Write to a temporary file, then replace the target safely. Retain the last 14 days of daily snapshots when available. Local reviews are saved as they are rated, but the backup can lag until export succeeds.
- A device writes only its own files, so two computers do not intentionally overwrite each other's backups. Backups are snapshots, not automatic synchronization or merging.
- The learner selects a backup to restore. Show its profile, export time and app version. If local progress exists, require explicit confirmation and create and verify a separate pre-restore copy before replacing anything (for an unreadable database, see [User data](#user-data)). Restore the selected snapshot as a whole; never silently combine it with local reviews.
- Validate the complete backup and its compatibility before changing local data. Replace data transactionally; on cancellation, validation failure, interruption or restore failure, preserve or recover the prior local data and the pre-restore copy. Restore on a new computer uses the same validation.
- Drafts are not transferred.
- Show the date of the last successful export; warn if the folder is unavailable or the backup is older than 7 days. Say "file written", never "uploaded".
- Reject unknown `formatVersion` and another profile's file.
- Backups are not encrypted. They contain the profile code, review history including independent-success self-reports, scheduling states, lesson marks, introductions and settings; the cloud provider may be able to read them.
