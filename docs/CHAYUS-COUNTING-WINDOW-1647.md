# Teacher Start/Stop counting window for the Chayus Meter (#1647)

**Design only. Nothing is built or deployed. It needs the owner's OK first.**

## What a teacher and a boy see
- Teacher: a tick **Teacher controls counting** (off by default), then **Start meters** / **Stop meters** with the time elapsed. It does not touch the audio player.
- Boy: **Waiting for your teacher**, **Meter active**, or **Meter ended**. His microphone is still turned on only by him. Nothing he says before Start counts.
- A class without the tick behaves exactly as today, on the same code path.

## Why the pages cannot enforce it
Today `points.js` sends the day's running total and `chayus-points-core.cjs` accepts growth of up to 2 seconds per real second. A stale tab or a hand-made request could send time from outside a window, so the server must decide with its own clock.

## Server state (server only)
- `studentRewards/chayusControl/<classId>`: `enabled`, `disabledAt`, and `windows/<day>/<windowId>` = `{startedAt, stoppedAt, by}`. No client can read or write it (`studentRewards` denies anything not listed).
- A copy for display, `classes/<classId>/access/chayusWindow`, written by the function. Pages listen to it (no polling). The server never reads it back, so editing it changes no score.
- A window closes by itself after 90 minutes, so a forgotten Stop cannot run all day.

## Teacher action
`studentRewardsAutoAward`, action `chayus-window`: `{classId, op: enable | disable | start | stop}`.
Signed-in teacher of that class (or owner), checked with `teacherClassScope` like the other class actions. Start while running returns the same window; Stop twice does nothing. The action must be added to the teacher allow list, with its own test that another class's teacher is refused.

## Boy report, controlled class only
The page sends `{action:'chayus-report', protocol:2, windowId, sessionId, sessionSeconds}`.
- `sessionSeconds` = seconds heard by this page since it joined this window. It starts at 0 and never includes earlier time.
- A page sends `0` when it joins. The server stores `joinedAt`. No credit exists before that.
- `until` = the earlier of now and `stoppedAt`.
- `new` = `sessionSeconds` minus what this session has already claimed.
- `others` = how much the boy's day total grew since this session's last report (another tab, device or class). The same stretch of saying is not paid again: the claim is `new - others`, never below 0. This matches today, where pages adopt the saved total and the larger number wins.
- Credit = the smallest of:
  1. the claim above;
  2. (`until` minus this session's last report) + 4 s (real time: the pages count one second for each second heard);
  3. (`until` minus the boy's first join of this window) + 4 s, minus all he was given for it (the 4 s counts once, however many requests are sent);
  4. the existing day limit.
- Credit is added to the same day record (`studentRewards/chayusDaily/<boy>/<day>`), in one transaction. Levels still pay once under `chayus_<boy>_<day>_L<n>`.
- Old pages and old-style requests get **no new time** in a controlled class. They still receive the saved total, so nothing earned is lost.
- A refresh mid-window starts a new session: nothing is paid twice and nothing from before the join is added.

## Edge cases
| Case | Result |
|---|---|
| Stop while his tab is stale or offline | A later report gets at most the time between his last report and Stop. |
| Report arrives late the same day | Accepted, within the limits above. |
| Window crosses midnight | It closes at midnight; a late report is credited to the window's day. |
| Teacher unticks the option | Today's behaviour returns, but elapsed time is measured from no earlier than `disabledAt`, so nothing from the controlled period is added. |
| Server cannot read the window | The report fails as temporary and is retried. No time is credited meanwhile. |
| Turned on mid-day | Time already saved stays. Only new time is gated. |

## A boy in two classes (confirmed in the current code)
- His sign-in names **one** class. The server checks on every report that he is enrolled in that class and that the meter is allowed there.
- His time, level and points are kept **per boy per day**, not per class. Two classes share one day total, one 10-point limit, and each level pays once.

So, with class A controlled and class B not:

| Case | Result |
|---|---|
| Signed in to A, outside a window | Nothing is counted or paid. |
| Signed in to B | Exactly today's behaviour. A's setting does not touch it. |
| Counted in B, then opens A | The B time stays in the shared total. A's window adds only new time. |
| Switches A to B | The page reloads and unsent A time is dropped (it is only in memory). |
| Switches A to B with a hand-made request | Every request from A, credited or not, moves the boy's last-report time forward, so B can only count time after his last contact from A. |
| Both open at once (two devices) | B counts as it does today. A does not add the same stretch again (`others` above). |

- To let teacher A see what was said in A's windows, the day record also stores `classSeconds/<classId>`. A's history can show it next to the shared total. Nothing is taken away from B.

**Owner decision:** B stays unrestricted, so a boy can earn there while A's window is closed. That is what keeps one teacher from changing another's class. The stricter choice (A's rule limits him everywhere) breaks that, and is not recommended.

## An existing gap to close in the same change
Each request today gets `2 x elapsed + 4` seconds. (The pages count one second per second; the server still allows two, from an earlier strong-voice bonus.) Rapid hand-made requests collect the 4 s again and again: with pretend data against the current `chayus-points-core.cjs`, 500 requests in 50 seconds reached the top level and all 10 points. A window cannot be trusted while this is open in an uncontrolled class. Fix: count the 4 s of slack once per stretch of reports (allow no more than the real time since the last report, with the 4 s slack counted once per stretch of reports). This is a server change on its own and needs its own approval.

## What this does not prove
As today, the server cannot know that a voice was really heard. A boy who writes his own requests can claim up to the length of the window he joined, and no more.

## Scope if approved (staging first)
- Functions: `studentRewardsAutoAward` only, in `backend/functions-staging/` then `backend/functions/`; `chayus-points-core.cjs`; new `chayus-window-core.cjs`.
- **Database rules: no change.** Storage rules: none. No data migration.
- Pages: `chayus-meter/core.js` (separate session counter), `points.js`, `panel.js`, `teacher.html`, `davening-sync/sync.js` (teacher buttons).
- Staging deploy of that one function needs approval, from current `main` plus the branch. It is shared by all sessions' staging tests.
- Cost: one small extra read per report, in every class (to learn whether it is controlled). No new polling.

## Overlaps
- #1525 (effort stars) changes the same function file. Whichever goes second merges by hand. No reward rule is shared.
- #1514 (class flames) and #1646 change the teacher Davening panel. Add the buttons after those are settled.
- #1645 (hide levels) is independent.

## Tests before any approval to go live
Unit: the credit formula, start/stop twice, another class's teacher, old-style request, two tabs, two classes at once, switching class, rapid repeated requests, refresh, late report, midnight, disable.
Staging with fictional classes: default unchanged; nothing before Start; Stop with an offline boy; reload mid-window; boy in two classes.
