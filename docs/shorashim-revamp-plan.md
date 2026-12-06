# Shorashim revamp: plan and mockups

**Status: DRAFT, planning only. Decisions B to E and G accepted by the owner on 2026-12-04 as recommended (Stage 0 started). On 2026-12-05 the owner dropped decision A (no Hebrew audio) and decision F (no noun-root assignment, no spreadsheets), and added decision H (a default picture on every card, reviewed by him before anyone sees it). He also asked to see the first output of the forms and groups before Stage 2.** Nothing in the live tool, rules, functions or data changes with this PR. Only files under `docs/`.
Supporting research (full detail): [`shorashim-revamp/research/`](shorashim-revamp/research/). Mockups are pictures made from HTML in [`shorashim-revamp/mockups/`](shorashim-revamp/mockups/) (fictional names and numbers).

## 0. Summary and decisions for the owner

The plan: one screen, one path. The boy opens Shorashim and presses **Start**. The tool picks today's words, mixes old with new (especially look-alikes and same-meaning words), tests mostly by multiple choice and games (English meanings read aloud with the browser voice the site already uses; Hebrew is not read aloud), and decides when a word is mastered. Booklet is a second button. Perakim is **left out** (section 9).

Things I found that change the plan:

1. **No Hebrew is spoken today, and none will be (owner, 2026-12-05).** Only English meanings are read aloud, by the browser voice the site already uses. No Hebrew voice test and no Hebrew recordings (old decision A, dropped).
2. **The Perek Yud-Ches (108) and Yud-Tes (125) lists are only partly in the repo** (70 and 84 words). The rest lives only in the Firebase catalog. They need a read-only export of the *word catalog* (not student data) before the bank can be built.
3. **Today Shorashim already gives Student Rewards points** (1 point per 100 words reviewed, plus approved recordings). You want Shorashim points to stay inside Shorashim. Decision D.
4. **Today's student data is world-readable and world-writable** (`shorashimLearning`, `firebase-rules.json:320`) and each save overwrites the boy's whole record. The new data must go to a new node with proper rules. That makes the build **HIGH RISK** (student data, database rules).
5. **The merged bank is bigger than "10 roots per level" suggests**: about 730 entries, about 600 unique roots, so **about 60 levels**. About 270 vocab entries are nouns. They need no root assignment: every entry is its own base word (the root for a verb, the word itself for a noun, e.g. בית, בהמה, בן, אדם), and both nouns and verbs are taught with their common prefixes and suffixes (section 3). Level count is recomputed in Stage 1 (about 60 to 73 at 10 base words per level).
6. **Every card gets its own default picture (owner, 2026-12-05, decision H).** About 730 pictures, made once and stored, none shown until he approves it on a review page. Section 10A; it is its own stage (Stage 1A).

### Decisions A to G (B to E and G accepted as recommended 2026-12-04; A and F dropped by the owner 2026-12-05)

| # | Decision | My recommendation |
|---|---|---|
| A | ~~Hebrew audio~~ **DROPPED (owner, 2026-12-05).** Hebrew words are not read aloud. Only English meanings are read aloud, with the browser voice the site already uses. | No Hebrew voice test, no recordings. Nothing to build for Hebrew audio. |
| B | **Perakim**: leave out of version 1? | Yes, leave it out (section 9). Optional later: teacher-built lists for the perakim the school actually learns (Perek 18 and 19 already exist). |
| C | **Games for the first release**: pick from the 8 on mockup 4. | Match Up, Root Detective, Listen and Tap, Odd One Out first. With no Hebrew audio, Listen and Tap becomes "hear the English meaning, tap the Hebrew word". The mockups still show speaker buttons on Hebrew words; they are drawn before this decision and are updated before Stage 2. |
| D | **Student Rewards link**: stop the current automatic Student Rewards points from Shorashim when the new tool goes live? | Yes, stop it at the switch-over, announced to teachers. It touches shared reward code, so it is its own small, tested change. |
| E | **Export the two Perek word lists** (read-only, word catalog only, after school hours)? | Yes. I will not touch student records. |
| F | ~~Teacher assigns roots to nouns~~ **DROPPED (owner, 2026-12-05).** Every entry is its own base word (verb: its root; noun: the word itself). Nouns and verbs are both taught with common prefixes and suffixes. | No spreadsheets for the owner. Look-alike and same-meaning groups use the auto-found lists as they are (section 3). |
| H | **Default picture on every card** (new, owner, 2026-12-05): an object or symbol that shows the meaning (בית a house, שלח a mailbox, אמר a speech bubble, זכר a thinking bubble). Boys can still change or decorate it. Made once, stored, never live. He approves every picture on a review page first. | Accepted as asked. Plan, cost and Stage 1A are in section 10A. Pilot on 30 words before making the rest. |
| G | **Frequency order**: keep Vocab 1, then 2, then 3, sorted by Chumash counts inside each tier? | Yes (section 3). No Jewish frequency list I could find is freely usable. |

