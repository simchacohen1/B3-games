# Audit: what the CURRENT Shorashim tool saves for each boy

Read-only audit of worktree `D:\GitHub\B3-games\.claude\worktrees\nigri-class-visibility-audit-9250da` (branch claude/shorashim-revamp-plan-c52b7c, code as of 2026-12-04). All paths below are relative to that worktree. Nothing was run against live Firebase, so anything that depends on LIVE data (word counts of Perek 18/19 lists, how many boys have records) is marked NOT VERIFIED.

Plain-language headline: each boy has ONE saved record (a single Firebase "folder") that holds everything: the cards he made, how many times he did each activity on each word, review progress, his guided-path position, daily stats, and time spent. There is NO separate "mastered" flag saved. "Learned" and "mastered" are worked out each time from that record. Points are NOT kept in Shorashim at all; they live in Student Rewards on the server.

---------------------------------------------------------------------
## 1. Everything the student page saves

### 1A. Firebase Realtime Database (the real, shared copy)

Root used by the student page: `posukPractice/shorashimLearning` (`SHORASHIM_BASE_ROOT`, shorashim/app.js:14).
- Classes "et" and "wt" (B3's own, `LEGACY_CLASS_IDS`, app.js:20) use the base root directly.
- Every other class uses `posukPractice/shorashimLearning/classes/<classId>` (app.js:33-36). Variable is `CLOUD_ROOT`.
- The class comes from the boy's membership at `b3Games/students/<studentId>/memberships` (read only, app.js:25), matched to workspace `b3-2026` (`window.B3_WORKSPACE_ID`).
- `<studentId>` = the boy's site ID (a lowercase name "slug"; `slugifyStudent`, app.js:~262).

| Path (under CLOUD_ROOT) | Written by | What it is |
|---|---|---|
| `students/<studentId>` | the boy's page: whole record `.set()` after every change, 180 ms debounce (app.js:195-209); sign-in only `.update`s name + lastActive (app.js:~380) | THE per-boy record. Fields below. |
| `students/<studentId>/presence` | activity-stats.js:60 | `{at, act}` what he is doing right now |
| `students/<studentId>` partial updates | app.js:905 (`saveActivityCounters`) | `totalActiveSeconds`, `lastActive` |
| `leaderboards/match/<pairCount>/<studentId>` | app.js:834 (`saveMatchBest`) | `{name, time(ms), updatedAt}` best Match-game time per pair count |
| `recordings/<studentId>/<YYYY-MM-DD>` | app.js:765-790 | "he already sent today's recording" marker: `{eventId, mode, points:0, status:'recorded', createdAt}` |
| `recordingEvents/<studentId>/<eventId>` | app.js:783 | one voice recording: `{id, studentId, studentName, date, mode('pictures'|'no-hints'), noHints, points:0, durationMs, audioURL, storagePath, status:'pending', createdAt}`. Server later adds `pointRequestId/pointRequestStatus/pointRequestCreatedAt` (student-rewards-auto-award.js:~2092). |
| `catalog`, `settings` | read by boys; written by teachers (and first-login seeding, app.js:~374) | the class's word lists and settings (see 1D) |
| `posukPractice/shorashimLearning/adminBlockedArt` | read only | owner's site-wide blocked pictures |

Class-level (not per boy): `settings` keys the student page reads: `minReviewMs`, `studentSiteOpen`, `unitLabels`, `namedLists`, `showBooklet`, `listAssignments` (per-boy list access, library-core.js), `practiceModes` ({findShoresh, spotWords} both OFF until the teacher turns them on, shoresh-activities.js:16), `pathBatchSize` (3-10, default 5), `blockedArt`, `pictureGroups`, `removedStudentPictures`, `catalogSeedVersion`, `chumashVocabSeedVersion`.

Firebase Storage (files):
- Card drawings: `<CLOUD_ROOT>/students/<studentId>/drawings/<safeKey>.png` (app.js:~606-619).
- Voice recordings: `shorashim-recordings/<studentId>/<date>/<eventId>.webm` (app.js:~780).
- A boy's "own picture" (camera/upload) is stored INSIDE his record as `myPictures[itemKey]={src, at}` and `src` can be a big inline image (own-picture.js:79-80).

Not written by Shorashim itself but part of the same session: Match "Play with Friends" races use shared rooms from `B3Race.classRoomsPath(db, id, "shorashim")` (friends-race.js:~33; b3-race.js:438), which resolves to `multiplayerCenter/workspaces/<ws>/classes/<classId>/games/shorashim/rooms`. Temporary room data only, no per-boy progress. (Path resolved from b3-race.js code; the exact branch used when `multiplayer/identity.js` is loaded was not traced: NOT VERIFIED.)

SECURITY NOTE (relevant to a carry-over migration): live rules `firebase-rules.json:320-323` give `posukPractice/shorashimLearning` `.read: true, .write: true` (completely open). `firebase-rules.hardened.json:466+` has a stricter draft (students write only their own record) but it is not the live file. So a migration script can read/write these records freely, and so can anyone with the URL.

### 1B. The per-boy record: `students/<studentId>` (exact shape)

Created by `blankStudent()` (app.js:176) and repaired by `normalizeStudent()` (app.js:177-186).

| Field | Shape | Meaning |
|---|---|---|
| `name` | string | display name |
| `lastActive` | ms timestamp | last time he did something (written at sign-in, on learn, on games, ticker) |
| `totalActiveSeconds` | number | seconds actively on Learn/Review/Games screens (counted only when tab visible and an interaction within 30 s, app.js:908); synced every 60 s / on tab hide (app.js:902-905). Practice-screen time is NOT in this number, only in stats.daily. |
| `cards` | `{ "<track>:<wordId>": card }` | one entry per word he has LEARNED (see card shape below). Keys look like `shorashim:1-raah`, `shorashim:19-3-matzah`, `shorashim:p18-25-chalal`, `shorashim:chumash-vocab-l2-014`, `shorashim:booklet-3rd-w05-3`, `prefix:p-vav`, `suffix:s-yav`. Old keys with no `track:` are migrated on load. |
| `practice` | `{ "<itemKey>": { <stageId>: count, last: ms, legacy?: 1 } }` | the heart of mastery: how many times each word was done right in each activity. Kept apart from `cards` so redesigning a card never wipes it (mastery-core.js:2-5). |
| `reviewCycles` | `{ shorashim|prefix|suffix: { cycle:n, done:{itemKey:ms}, completedCycle? } }` | position in the "review every learned word once" cycle (review-cycle-core.js) |
| `dailyReview` | `{ date:'YYYY-MM-DD', seen:{itemKey:ms}, completedAt }` | which cards he flipped through TODAY (resets daily; app.js:681) |
| `path` | `{ batch, doneBatches, keys:[wordId], weak:{wordId:n}, sessions, pending, lastStage, summary }` | guided-path ("My Path") position (path-core.js:7-13, 38-43). `summary` = `{batch,size,wordsDone,learned,percent,batchesDone,step,weak,at}` for the teacher page (path-core.js:150). |
| `stats` | `{ daily:{day:{a,r,s,st:{stage:n},w:[itemKey]}}, tries:{itemKey:n}, miss:{itemKey:n}, masteredV2:{itemKey:ms} }` | analytics for the teacher (class-metrics-core.js:7-24, 141-165). `daily` kept 60 days; per-day word list `w` only 8 days. Only exists from ~Dec 2026 onward. |
| `presence` | `{ at, act }` | `act` one of home/learn/review/practice/games or an activity id |
| `gamesPlayed` | number | count of finished game rounds (app.js:828) |
| `gameBests` | `{ match: { "<pairCount>": ms } }` | his own best Match times |
| `myPictures` | `{ itemKey: {src, at} }` | own pictures he added (own-picture.js) |
| `sessions`, `activeSession` | `[]`, `null` | LEGACY and unused: nothing in the live code pushes to `sessions` (only the demo-data function does, app.js:894). Ignore in migration. |

Card (`cards[itemKey]`) — written by `saveCurrentCard()` (app.js:644-660):
`{ itemKey, itemType('shorashim'|'prefix'|'suffix'), itemId, createdAt, learnedAt, sessionId(null), design, reviewCount?, lastReviewedAt?, reviewOrder? }`
- `learnedAt` = the moment he saved his designed flashcard. THIS is what "Learned" means.
- `design` = how he decorated it: `{hebrewSize, hebrewFont, hebrewColor, englishSize, englishFont, englishColor, backgroundColor, hebrewPos{left,top}, englishPos{left,top}, arts:[{kind('emoji'|'illustration'), value, label, left, top, size}], drawing(url)}` (`defaultDesign`, app.js:~146).
- `reviewCount`/`lastReviewedAt`: set by review cycles (review-cycle-core.js:42-48). `reviewOrder`: manual order he dragged cards into (app.js:~700).

Stage ids recorded per word in `practice[key]` (mastery-core.js:13-25): `learned, trace, mc, match, shoresh, spot, g_match, g_shoot, g_whack, g_race, review`. `last` is the time of the latest one. `legacy:1` is the "grandfathered" flag (see section 2).

### 1C. Browser storage (this device only; NOT in Firebase)

| Key | Where | What |
|---|---|---|
| localStorage `shorashimLearningLabV2` | app.js:124,187-193 | full cached copy of `db` = `{students:{name:record}, currentStudent, catalog, settings}`; rewritten on every save; used offline/as fallback. Never written in teacher preview/guest. |
| localStorage `shorashimFlashcardsV1` | app.js:125,189 | OLD cache name, only read for one-time migration |
| localStorage `shorashim:lastList:<studentName>` | app.js:~488-510, guided-path.js:23,97 | last list ("perek:18", "list:...", "booklet") he learned from; display preference only |
| localStorage `shorashimReviewCount` | review-cycles.js:13-14,196 | how many words per review ("10/20/50/100/all") |
| sessionStorage `b3Games_studentId`, `b3Games_studentName`, `b3Games_studentClass` (older `posukPractice_studentId/_studentName`) | app.js:28,347-355,363 | READ ONLY here; set by the site login to know who he is |
| sessionStorage `shorashimHw_<assignmentId>_<itemId>` | app.js:~1100 | homework-mode counter `{answers, seconds}` (only with ?hw= links) |
| sessionStorage `shorashim-editor-tool` | index.html:1732-1755 | which editor tab (Text/Pictures/Draw) was last open |

### 1D. Other things on the server that touch a boy's Shorashim life
- Student Rewards server: `studentRewards/shorashimWordsDaily/<studentId>/<NYday>` = `{words, lastAt, firstAt, awardedPoints, batches[]}` (backend/functions/shorashim-words-core.cjs:42). See section 3.
- Class word lists: `<CLOUD_ROOT>/catalog/{shorashim,prefix,suffix}`; teacher libraries `shorashimLibraries/<teacherUid>`; shared lists `shorashimSharedLists/<teacherUid>` (firebase-rules.json:226-238).

---------------------------------------------------------------------
## 2. How "mastered" is defined now, and the states of a word

Source of truth: shorashim/mastery-core.js (rules), path-core.js (guided path), shorashim-words.js (one shared answer), class-metrics-core.js (teacher tables).

Unit of counting = a WORD GROUP, not a card: the same Hebrew word with the same meaning in two lists counts once (`groupWords`/`learnedGroups`, mastery-core.js:62-130). Words that are hidden, not teacher-approved (commonness 1-5 needs approval) or no longer in the list do not count (shorashim-words.js:11, app.js `isStudentAvailable`).

The seven "mastery activities" (mastery-core.js:29, path-core.js:36-44): Matching (`match`), Multiple Choice (`mc`), Tracing (`trace`), game Match (`g_match`), Target Shoot (`g_shoot`), Whack-a-Word (`g_whack`), Word Race (`g_race`). Find the Shoresh (`shoresh`) and Spot the Words (`spot`) are recorded but DO NOT count toward mastery. Flashcard Review (`review`) is counted separately and also does NOT count toward mastery.

Credit rules: Multiple Choice only on a FIRST-try right answer (practice-activities.js:74). Matching only when no mistakes ("clean", :119). Tracing only when the whole word is traced (:236); in the guided path a word is traced once ever. Games: right answer / matched pair (app.js:836,842,849,858).

States derived from the saved record (rec = the boy's record):
| State | How it is worked out | Where |
|---|---|---|
| Not learned | no `cards[key].learnedAt` | `isLearnedGroup` mastery-core.js:~170 |
| Learned, not practised ("Not Reviewed Yet" / "fresh") | learned, zero of the 7 activities, no `reviewCount`, not legacy | `groupProgress.started=false`, class-metrics-core.js `categorize` |
| Partway ("Almost Mastered") | learned AND started AND not mastered, i.e. 1-4 different activities done (or an extra activity / review done) | `categorize().almost` |
| MASTERED | learned AND (at least 5 DIFFERENT activities of the 7 have count > 0, OR legacy-mastered). Doing the same activity 100 times counts once. | `isMasteredGroup` mastery-core.js:~175 |

Fine print for mapping old data to new states:
- Needed count = `min(5, 7 - unavailable)`. In the guided path a word with no traceable letters needs 5 of the other 6; if games are off, 5 of 3 available is capped to what exists (path-core.js:46-60). The teacher tables call `isMasteredGroup` without the "unavailable" list so they require a flat 5 of 7 (mastery-core.js `isMasteredGroup(rec, group, unavailable)`).
- LEGACY rule (before 2026-12-01 06:42 US Eastern, `LEGACY_CUTOFF = 1796125373235`): old rule was learned + trace + mc + match (all three > 0). Any word that met the old rule and was last practised before the cutoff, or has `practice[key].legacy === 1`, STAYS mastered forever (mastery-core.js:44-50, 148-165). The student page stamps `legacy:1` on those words on first load (`grandfather`, guided-path.js snapshot()).
- "When did it become mastered": `stats.masteredV2[firstKey] = ms`. Old `masteredAt` dates (older rule) are deliberately ignored (class-metrics-core.js:~118).
- Suggested mapping for the revamp (reading only these fields): mastered = `isMasteredGroup` true (includes legacy); partway = learned and (any of the 7 activity counts > 0 or review count > 0) and not mastered; learned-but-untouched = learned with nothing else. Needs the helper functions in mastery-core.js (it runs in Node as well as the browser: `require('./shorashim/mastery-core.js')`).

"Steps / path" (path-core.js): a boy works through his words in "batches" of about 5 (3-10, teacher setting). For each batch:
1. learn each word (make the flashcard),
2. practise in the 7 activities, one at a time, picked at random, never the same twice in a row; a missed word comes back (`path.weak[wordId]=2` rounds, decreases by 1 per right answer),
3. next batch unlocks only when EVERY word of the batch is mastered (5 different activities).
Earlier words (max 2) are mixed in for review (never in Tracing). Saved in `rec.path`.

Review cycles (review-cycle-core.js, review-cycles.js): "review everything you learned once" per track (shorashim/prefix/suffix). `reviewCycles[track] = {cycle, done:{key:ms}}`; each card gets `reviewCount`, `lastReviewedAt`. When the last word is done, `cycle` goes up and `done` empties. The boy picks how many (10/20/50/100/all) per sitting. Separate from mastery.

"Categories" in review: review-categories.js adds three tabs: Shorashim / Prefixes / Suffixes (tracks) and a list filter (by perek/list/booklet). Daily review badge "N / M reviewed today" uses `dailyReview.seen`.

---------------------------------------------------------------------
## 3. Points and rewards

What exists:
1. **Review/game word points** (the only live points in Shorashim): 1 point per 100 words reviewed, counted across Review and all games together, max 10 points/day (shorashim/review-points.js:2-6,12 `WORDS_PER_POINT=100, MAX_POINTS=10`). A word counts only if he spent at least the class `minReviewMs` (default 500 ms) on it. Find the Shoresh counts 1 word per right answer; Spot the Words counts 1 per correctly judged tile (shoresh-activities.js `givePoints`). Mastery path sessions also show "points x of y" on screen but that is display only.
2. **Voice recordings** ("Record Chazara", "No Hints"): the page stores `points:0` (app.js:~795). The teacher approves in the teacher page, and the server `POINTS` table pays: `shorashim-recording: 2`, `shorashim-no-hints: 3` (backend/functions/student-rewards-auto-award.js:21-29). Request id `shorashim_<studentId>_<eventId>`.
3. Match leaderboard (class best times) — bragging only, no points.

Where saved: NOT in the boy's Shorashim record. Daily word counter at `studentRewards/shorashimWordsDaily/<studentId>/<day>`; each point is a `pointRequests` entry plus `rewardBalance` in Student Rewards (shorashim-words-core.cjs header comments; request ids `shorashimwords_<studentId>_<day>_P<n>`).

Code that connects Shorashim to Student Rewards / prize store (complete list found):
- Page: shorashim/review-points.js (calls `https://us-central1-<project>.cloudfunctions.net/studentRewardsAutoAward` with actions `shorashim-words-report` / `shorashim-words-status`, using the boy's Firebase auth token, flushes every 5 words / 10 s and on tab hide). Hooks into review (`qualifyCurrentCard`), the four games and the shoresh activities. `STUDENT_REWARDS_AUTO_AWARD_URL` constant is defined in app.js:38 (empty on staging) but review-points.js builds its own URL.
- Server: backend/functions/shorashim-words-core.cjs (rules, anti-cheat: max ~2 words/s of real elapsed time, 100 words/batch, day cap 1000 words, idempotent request ids); backend/functions/student-rewards-auto-award.js lines 10, 21-29, 121, 162, 1045, 1301-1320 (`shorashimWordPoints`), 1377-1388 (`verifyShorashim`), 1874, 1969-1990, 2044-2095; off-switch `studentRewards/settings/shorashimWordPointsEnabled=false`.
- Teacher page: shorashim/teacher.js:1403-1520 (list pending recordings, approve/reject, calls the same endpoint); student-rewards/teacher.js:918 (mirrors the decision back to `recordingEvents/.../pointRequestStatus`).
- Teacher dashboard badges: index.html:1068-1069, 1208-1209, 1274-1275 (counts pending recordings / pending word approvals).
- Backend mirrors also exist in backend/functions-staging/ and preview-pointer-repair/ (copies).
Reward-side tests/docs not reviewed. There is no Shorashim "stars/coins/level" system and no leaderboard that pays.

---------------------------------------------------------------------
## 4. "Find the Shoresh" (shoresh-bank.js / shoresh-activities.js)

- Data: `shoresh-bank.js` is a bank of 375 roots (372 usable as quiz roots) with 1,229 real Chumash word forms (counted by loading the file in Node). Pure logic, no saving.
- Two modes, both OFF until the teacher enables them per class (`settings.practiceModes.findShoresh` / `.spotWords`; shoresh-activities.js:16, teacher-path.js:~40):
  - Find the Shoresh: one real word form, choose its shoresh from 4 (default 10 questions; 5 per guided session).
  - Spot the Words: one shoresh, 4 words, tap all that have it (partial points).
- Only asks about shorashim he has LEARNED (maps learned words to roots, `learnedRoots`, shoresh-activities.js:20-30).
- What a RIGHT answer saves: `recordPractice(key, 'shoresh')` (or `'spot'`) for EVERY learned word key of that root (shoresh-activities.js:49-52) = increments `practice[key].shoresh` / `.spot` and `.last`; plus a `stats.daily[day].st` count; plus daily word points (1 per right answer / per right tile).
- What a WRONG answer saves: no practice credit; `shorashim-answer` event with ok=false adds to `stats.tries/miss` and marks the word "weak" in `path.weak`.
- Does NOT save: the root he picked, the score of the round, any per-question history. Does NOT count toward the 5-of-7 mastery rule.
- Not the same as the "root bank to check" file: `shorashim/data/shoresh-bank-to-check.md` does NOT exist in this worktree (only `data/chumash-vocab-3-levels.csv`).

---------------------------------------------------------------------
## 5. How teacher-side and report pages read the data

Teacher page shorashim/teacher.html + teacher.js (1606 lines):
- Owners/principals: live listeners on `${SPACE}/students` (child_added/changed/removed), `${SPACE}/catalog`, `${SPACE}/settings`, `${SPACE}/leaderboards/match` (teacher.js:934-957). `SPACE` = base root or `classes/<classId>`.
- Teachers with limited rules (legacy classes et/wt): load class roster then each boy's record `${ROOT}/students/<id>` plus `leaderboards/match/8/<id>` (teacher.js:740-750). Class roster comes from `B3TeacherClassRosters.load()`.
- `learned(s)` counts cards with `learnedAt` (teacher.js `renderDashboard`, `openStudent`); `cycleStats` uses `B3ReviewCycles.peek`; `reviewDone` uses `dailyReview`.
- teacher-mastery.js (Mastery tab): reads `${SPACE}/students/<id>` (or `state.students`), builds one row per word group via `ShorashimMastery.groupWords`, one column per stage from `practice` counts (`M.wordCounts`); filters by boy/class/list/stage.
- teacher-class.js (Class tab): per boy `ShorashimClass.boyMetrics` and `periodMetrics` (class-metrics-core.js) = learned/mastered/almost/fresh counts, trouble words (`stats.miss` >= 2), time this week (`stats.daily.s`), accuracy last 14 days (`stats.daily.a/r`), mastered-this-period (`stats.masteredV2`), "who is here now" (`presence.at` within 3 min), path summary (`path.summary`), activity chips (`stats.daily[day].st`). Test accounts hidden: names "moshe", "simcha cohen", "simcha cohen demo", "shazak" (class-metrics-core.js:~36).
- teacher-path.js: writes class settings `practiceModes/*` and `pathBatchSize`, shows path progress per boy (reads `path.summary`).
- Pending recordings: `${SPACE}/recordingEvents` (teacher.js:1419-1422).

Other pages that read Shorashim data (all READ only):
| Page | Reads | What it takes |
|---|---|---|
| Student Report `student-report/index.html:191-198,277,305` (`sumShorashim`) | `posukPractice/shorashimLearning/students/<id>` (legacy et/wt) or `.../classes/<classId>/students/<id>` | cards with `learnedAt` (total and "recent" since period start), `gamesPlayed`, `totalActiveSeconds`, `lastActive`; CSV rows "Card learned" per card (line ~516-518) |
| Activity History `activity-history/index.html:186-196` + `core.js:119-157` (`shorashimRows`) | same student node + class `catalog` + built-in booklet and Chumash Vocab lists | one row per learned card: `cards[k].learnedAt`, `itemType`, `itemId`; label built by `shorashimItemLabel` (e.g. "Chumash Vocab L2", "Booklet week 3") |
| School Usage Report `school-usage-report/index.html:155-171`, `core.js:19,203,216` | same | number of cards learned ("Shorashim cards learned") from `shorashimRows` |
| Parent dashboard `backend/functions/parent-dashboard-api.js:149-160,275` (`summarizeShorashim`) | ONLY the base path `posukPractice/shorashimLearning/students` (so class-scoped classes are NOT included, as written) | `learnedCards = Object.keys(row.cards).length` (note: counts ALL card entries, not just ones with `learnedAt`), `gamesPlayed`, `totalActiveSeconds` |
| ChatGPT student report feed `backend/functions/student-report-chatgpt-read.js:47-68,100-106` | `<prefix>shorashimLearning/students/<id>` (prefix `posukPractice/`, base path only) | `cardsLearned`, `newCardsInPeriod` (via `learnedAt`), `studyMinutes` (`totalActiveSeconds`), `lastActive` |
| Owner admin `owner-admin.html:581`, home page `index.html:1208-1209` | recordings/catalog counts for badges | pending items only |
| private media `backend/functions/private-media-url.js:15-17` | storage path ownership of `.../students/<id>/...` | drawings privacy |
IMPORTANT for the revamp: every one of these reports depends on `cards[...].learnedAt`, `gamesPlayed`, `totalActiveSeconds`, `lastActive`. None of them reads `practice`, `path` or `stats`. If those four fields stay (or reports are updated), reports keep working.

Match leaderboard and "friends race":
- Match leaderboard: per class per pair-count at `leaderboards/match/<pairCount>/<studentId> = {name, time, updatedAt}` (app.js:834); the student page shows the top 8 for the pair count being played (app.js:289-300, 835); teacher page shows it (teacher.js:947-957, `renderLeaderboard`). Default game uses 8 pairs (`MATCH_PAIR_COUNT=8`, app.js:830). Updated only when the boy beats his own best. Also `gameBests.match` in his record.
- Friends race (`shorashim/friends-race.js`, "Play with Friends"): live class race built on shared `b3-race.js`; everyone gets the same 10 random words from the CLASS list (not only learned ones), "What does this shoresh mean?" multiple choice (4 English choices). Rooms are per class (see 1A). Saves nothing to the boy's record and gives no mastery credit. It is opened from the Games screen. (Open/Join UI not traced in detail.)

---------------------------------------------------------------------
## 6. Current student-facing screens and navigation (shorashim/index.html)

The page is one app with screens (`<section class="screen">`). Boy lands on **studentHome** (index.html:1240).

1. **Home (`studentHome`)**: two big cards "New Shorashim" (`data-learn-direct`) and "Review" (`data-review-mode`, shows "N left in this cycle"). `guided-path.js` injects ABOVE them the **"My Path"** card: shows "Batch N - x of y words mastered", a progress bar, activity chips, the "Next:" line and a big "Continue my path" button; under it "My Words" and "Practice on my own" buttons. When every word is mastered the button says "Pick a list to learn more".
   - "Continue my path", "New Shorashim" and "Review" are the exact button labels.
2. **Choose a List (`shorashimPerekScreen`)**: one tile per unit (Perek/list) from the class catalog, plus the "3rd Grade Shoroshim Booklet" tile ("30 weeks, 6 words each, 180 words"). Under it "More ways to learn": "My Cards" and "Learn Prefixes & Suffixes". (If he has a remembered last list, "New Shorashim" jumps straight to the learn screen: `openLearnDirect`, app.js:489.)
3. **Learn (`learnScreen`)**: the card editor: Hebrew text size/font/colour, English side, pictures (emoji/illustrations from teacher, or own camera picture), drawing canvas; tabs Text & Card / Pictures / Draw; Flip button; speaker button (English). "Save card" = word is Learned. Banner "My Path - Batch N" during guided path. "Switch list" dropdown with "X of Y learned".
4. **Prefixes & Suffixes (`affixHomeScreen`)**: Prefixes / Suffixes tiles, each opens Learn for that track.
5. **My Cards (`galleryScreen`)**: gallery of cards he made; click to redesign.
6. **Review (`reviewScreen`)**: pick Shorashim / Prefixes / Suffixes tab, list filter, sort (newest/alpha/manual/oldest), checkbox list of cards, shuffle option, count (10/20/50/100/all, review-cycles.js), toggles "Hide pictures" and "Record myself", flashcard viewer (flip, prev/next), recording ("Start Recording / Finish & Submit", min 5 s, once per day). Side panel "More ways to review": Tracing, Multiple Choice, Matching, Find the Shoresh, Spot the Words, and Games Match / Target Shoot / Whack-a-Word / Word Race.
7. **Practice (`practiceScreen`)**: Tracing, Multiple Choice, Matching, Find the Shoresh, Spot the Words (also used by guided path).
8. **Games (`gamesScreen`)**: Match, Target Shoot, Whack-a-Word, Word Race (+ Play with Friends). The "games locked until flashcards done" panel exists in HTML but `gamesUnlocked()` always returns true (app.js:~683), so games are never locked.
9. **My Words (overlay, my-words.js)**: opened from "My Words" button or the Learned/Mastered badge: three groups Mastered / Almost Mastered (progress bar) / Not Reviewed Yet; read-only.
Navigation: `[data-go]` buttons and `.backBtn` ("Home" and "Back"). Teacher "follow" mode can force one section (`FOLLOW_SHORASHIM_SECTIONS`, app.js:437-460). Closed-site screen, login gate (sends the boy back to the Fun Torah Tools home page to sign in), Teacher Preview and Guest sample mode (nothing saved) also exist.

---------------------------------------------------------------------
## 7. Audio

Current tool:
- Only browser speech: `speakEnglish(text)` (app.js:519) uses `window.speechSynthesis`, `SpeechSynthesisUtterance`, `lang='en-US'`, rate 0.85, speaks the ENGLISH meaning only (slashes turned into commas). Speaker buttons (`.speak-btn`, `data-speak`): Learn screen (`#learnSpeakBtn`), Review (`#reviewSpeakBtn`, shown only after flip), and My Words. No Hebrew is ever spoken. Covered by tests/shorashim-speaker-button.test.cjs.
- No recorded audio is used by the student page. `shorashim/audio/RECORD-THESE-3-AUDIO-FILES.txt` lists 3 MP3 files that were never added (review-record-chazara.mp3, review-no-hints.mp3, review-practice.mp3) for a "Hear What To Do" button; grep finds no code in shorashim/ that references that button or these files, so this note is STALE.
- Boy's own voice recordings (webm) are saved for the teacher (section 1).

Reusable pieces already in the repo:
- `audio-mode.js` (root): `FTTAudio.speak(text,{force:true})`, free browser speech with male English voice preference (Microsoft Guy/David/Mark..., Daniel, Alex); explicitly speaks only when a Listen button asks, never makes paid requests (tests/no-site-audio-button.test.cjs). Not loaded by shorashim/index.html today. English-only voice list; no Hebrew voice selection anywhere.
- Paid Cloud TTS: Firebase function `synthesizeSpeech` (backend/functions/index.js:1301-1350) using `@google-cloud/text-to-speech`, voice `en-US-Chirp3-HD-Puck` (English male), MP3 base64 out, wrapped by `paidHandler` and routed through `paid-api.js`; used by record_pesukim/student.html (~1717, 2423) and weekly-quiz. It is English-only as written (languageCode en-US); a Hebrew voice would need a new `languageCode: "he-IL"` voice option/function variant (NOT done anywhere: NOT VERIFIED that Google Hebrew voices fit; not tested).
- Other speechSynthesis users for reference: record-mishnayos/student.html:2451-2477 (picks male voice), yiddish/app.js:185-187, game-show/quiz-party-audio.js, halacha/*.
- Backend note: feedback text is written in Ashkenazi pronunciation spelling for the English TTS (index.js lines ~1185, 1676).

---------------------------------------------------------------------
## 8. Where the word lists live

Progress keys are always `shorashim:<wordId>` (or `prefix:`/`suffix:`), so a word keeps its progress as long as its `id` is kept.

| List | Where | Count | IDs |
|---|---|---|---|
| Chumash Vocab Level 1 / 2 / 3 | `shorashim/chumash-vocab.js` -> `window.FTT_CHUMASH_VOCAB` (frozen array). Source CSV: `shorashim/data/chumash-vocab-3-levels.csv` (columns level,hebrew,english; 689 words + header) | L1 231, L2 315, L3 143 = 689 (counted in Node) | `chumash-vocab-l<level>-<NNN>` (e.g. chumash-vocab-l1-001). Fields: id, front (niqqud Hebrew), english, listName ("Chumash Vocab Level N"), art[], hidden, source, staticList. Unit key is `list:Chumash Vocab Level N`. No Firebase write needed (loaded from the script); a teacher can also copy them into the class catalog under the same ids (teacher.js `ensureChumashVocabLists`, seed version `chumashVocabSeedVersion`). |
| 3rd Grade Booklet (OS-BOK-21081, pages 2-31) | `shorashim/booklet-3rd-grade.js` -> `window.FTT_BOOKLET_SHORASHIM` | 180 (30 weeks x 6) | `booklet-3rd-w<WW>-<N>` (e.g. booklet-3rd-w01-1). Fields: id, front ("א.כ.ל" dotted roots), english, bookletWeek, bookletNumber, art[], hidden, source. Unit key `booklet`. |
| Perek 18 (Vayera, Yud-Ches) | NOT a single list in the repo. In-repo seeds: `DEFAULT_CATALOG.shorashim` (shorashim/app.js:2) = 57 words, ids like `1-raah`, `4-mayim` (the "pasuk-word" ids; all given `perek:18`, app.js:~165), plus `PEREK18_FINAL_SHORASHIM` (shorashim/teacher.js:30-43) = 13 words, ids `p18-25-chalal` ... `p18-32-paam`. Repo total = 70. The live list (the thing the boys actually have) lives in Firebase. | repo 70; your figure 108 NOT VERIFIED here | words may have `perek:18` or none (untagged words in the base catalog are treated as Perek 18 by `normalizeCatalogUnits`, app.js:~156) |
| Perek 19 (Yud-Tes) | In-repo seed `PEREK19_SHORASHIM` (shorashim/teacher.js, the migration `ensurePerekUnitsAnd19` at ~line 81) and an identical unused constant `PEREK_19_SHORASHIM` (shorashim/app.js:126; defined but not referenced anywhere else). 84 words, ids `19-<pasuk>-<slug>` (e.g. `19-1-shnayim`, `19-3-matzah`), each `perek:19`, listName "Main List". | repo 84; your figure 125 NOT VERIFIED here | `19-...` |
| Prefixes / Suffixes | `DEFAULT_CATALOG.prefix` (6: p-vav, p-bet, p-heh, p-kaf, p-lamed, p-mem) and `.suffix` (8: s-yav, s-tam, s-directional-heh, s-cha, s-ti, s-chem, s-ta, s-hem) in app.js:3-4 | 6 + 8 | `p-*`, `s-*` |

Where the live Perek 18/19 lists (108 and 125 per the owner) must be loaded from (Firebase, not in this repo):
- Classes "et" and "wt": `posukPractice/shorashimLearning/catalog/shorashim` (array of word objects; filter `perek === 18` / `19`; also untagged words = 18). The teacher page also keeps per-class copies at `posukPractice/shorashimLearning/classes/<classId>/catalog/shorashim`.
- Any other class: `posukPractice/shorashimLearning/classes/<classId>/catalog/shorashim`.
- Teacher's own libraries: `shorashimLibraries/<teacherUid>/catalog/shorashim`; shared copies `shorashimSharedLists/<teacherUid>/<storageKey>` (firebase-rules.json:226-238). Reading these needs a signed-in teacher/owner token; the base `posukPractice/shorashimLearning` path is publicly readable by the live rules.
- Word object fields: `{id, perek, pasuk, listName, front (root, with niqqud), hebrew (form in the pasuk), english, art[], hidden, commonness?, teacherApproved?, examples? (prefix/suffix only)}`.
- I found no export/CSV/JSON of the 108/125 lists and no doc stating those counts. `docs/shorashim-revamp-plan.md` is a 3-line skeleton; `docs/shorashim-revamp/mockups/` holds mockups only. Do the real export from Firebase (read-only) before building.

---------------------------------------------------------------------
## Things worth flagging for the revamp (observations, not changes)

1. Whole-record writes: the page does `.set()` of the entire record on every save (app.js:195-209) and the live rules are open, so a migration must write to a NEW node or keep the old record untouched; an old page still open on a boy's browser would overwrite it.
2. Mastery is derived, so carrying over means keeping `cards` (what he learned) and `practice` (how many activities each word was done in). `stats` is nice-to-have. `reviewCycles`, `dailyReview`, `path`, `presence` can be rebuilt/discarded.
3. A "learned" word means a DESIGNED CARD exists. The card `design` (pictures, drawings, own pictures) is the boy's creative work; the Storage files under `students/<id>/drawings/` and the inline `myPictures` must be copied or left in place if cards are kept.
4. Parent-dashboard and ChatGPT report feeds read only the base path (`posukPractice/shorashimLearning/students`), so class-scoped boys do not appear there today. Student Report, Activity History and School Usage Report do read class paths.
5. Legacy fields `sessions` and `activeSession` are never filled; ignore.
6. Teacher-approval gate: words with commonness 1-5 do not count/show until approved (`isTeacherApproved`); keep that in mind when counting "learned" for old boys.
7. The three MP3 files noted in `shorashim/audio/` do not exist and no code uses them.
