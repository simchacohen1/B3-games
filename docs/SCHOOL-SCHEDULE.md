# School schedule: classes follow the Master Schedule

**For Simcha and his AI to review.** Draft PR: https://github.com/simchacohen1/B3-games/pull/1409 (branch `claude/school-schedule-recess`).
Asked for by Shmully on 15 Dec 2026. Not merged, not deployed, nothing written to the live database.

## 1. Why

Boys are being locked out (and let in) at the wrong times. The site has **four separate open/closed systems** that disagree:

| # | System | Where it's saved | Default |
|---|---|---|---|
| 1 | ET/WT lock times (Class Access) | `b3Games/siteSettings/classAccess/<et\|wt>` | open, locked in class periods |
| 2 | "What can the boys use?" per item | `multiplayerCenter/…/classes/<c>/itemAccess` + `gamesLocked` | **closed** every day until a teacher opens |
| 3 | Class meeting times | `multiplayerCenter/…/classes/<c>/schedule` (`enabled`, `days`) | closed outside meetings (no class has times saved) |
| 4 | Other classes' access | `b3Games/workspaces/b3-2026/classes/<c>/access` | per class |

There are also stars, Allow now, student overrides, tool grants, the emergency lock, the old `student-lock.js`, live-lesson and homework exceptions. That adds up to about 10 teacher controls. The default ET/WT lock times exist in **four copies** that disagree by about 2 minutes (`site-settings.js`, `game-gate.js` DEFAULT_LOCKS, `backend/functions/multiplayer-lock-policy.cjs`, and an old previous-defaults copy). Breaks open nothing by themselves, so teachers spend their day opening and closing.

## 2. The rules (decided by Shmully, 15 Dec 2026)

1. **Every class follows its own Master Schedule 5787 class** (boys only for now; all classes at once, not a pilot).
2. **Games are open at recess only.** Recess means a block the schedule labels **Break** that is at least 10 minutes long, plus **Lunch**. Games open right away; there is no 2-minute delay.
3. **Games are closed in class time.** Class time includes the 5-minute transition after davening and any **unlabeled gap** between classes. The boy sees "Class time: Chumash. Games open at recess, at 10:15 AM" (in his own time zone).
4. **The rest of the site:** one switch per class, "Whole site follows the schedule". Off (the default): learning tools stay open in class, and only games follow the schedule. On: every tool closes in class time too.
5. **A teacher can open or close more** (Open games until recess / Close until recess). **Whatever the teacher did ends when the next recess starts**; then the schedule takes over again.
6. **Before and after the school day** (evenings, after school) the site is **open** unless the teacher closes it. A close then lasts until the next recess (usually the next morning).
7. **A day with no classes for that class** (Sunday for B1–B6, Shabbos) is open all day, whatever a teacher set. **B7 and B8 have Sunday classes**, so their Sunday follows their schedule.
8. **All times are Eastern (America/New_York)**, the time the schedule is written in. Decisions never use the boy's computer clock (they use `B3SchoolClock` from #1391 when it is there). Times shown to boys and teachers are shown in their own local time.

Still first, before the schedule: the owner's emergency lock (`siteEnabled === false`), a tool switched off for the class or boy (grants / ET-WT game switches), and daily game minutes. Still able to open during class: a live Class Pointer lesson (Class Pointer only), homework links, and following the teacher's activity.

**Replaced for a class on the schedule:** Class Access mode and lock times, `itemAccess` open/closed/defaultOn/Allow now, `gamesLocked`, stars, `classLockedGameOverride`, and meeting times. A class with no schedule chosen keeps **exactly** the old rules: nothing changes for it.

## 3. Recess times in the data (Mon–Thu shown as Monday, plus Friday)

L = lunch. Times are New York time.