### Stage 0 progress (2026-12-04)

- **E done:** read-only export of the word catalog node only (`posukPractice/shorashimLearning/catalog/shorashim`, no student records, no writes): **233 Perek words, exactly 108 (Perek 18) and 125 (Perek 19), as you said**; the other 689 catalog rows are the Vocab copies. Saved as [`data/perek-18-19-export.json`](shorashim-revamp/data/perek-18-19-export.json). 182 of the 233 match a Vocab word spelling exactly (without vowels), so about **51 are new** to the bank before the booklet and root matching is applied. Class catalogs (`classes/<id>/catalog`) were not read.
- **F dropped:** the roots-to-assign sheet was removed from this PR. The auto-found look-alike and same-meaning candidates stay as the input for the bank build: [`research/lookalike-candidates.csv`](shorashim-revamp/research/lookalike-candidates.csv).
- **A dropped:** no Hebrew audio work.
- **H added:** pictures plan in section 10A; nothing made yet.
- **Owner checkpoint:** before Stage 2 starts, I show him the first output of the generated forms and the look-alike and same-meaning groups (a short readable sample, not a spreadsheet to fill in).
- **C, D, G:** recorded as decisions; nothing built.

## 1. What the current Shorashim saves (answer to point 12, first part)

Full audit with file and line references: [`research/audit-current-shorashim.md`](shorashim-revamp/research/audit-current-shorashim.md). In plain words:

- **One Firebase record per boy.** Path `posukPractice/shorashimLearning/students/<id>` for classes `et` and `wt`; `posukPractice/shorashimLearning/classes/<classId>/students/<id>` for every other class (`shorashim/app.js` lines 14 to 36, 195 to 209).
- **What is in it:** `cards` (one entry per word he made a flashcard for; `learnedAt` is the time he saved it, and that is what "learned" means today; also his pictures and drawings), `practice` (per word, how many times he got each activity right, plus a `legacy` flag), `reviewCycles`, `dailyReview`, `path`, `stats`, `presence`, `gamesPlayed`, `gameBests`, `totalActiveSeconds`, `lastActive`, `myPictures`. (`sessions` and `activeSession` are never filled.)
- **Other places:** Match leaderboard `leaderboards/match/<pairs>/<id>`; voice recordings `recordings/<id>/<date>` and `recordingEvents/...`; drawings and recordings in Firebase Storage.
- **In the browser:** only a cached copy of the record and a few preferences. No real progress lives only in a browser.
- **"Mastered" is not saved.** It is worked out: a learned word is mastered when he got it right in **5 different activities out of 7** (Matching, Multiple Choice, Tracing, and the games Match, Target Shoot, Whack-a-Word, Word Race). Words that met the older rule before 2026-12-01 stay mastered (`practice[key].legacy`).
- **Points:** 1 point per 100 words reviewed (max 10 a day), recordings 2 or 3 points once a teacher approves. They live in Student Rewards on the server, not in his Shorashim record.
- **Find the Shoresh** (off unless the teacher turns it on): 375 roots, 1,229 forms. A right answer adds one to a counter for each learned word with that root. It does not save which root he chose or his score.
- **Readers:** the teacher pages read the whole record. Student Report, Activity History and the School usage report read only `cards[].learnedAt`, `gamesPlayed`, `totalActiveSeconds`, `lastActive`. The parent dashboard and the ChatGPT report feed read only the base path, so boys in classes other than `et`/`wt` are missing there today (a bug to fix in the same stage).
- **Not verified:** how many real records exist and what shape live data really has (I did not read live data).

## 2. The experience (screens)

One tool, no mode menu. Everything below is a picture, not built.

| # | Screen | What it shows |
|---|---|---|
| 1 | Home | One big **Start** button with today's plan ("14 words, about 8 minutes"), the 10 roots of this level, My words counts, next unlock. **Booklet** sits in the top bar. |
| 2 | Word | The word big, speaker button, meaning, root, its family (same root), and three "do it now" actions. Learn, hear, practise, review on one screen. |
| 3 | Question | Hebrew or sound, four answers, **a speaker beside every answer**. No typing. Kind feedback, points. |
| 4 | Games | The game types to pick from. |
| 5 | Level | The 10 roots, status of each, the 8-of-10 and 10-of-10 messages. |
| 6 | Fun shelf | Points unlock games, themes, badges. |
| 7 | Booklet | Weeks 1 to 11, Friday readiness. |
| 8 | Perakim | Shown only to illustrate; **not approved** (section 9). |
| 9 | Teacher view | Each boy's level, mastered, learning, needs work; words the class keeps missing. |

![Home](shorashim-revamp/images/01-home.png)
![Word screen](shorashim-revamp/images/02-word.png)
![Question](shorashim-revamp/images/03-question.png)
![Games](shorashim-revamp/images/04-games.png)
![Level](shorashim-revamp/images/05-level.png)
![Fun shelf](shorashim-revamp/images/06-rewards.png)
![Booklet](shorashim-revamp/images/07-booklet.png)
![Perakim (not approved)](shorashim-revamp/images/08-perakim.png)
![Teacher view](shorashim-revamp/images/09-teacher.png)

Note: the top bar in the pictures shows a Perakim button for illustration only; in the plan it is not there (section 9).