| Class | Key | Monday recess | Friday recess | Sunday |
|---|---|---|---|---|
| B1 ET | `b1-et` | 10:15-10:30 | 10:15-10:30 | open all day |
| B1 WT | `b1-wt` | 13:45-14:00 | 12:30-12:45 | open all day |
| B2 ET | `b2-et` | 10:15-10:25, 11:10-11:20, 12:00-12:45 L, 13:30-13:40 | 10:15-10:25, 11:10-11:20 | open all day |
| B2 WT | `b2-wt` | 14:35-14:45, 15:30-16:15 L, 17:00-17:10 | 12:30-12:40, 13:20-13:30 | open all day |
| B3 ET | `b3-et` | 10:15-10:25, 11:05-11:15, 12:00-12:45 L, 13:30-13:40, 14:25-14:35 | 10:15-10:25, 11:05-11:15 | open all day |
| B3 WT | `b3-wt` | 13:50-14:00, 14:45-14:55, 15:35-16:15 L, 17:00-17:10, 17:55-18:05 | 12:30-12:40, 13:25-13:35 | open all day |
| B4 ET 1 | `b4-et-1` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | open all day |
| B4 ET 2 | `b4-et-2` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | open all day |
| B4 WT | `b4-wt` | 14:00-14:15, 15:35-16:15 L, 17:15-17:30 | 12:55-13:10 | open all day |
| B5 ET | `b5-et` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | open all day |
| B5 WT | `b5-wt` | 14:00-14:15, 15:30-16:15 L, 17:15-17:30 | 12:55-13:10 | open all day |
| B6 ET 1 | `b6-et-1` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | open all day |
| B6 ET 2 | `b6-et-2` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | open all day |
| B6 WT | `b6-wt` | 14:00-14:15, 15:35-16:15 L, 17:15-17:30 | 12:55-13:10 | open all day |
| B7 ET 1 | `b7-et-1` | 10:30-10:45, 12:00-12:50 L, 13:45-14:00 | 10:30-10:45 | classes |
| B7 ET 2 | `b7-et-2` | 10:30-10:45, 12:00-12:45 L, 13:45-14:00 | 10:30-10:45 | classes |
| B7 WT | `b7-wt` | 14:10-14:25, 15:45-16:15 L, 17:15-17:30 | 12:45-13:00 | classes |
| B8 ET 1 | `b8-et-1` | 12:30-13:05 L | none | classes |
| B8 ET 2 | `b8-et-2` | 12:30-13:10 L | none | classes |
| B8 WT | `b8-wt` | 15:50-16:15 L | none | classes |