Navigation rules: one Start button; **Back** is always top left; the only other buttons in the top bar are Booklet and (if approved) Perakim; big touch targets; text never overlaps (the repo's no-overlap test must pass for the new pages at all three window sizes). Computer-first layout, with a two-column layout at 1280 pixels and one column when narrow.

## 3. The word bank (points 4 and 5)

Detail and numbers: [`research/wordbank-analysis.md`](shorashim-revamp/research/wordbank-analysis.md). V = verified from repo data, E = estimate.

- **Sources in the repo:** Vocab L1 231 + L2 315 + L3 143 = 689 entries; Booklet 180 roots (30 weeks of 6). (V)
- **Perek lists:** Yud-Ches and Yud-Tes are Perek 18 and 19 of Bereishis. Repo holds 70 + 84 words; the live 108 + 125 need the export (decision E). 27 of the 153 repo words are new to the bank, the rest overlap. (V)
- **Duplicates:** 689 vocab entries have 652 unique spellings without vowels. Almost all collisions are different words that look the same (שֵׁם / שָׁם, אָדָם / אָדֹם), so the key must include the vowels and the English. The only true duplicate is אַף (L1 and L2). About 109 of the 180 booklet roots are already in the vocab or the existing root bank; about 71 are new. (V)
- **Merged bank:** about **730 entries, about 600 unique roots (range 550 to 650), about 60 levels** at 10 roots per level. (E)
- **Three layers, so confusion is handled on purpose:**
  - **Root** (אמר), the unit a level counts.
  - **Word** (אָמַר), kept apart by vowels and English; this is what is reviewed.
  - **Form** (וַיֹּאמֶר), real Chumash forms from the existing Find the Shoresh bank (375 roots, 1,229 forms). The family on screen 2 comes from here.
- **Order:** Vocab 1, then 2, then 3, then booklet-new, then perek-new. Inside each tier, sort by how often the root occurs in Chumash, counted by us from the repo's Sefaria "Miqra according to the Masorah" text (`weekly-quiz/torah-pointed.json`, 5,846 pesukim, 80,708 words; Jewish source, public domain). Vocab levels are already roughly frequency-ordered (Spearman -0.49 at word level, -0.36 at root level) but alphabetical inside, so the in-tier sort improves it. I did **not** re-sort everything by frequency alone: Level 3 has 7 words occurring 100+ times, Level 1 has 12 occurring 3 or fewer times. I found **no freely usable Jewish frequency list**; the only complete lemma-tagged data (OSHB) is Christian-origin. (V for counts, E for the homograph-inflated ones)
- **Booklet is not frequency-ordered** (later weeks are slightly more frequent), so Booklet mode keeps the school's week order.
- **Base words, no noun roots (decision F, dropped):** every entry is its own base word: the root for a verb, the word itself for a noun (בית, בהמה, בן, אדם). A level counts base words. Nothing is assigned by hand.
- **Forms with prefixes and suffixes:** both nouns and verbs are taught with their common prefixes and suffixes so a boy recognizes the same word in other shapes (בית → הבית, בבית, ביתו; אמר → ויאמר, אמרתי). Verbs already have real forms from the Find the Shoresh bank (375 roots, 1,229 forms). Nouns and the other verbs have none yet. **Proposal for Stage 1:** build them by script from a fixed list of common prefixes (ו, ה, ב, ל, מ, כ, ש and combinations) and suffixes (ו, ם, ן, י, ך, נו and the plural endings), and keep only shapes that really occur in the Chumash text (`torah-pointed.json`), so no invented forms reach a boy. Not yet tested; the first run shows how many entries get at least 2 real forms.
- **Look-alike and same-meaning groups:** auto-found and used as found, no teacher review step (owner, 2026-12-05). 99 look-alike candidates (e.g. אבה / אהב, ירא / יאר, עבר / ערב, בחר / ברח, ברא / באר, ישר / יסר) and 126 same-meaning groups (e.g. אָדָם / אִישׁ / אֱנוֹשׁ man; גוֹי / עַם nation; גֶּשֶׁם / מָטָר rain; בָּרַח / נָס ran away). Lists: [`lookalike-candidates.csv`](shorashim-revamp/research/lookalike-candidates.csv). Pairs the script cannot judge are simply left ungrouped; the bank still works without them.
- **Where the bank lives:** a static file in the repo built by a script (like the booklet), with permanent ids. Nothing is rewritten in Firebase. Old ids (`chumash-vocab-l1-001`, `booklet-3rd-w01-1`, Perek `19-1-shnayim`) map to new ids so old progress carries over.

## 4. Levels (point 5)

- Level n = 10 roots. Progress bar counts roots mastered; a root is mastered when **all its words in the bank are mastered** (for roots with many forms, only the words from the lists, not every Chumash form; the extra forms are practice material, not the mastery gate).
- **8 of 10 mastered:** the next level opens and he may work on both. **10 of 10:** he officially levels up (level number, badge, celebration). If a mastered word later slips back to "needs mastering", the level badge stays, it is not taken away.

## 5. Mastery and review scheduling (points 2, 3, 6)

All of this runs in one small, pure JavaScript engine with unit tests (no screen, no Firebase), so it can be tested on thousands of fake days.

### Per-word state

`new` → `learning` → `mastered` ↔ `needs mastering`. Saved per word: counts of right and wrong per activity type, `firstSeenDay`, `lastSeenDay`, `rightDays` (list of calendar days with a right answer), `recheck` (extra appearances owed), `nextDue` day, `interval`, `wrongRecent` (last 3 maintenance results).

### Mastered means

All of: (1) **at least 5 right answers**; (2) in **at least 3 different activity types** (hear to meaning, Hebrew to meaning, meaning to Hebrew, spot the root, odd one out, match, word family, fill the pasuk); (3) right answers on **at least 2 different calendar days**; (4) the **most recent check was on a later day than his first success and was right**; (5) no open `recheck`. So a word **cannot be mastered on day one**. (The current rule is 5 of 7 activities with no time gap; this is stricter and will move most boys' words down a step, which is why migration gives them an early check, section 8.)

### One mistake

A wrong answer does **not** reset counts. It sets `recheck = 3`: the word reappears 3 more times in the next minutes and sessions (in a different activity type each time, with an easier form first, the hint "listen again"), and is **always checked the next day**. If he is right on those, nothing is lost.

### After mastery (maintenance)

Mastered words come back at growing gaps: 3, 7, 14, 30, then every 45 days, one question mixed into normal sessions. Two wrong answers among the last 3 maintenance checks drops the word to `needs mastering`: it returns to the review pool with the same rules as `learning` (except its history of right days is kept, so it needs fewer to come back).

### The daily plan (the tool decides)

Each boy's session is built when he presses Start; he never chooses. Inputs: today's date, how long he usually works (his own average, clamp 6 to 12 minutes), what is due.

1. **Due words first**, oldest overdue first: `needs mastering`, owed rechecks, learning words past their gap.
2. **Maintenance** (mastered, due): up to 3 per session.
3. **New words**: up to 3 per day, only from the current open level, and only if due work is under the cap (about 10 reviews), so he is never buried. The first time a root appears he gets the whole family introduced one word at a time over days (אמר: אָמַר, then וַיֹּאמֶר, then אָמַרְתִּי ...).
4. **Mixing rule:** for every 4 questions, at least 1 is an older word; whenever 2 or more words from one look-alike or same-meaning group are in `learning`, schedule them back to back in an "odd one out" or match question, and use group members as wrong answers (distractors), but **only after** the word itself has been right once.
5. **Different ways:** the same word never appears twice in a row in the same activity type; the planner picks the type he has used least for that word.
6. **Length:** about 14 words or the time budget, whichever first. A "keep going" button offers more, never forces it.
7. If he skips days, the plan shrinks to a gentle catch-up (due words, at most 12) rather than a wall.

### Questions and games

Mostly multiple choice with 4 choices (3 for the youngest if the teacher sets it) plus games. No typing the meaning. English meanings and English answer choices have a speaker button using the browser voice the site already uses. Hebrew is not read aloud. A "no audio" switch is for quiet rooms.

### Points (stay inside Shorashim)

Right first try 10, right second try 5, wrong 0; effort: +25 for finishing the day's plan, +5 per day in a row (cap 25). Effort never exceeds a quarter of a day's points, so accuracy is the main source. Points unlock inside Shorashim only (games, themes, badges, section 2 screen 6). **No connection** to Student Rewards or the prize store (decision D). Unlock prices are config, not code, so you can tune them.

### Game types to pick from (decision C)

Match Up (flip cards), Root Detective (tap the root letters), Word Family Sort (drop words under their root tree), Word Race (speed streak, unlock), Odd One Out (look-alikes), Fill the Pasuk (short phrase), Listen and Tap (no reading needed), Level Boss (mixed round to finish a level). The existing games (Match, Target Shoot, Whack-a-Word, Word Race) can be re-skinned to feed this engine instead of being rebuilt, where their code is reusable.

## 6. Data model

New node, never the old one. Static bank in the repo; per-boy data in Firebase.

```
shorashimPath/<workspace>/<classId>/students/<studentId>/
  profile:   { level, openLevels:[3,4], createdAt, lastActive, totalActiveSeconds, theme, audioOn }
  words/<wordId>: { s:'learning', right:{act:n}, wrong:{act:n}, rightDays:['2026-12-04'],
                    recheck:0, due:'2026-12-05', gap:3, recent:[1,1,0], first:'..', last:'..', src:'migrated|new',
                    pic:{kind:'default|emoji|drawing', ref:'..'} }   // pic only when he changed it
  daily/<yyyy-mm-dd>: { planned:14, done:14, right:11, seconds:480, points:130 }
  points:    { total, spent, unlocked:{'game:word-race':ts, 'theme:ocean':ts, 'badge:streak5':ts} }
  summary:   { mastered, learning, needsWork, level, lastActive, totalActiveSeconds, gamesPlayed }  // for reports
shorashimBank (repo file, not Firebase): { roots[], words[], forms[], groups[], levels[] }
```

- `summary` is rewritten by the same save, so Student Report, Activity History and the usage report need only a small reader change.
- Saves are per field (not a whole-record overwrite), so two tabs or a quick refresh cannot erase progress.
- **Rules (HIGH RISK, needs your review before any deploy):** a boy writes only his own `students/<id>`; teachers of the class read; owner and admin read and write; nobody else reads. Write-validated fields. Rules tests on the emulator, like the usage-log PR.
- Old record stays untouched until you say it can be retired.

## 7. How it fits reports

- **Student Report / Activity History / School usage report:** read `summary.lastActive`, `totalActiveSeconds`, `gamesPlayed` (same meaning as today) plus new `summary.mastered`. "Words learned" switches from "cards saved" to "words mastered or learning".
- **Teacher view (point 11):** per boy: level, mastered, learning, needs work (list with the exact words), last active, plan done today; per class: words missed by the most boys, boys not on for 3 days. Built from `words/` and `summary`.
- **Parent dashboard and ChatGPT report feed:** fix the read path so every class works (they miss non-`et`/`wt` classes today).
- **Usage log:** `daily/` gives minutes and words per day; no extra logging.

## 8. Carry-over (point 12, second part)

A one-time, re-runnable migration script (never run on live without your OK, after school hours, staging first on fictional boys):

- Old record **mastered** (5 of 7 activities, or legacy flag) → new `learning` with `rightDays` seeded to yesterday and `recheck=0`, so it gets **one quick early check** the next day; right = mastered at once, wrong = normal rules.
- **Partway** (1 to 4 activities) → `learning` with those activities credited.
- **Learned, untouched** → `learning`, no credit. **Not learned** → `new`.
- A boy's level is placed where his most-advanced mastered root falls in the new order, but the levels *below* it are not credited, only the checked words are. His drawings, recordings and Match bests stay where they are.
- Dry-run mode prints per-boy counts for you before anything is written.

## 9. Booklet and Perakim (point 10)

**Booklet:** works only on the 180 booklet roots up to the current week (week 11 as of Dec 4). The current week comes from a teacher-set start date (the school week), not the boy. Friday readiness uses the shared word state: whatever he mastered anywhere counts. The plan builder is the same engine with the pool limited to booklet words and the order set to weakest and newest weeks first. A teacher-visible "week" setting prevents a boy working past the school's week.

**Perakim: leave out.** Details: [`research/dicta-roots-research.md`](shorashim-revamp/research/dicta-roots-research.md). I called Dicta's public nakdan endpoint on "ויאמר אלהים יהי אור":
- It returns **candidate lemmas and a morphology code, not a shoresh**, and several options per word.
- ויאמר gave אמר (right). אלהים gave noun lemmas, not a root. יהי's top option was "היי" (wrong); the correct "היה" appeared only on a Tanakh-flagged alternative. אור was ambiguous.
- Dicta's DictaBERT lemma models are general Hebrew with no published Chumash accuracy, and the lexicon licence is non-commercial (small initiatives can ask).
- Sefaria looks up dictionary entries (Klein, BDB); it is not a per-word root index of Chumash. I found no per-word root data from Mechon Mamre, Even-Shoshan or Bar-Ilan. The only complete per-word datasets are Christian-origin (OSHB), excluded by your rule.
- So **no Jewish source I found works reliably for every perek.** Perakim is not in the plan. If you later want it: a teacher-checked root list per perek (Perek 18 and 19 are already half there), after a test that runs the tool over all 187 perakim, flags blanks, noun and name entries, compares with the 375 existing roots, and a teacher audits about 100 words per sefer at 98% or better.

## 10. Audio (point 8)

Decision (owner, 2026-12-05): **Hebrew is not read aloud; only English meanings are.** Plan: reuse the browser text-to-speech the site already uses for English. No recordings, no stored audio files, no Hebrew voice test. If the browser has no voice, the speaker button is hidden rather than silent.

## 10A. Word pictures (decision H, owner 2026-12-05)

**What you asked for:** every flashcard has its own picture by default, to help show the meaning. Styles can be mixed, whatever shows each word best. Objects and symbols preferred over people or faces. A boy can still change or decorate the picture on his own card. Pictures are made once and stored, never made live. You review every picture on one page (grid, Approve, or Redo with a short note). Nothing unapproved is ever shown to boys.

**How many:** one picture per bank entry, about **730** (every entry is its own base word, decision F). Forms with prefixes and suffixes share their base word's picture. Same-spelling words with different meanings (שֵׁם / שָׁם) each get their own.

**What already exists (V):** the student page has 10 built-in illustrations (`shorashim/builtin-pictures.js`, `shorashim/assets/illustrations/`), an emoji suggestion list by English meaning (`chumash-emoji.js`), the Art Lab where a boy draws or picks his own picture (`own-picture.js`), and a teacher Block list that can hide a built-in picture. The new default pictures replace the emoji list as the default; the boy's own picture and the Block list keep working and always win over the default.

**How I would make them (two ways, mixed per word; I pilot both on the same 30 words and you pick):**
1. **Drawn as simple vector pictures (SVG) by Claude**, one per word from a short brief ("an object or symbol, no people or faces, flat colors, one idea"). Small files, sharp at any size, easy to redo with your note, no outside image service. Best for objects and symbols (בית, a mailbox, speech and thinking bubbles). Weaker for subtle scenes.
2. **An AI image generator** for words that need a richer picture (an animal, a landscape, a tool). Output is saved as a compressed image file. Needs an image service account and key; none is wired up here, and a new account or paid service is your decision, not mine.

Free icon sets are a third option for the easiest nouns, but each has its own license, so I would use one only after checking it.

**Rules in every brief:** no faces; no people unless the word cannot be shown otherwise (then a plain silhouette, no face); no text or Hebrew letters inside the picture; nothing frightening; nothing from a real person or a copyrighted character. Words that are hard to picture (abstract verbs, particles like אֵת, אַף) get a symbol, and the review page marks them "weak picture, your call".

**Rough cost (E, estimates only; today's prices not checked, I will quote real numbers after the pilot):**

| Route | Rough cost for about 730 pictures, with about 30% redone | Notes |
|---|---|---|
| SVG drawn by Claude | roughly $20 to $60 of model use | Mostly my time and your review. |
| AI image generator | roughly $50 to $150 | Depends on the service; about a thousand tries. |
| Your review | about 25 pages of 30 cards; roughly 1 to 2 hours for the first pass, then about 20 minutes for the redo round | This is your time, the real cost. |

Hosting is small (about 730 files of a few KB to a few tens of KB each) and fits inside the existing site. No cost per boy and none when a boy opens a card.

**Review page (owner and admin only, behind the existing login):** a grid of cards, each showing the Hebrew word, the English meaning and the picture. Each card has **Approve**, or **Redo** with a short note ("make it a door, not a wall"). Filters: not yet reviewed, approved, redo requested, weak picture. A redo makes a new picture from your note and it returns to the grid as not reviewed. Decisions save as you click, so you can stop and continue, and the page shows how many are done. Built and tested on staging with the fictional class only.

**Nothing unapproved is shown to boys, by design and by test:**
- Pictures wait in a pending area that boys' pages never read. Only an approved picture is copied into the served bank, by the build script, from your saved decisions.
- The student screen shows a picture only if its id is in the approved list; otherwise a plain placeholder tile (the Hebrew word, no picture). A test fails the build if any shown picture is not in the approved list.
- A redone picture is a new file; the old approved one stays until the new one is approved.

**Boy's own picture:** the default is the fallback. If he picks an emoji, draws or decorates, his choice is saved on his own word (`pic` field, section 6) and shown instead. A "back to the original picture" button restores the default. His old drawings from the current Shorashim stay where they are and carry over (section 8).

**Stage 1A (own stage, section 12):** brief and style rules, pilot of 30 words (nouns, verbs, abstract words), pilot review, then Level 1's words (needed for the first end-to-end slice), then the rest level by level, then the review page and approved-only gate. Level 1 pictures must be approved before the Stage 2 slice is shown to anyone.

## 11. Teacher controls

Per class: Booklet week; session length cap; audio default; whether the Shorashim shelf is on; reset a boy's word; a "show me the words he keeps missing" list. All visible and testable on a fictional class.

## 12. Build stages and rough size

Sizes are rough: S = a day or two of focused work, M = about a week, L = two weeks or more. Every stage ships behind a switch the owner controls per class, so nothing reaches boys until you choose.

| Stage | What | Size | Notes |
|---|---|---|---|
| 0 | Decisions; export Perek lists (done) | S | Nothing built that you can't undo. |
| 1 | **Engine and bank**: bank build script, ids, three layers, scheduler, mastery, points, with unit tests including thousands of simulated days | M | Pure code, no student impact. |
| 1A | **Word pictures** (section 10A): brief, 30-word pilot, review page, approved-only gate, Level 1 first, then the rest | M + your review time | Runs alongside Stage 1. Nothing shown to boys until you approve it. A picture service account, if used, is your decision. |
| 2 | **Student one-screen tool**: Home, Word, Question with English read-aloud, first 4 games, level and shelf, new data node + rules + emulator tests | L | HIGH RISK (rules). Staging with fictional boys, Playwright. |
| 3 | **Teacher view, report plumbing, migration script** (dry-run first), parent dashboard path fix | M | Existing boys not moved yet. |
| 4 | **Booklet button** and Friday readiness | S–M | Reuses engine. |
| 5 | More games and unlock shelf, themes, badges | M | Can be after launch. |
| 6 | Perakim | not planned | Only after the check in section 9. |

**Build first:** Stage 0 decisions, then Stage 1 (engine and bank), then you see the first output of the forms and groups, then Stage 1A for Level 1's pictures, then a thin end-to-end slice of Stage 2 on staging for Level 1 only (Home, Word, Question with English read-aloud, Match Up and Listen and Tap), so you can judge the feel before the rest is built. The engine is built first because mastery and review order are what the whole tool depends on, and it can be tested without any screen.

## 13. Risks

- **Picture quality and fit:** abstract words and particles are hard to picture, and a wrong picture teaches the wrong meaning. The review page and the weak-picture flag are the control; a pilot on 30 words comes first. Cost is a rough estimate until the pilot.
- **Form accuracy**: generated prefix and suffix forms are filtered to shapes that occur in the Chumash text, but nobody has checked the first output yet.
- **Bank accuracy**: the look-alike and same-meaning groups are auto-found and unreviewed; the existing root bank already carries a list of doubtful forms ([`shoresh-bank-to-check.md`](../shorashim/data/shoresh-bank-to-check.md)).
- **Stricter mastery** will make many boys' counts drop on day one (carry-over softens this).
- **Rules and data** are high risk; no deploy without your review and an emulator test run.
- **Overlap:** open PR #1133 (hardened rules) touches `shorashim/app.js` and the rules file; the new tool uses its own node and files, so conflicts should be small, but Stage 2 must start from a fresh `main`.

## 14. What was and was not verified

- Verified from repo: lists and counts, existing saved fields and file lines, current mastery rule, Student Rewards link, that no Hebrew audio exists, existing Chumash text and the occurrence counts.
- Verified live: one Dicta nakdan call and one Sefaria lookup (no personal data).
- **Not verified:** picture quality and cost (nothing generated yet), live Firebase contents (counts of real boys, Perek 108 and 125 lists), quality of any Hebrew voice, the scheduler against real boys, how the mockups feel to a boy. The mockups were rendered locally, not on staging.
- Nothing was deployed, and no live data, rules or functions were touched.