### Data notes for review
- Copied from `Master Schedule 5787 BEH.pdf`, pages 6–25 (boys' classes). It was read from page images and checked by hand against the PDF for B3 ET, B3 WT, B5 ET, B5 WT and B8 ET 1.
- **B8 (all three classes) has no labeled "Break" on weekdays.** The 2:00–2:15 slot is a blank cell. By rule 3 it counts as class time, so B8 gets games **only at lunch** on Mon–Thu, and none on Friday. B8's Sunday 2:00–2:15 *is* labeled Break, so it opens. **Ask Shmully** whether B8's 2:00–2:15 should be recess. If yes, change those blocks in `school-schedule.js` from no block to `["14:00","14:15","b",""]`.
- **B1 ET/WT:** the 5-minute breaks (9:25–9:30, 11:10–11:15) are labeled Break but are under 10 minutes, so they count as transitions (closed). The 10:15–10:30 break is recess.
- The B8 Sunday "daven independently" slot has no printed time; the row time 8:30–9:25 is used (kind `o`, class time).
- B7 WT Sunday independent davening was read as 12:20–12:35.
- B5 WT Friday has an unlabeled gap 11:40–11:45 (closed).
- b7-et-2 Thursday has two class blocks that overlap by 5 minutes (15:00–15:10 and 15:05–15:15). Both are class time, so it does no harm.
- Friday lunch and breaks printed after Friday's last class (the PDF row runs past the Friday end) were left out. After the day ends, the site is open anyway (rule 6).
- **ET/WT:** the site's own `et` and `wt` classes should pick `b3-et` / `b3-wt`. The bar suggests that.

## 4. How it works (file by file)

### New files
| File | What it is |
|---|---|
| `school-schedule.js` | The data (20 classes) plus the one policy. UMD like `class-schedule.js`: `window.B3SchoolSchedule` in the browser, `module.exports` in node. Main API: `phase(key, now)`, `decide({key, site, override, isGame, now})` (returns `null` when the key is unknown, which means use the old rules), `makeOverride(key, state, scope, now)`, `activeOverride`, `nextRecessStart`, `daySummary`. |
| `backend/functions/school-schedule.cjs`, `backend/functions-staging/school-schedule.cjs` | Byte-for-byte copies (a test keeps them equal). |
| `school-schedule-bar.js` | Teacher bar at the top of the 🔒 panel: a "Follows [class ▾]" picker, the "Whole site follows the schedule" switch, Open games until recess / Close until recess / Back to the schedule, and a live line ("Break until 10:25 AM: games are open."). It hides the old ET/WT lock banner while the class follows the schedule. |
| `tests/school-schedule.test.cjs` | 11 tests: copies equal, B3 ET minute by minute, B5/B1 break lengths, the B5 WT gap, labels/until, the site switch, an override ending at recess, an after-school close until next morning, Sunday (B3 open, B8 classes), New York time in winter and summer, unknown keys. |
| `tests/school-schedule-wiring.test.cjs` | The shared policy (browser + server copy) follows the schedule, the gate order, the server calls, the rules shape, the bar text, and the panel loading the scripts. |

### Changed files
| File | Change |
|---|---|
| `game-gate.js` | Loads `school-schedule.js` next to `class-schedule.js`. New `schoolVerdict()` and `localTime()`. In `decide()`: **after** teacher checks, tool-off-for-boy, teacher-only pages and the live lesson, and **before** meeting times and every old control. If the class has `schedule.school`: emergency lock → tool switched off (ET/WT game switches, or grants for other classes) → schedule verdict → daily minutes for games → open; else homework/follow exceptions → closed screen naming the class and when it opens. A timer re-checks the moment the phase ends. |
| `arcade-open-policy.js` + both backend `.cjs` copies | `evaluate()` asks the school schedule first when `state.schedule.school` is set (after teacher-only), so every page and function that uses the shared check (Arcade lobby, My Island, Labs, boys panel status) agrees with the gate. Without a schedule nothing changes. |
| `backend/functions/multiplayer-games.js` + staging copy | `require('./school-schedule.cjs')`. The Arcade-closed check and `assertGameOn` use the schedule (and the emergency lock) for schedule classes, so multiplayer joins aren't refused at recess. Daily minutes still apply. |
| `firebase-rules.json`, `firebase-rules.hardened.json` | **HIGH RISK (database rules).** Under `multiplayerCenter/…/classes/$classId/schedule` they allow: `school` (string matching `^b[1-8]-(et\|wt)(-[12])?$`), `site` (boolean), and `override` `{state: open\|closed, scope: games\|all, at ≤ now+60s, until > at and ≤ at+8 days}`. Nothing else in the node changes; `$other: false` stays. Write access is the same as for the existing `schedule` node. |
| `multiplayer/center.js`, `multiplayer/index.html` | Load and mount the bar above the old lock banner. The teacher's item cards and the boys' Arcade lobby now also read the class's `schedule`, so they show what the schedule says (the lobby waits for it before drawing; no flash). Tapping an item card for a schedule class saves as before but has no effect while the schedule decides. A follow-up could grey the cards out. |
| Pages loading `arcade-open-policy.js` (6 files) | Version bumped to `?v=20261216-school1` so browsers fetch the new copy. |
| Existing tests | `class-schedule-rules` (lists the 3 new allowed fields), `lock-allow-big-lock` (passes the new module to the copied server function), and `game-gate-slow-connection`, `lock-allow-gate`, `arcade-close-remaining-tools` (give the fake page `B3SchoolSchedule` like `B3ClassSchedule`). |
| `shared/whats-new.json` | One teacher line. |

### Data shape
```
multiplayerCenter/workspaces/<w>/classes/<c>/schedule = {
  enabled, days,                      // existing meeting times (ignored while school is set)
  school: "b5-et",                    // NEW: which Master Schedule class
  site: false,                        // NEW: the whole site follows (true) or games only
  override: { state: "closed", scope: "games", at: 1765900000000, until: 1765901700000 }   // NEW
}
```
Override rule (in code, not only in the data): the override is ignored once **any recess has started after `at`**, even if `until` were later. So a hand-edited or stale `until` can't outlive the next recess.

## 5. Overlap with open PRs: merge order is Simcha's call
- **#1386** (slow connection, current-class locks) and **#1391** (school clock) both edit `game-gate.js` and `student-lock.js`. #1391 also edits `class-lock-bar.js`, `multiplayer/center.js` and `site-settings.js`.
- This PR uses `schoolNow()`, which is already in `game-gate.js` on main and reads `B3SchoolClock` from #1391 when it's loaded.
- **Suggested order:** #1386 → #1391 → this one, rebasing this one last. The gate block is self-contained (one `{ … }` block in `decide()`), so the conflict should be small.
- `student-lock.js` (the old per-class lock, "locked if any class is locked") is **not** changed here. For boys in several classes, the class a boy is signed in to decides (#1386). Once every class is on the school schedule, `student-lock.js` and the ET/WT lock times could be retired. That's a follow-up, not part of this PR.

## 6. Not done yet / open items
1. **Ask Shmully about B8's 2:00–2:15** (see §3).
2. Turning it on: each class needs `schedule.school` set once, from the bar or by a one-off admin script after hours. Not done; no live writes.
3. The emulator rules test (`tests/*rules-emulator*`) for the three new fields wasn't run locally (it needs the Firebase emulator). Please add a case: a teacher can write `school`/`site`/`override`, a boy can't, and a bad shape is rejected.
4. Browser test on staging (`staging-browser-tests.yml`): a schedule class at recess / in class / with an override. Not run yet.
5. Next school year: replace the data block in `school-schedule.js` (one place) and copy it to the two backend files.
6. Daylight-saving day: `momentAt` can be an hour off for an override's `until` set across the change. The next re-check corrects the phase itself (the phase is always worked out from the New York clock).

## 7. Test plan
- `node --test tests/school-schedule.test.cjs tests/school-schedule-wiring.test.cjs` (new, all pass).
- The existing lock/gate/arcade tests (see the PR description for results).
- Manual, on staging, with fictional accounts only:
  1. Set a test class to `b3-et`.
  2. At a break time: a game opens.
  3. In class time: the game shows "Class time: …" with the local time; tools stay open; turn on "Whole site": tools close too.
  4. "Close until recess" during recess → closed. At the next break → open by itself.
  5. Sunday → open.
