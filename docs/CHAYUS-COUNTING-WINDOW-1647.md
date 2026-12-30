# Teacher Start/Stop counting window for the Chayus Meter (#1647)

**Design only. Nothing is built or deployed. It needs the owner's OK first.**

## What a teacher and a boy see
- Teacher: a tick **Teacher controls counting** (off by default), then **Start meters** / **Stop meters** with the time elapsed. It does not touch the audio player.
- Boy: **Waiting for your teacher**, **Meter active**, or **Meter ended**. His microphone is still turned on only by him. Nothing he says before Start counts.
- A class without the tick behaves exactly as today, on the same code path.

## Why the pages cannot enforce it
Today `points.js` sends the day's running total and the server cannot tell when those seconds were heard. A stale tab or a hand-made request could send time from outside a window, so the server must decide with its own clock.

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
  4. the boy's time balance for the day (`bank`, from the limit fix below);
  5. the existing day limit.
- Credit is added to the same day record (`studentRewards/chayusDaily/<boy>/<day>`), in one transaction. Levels still pay once under `chayus_<boy>_<day>_L<n>`.
- A report that earns nothing (no window, window stopped, old-style) **writes nothing** to the boy's day record. It cannot slow or block what he does in another class.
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

## A boy in two classes
His sign-in names **one** class, and the server checks on every report that he is enrolled in it and that the meter is allowed there. His time, level and points are kept **per boy per day**, not per class: one shared total, one 10-point limit, each level paid once.

**Rule: class A being closed never blocks class B.** A's setting is read only for reports signed in to A.

| Case (A controlled, B not) | Result |
|---|---|
| Signed in to A, outside a window | Nothing is counted or paid, and nothing about B changes. |
| Signed in to B while A is closed | Exactly B's normal behaviour, even if an A tab is still open somewhere. |
| Counted in B, then opens A | The B time stays in the shared total. A's window adds only new time. |
| Switches A to B | The page reloads and unsent A time is dropped (it is only in memory). |
| Both open at once, window running | The same stretch is paid once: A subtracts what the total already grew (`others`), and both spend one `bank`. |

**What this cannot stop:** a boy who writes his own requests can, after switching to B, claim time he did not daven in B, including minutes he spent in A with the window closed (at most 10 minutes of unused balance, and never faster than real time). Stopping that would mean A's closed window holding back B, which the rule above forbids.

- The day record also stores `classSeconds/<classId>`, so A's history can show what was counted in A's windows next to the shared total.

## Depends on the limit fix (separate draft, PR #1667)
Today rapid requests collect 4 s of slack each. PR #1667 makes saved time grow no faster than real time and adds the `bank`. It must land first; this design uses its balance.

## What this does not prove
As today, the server cannot know that a voice was really heard. A boy who writes his own requests can claim up to the length of the window he joined, and no more.

## Exact proposed changes (nothing here is built)
| File | Change |
|---|---|
| `backend/functions{-staging,}/chayus-window-core.cjs` (new) | enable, disable, start, stop, 90-minute auto close, credit formula |
| `backend/functions{-staging,}/chayus-points-core.cjs` | accept a controlled credit into the same day record; `classSeconds` |
| `backend/functions{-staging,}/student-rewards-auto-award.js` | new teacher action `chayus-window` on the teacher allow list; `chayus-report` protocol 2; read `chayusControl/<class from his sign-in>` |
| `chayus-meter/core.js`, `points.js`, `panel.js`, `teacher.html`, `davening-sync/sync.js` | session counter, boy's three states, teacher buttons |

**Database rules: no change.** Storage rules: none. No data migration. No new polling.

## Risks
| Risk | How it is limited |
|---|---|
| HIGH: this changes how student points are earned | Off by default, per class; uncontrolled classes keep today's path; approval before each deploy. |
| A merge to `main` deploys the function to live at once | Merge only after staging tests and the owner's explicit OK. |
| A boy loses time he really davened | The page says when the meter is not counting; Stop keeps everything already saved; failed reads are retried, not zeroed. |
| Teacher forgets Start | Boys see **Waiting for your teacher**. Nothing earned that day elsewhere is lost. |
| Teacher forgets Stop | Closes after 90 minutes and at midnight. |
| Server cannot read the window | That class gets no new time until it can; other classes are unaffected. |
| One extra read on every report, all classes | One small read; reports come about every 30 s per boy. |

## Approval needed, in order
1. PR #1667 (limit fix) to staging.
2. This design.
3. Staging deploy of `studentRewardsAutoAward` with the window code, from current `main` plus the branch. It is shared by all sessions' staging tests.
4. Separately, merge (which deploys live).

## Overlaps
- #1525 (effort stars) changes the same function file. Whichever goes second merges by hand. No reward rule is shared.
- #1514 (class flames) and #1646 change the teacher Davening panel. Add the buttons after those are settled.
- #1645 (hide levels) is independent.

## Tests before any approval to go live
Unit: the credit formula, start/stop twice, another class's teacher, old-style request, two tabs, two classes at once, A closed while B counts, switching class, rapid repeated requests, refresh, late report, midnight, disable.
Staging with fictional classes: default unchanged; nothing before Start; Stop with an offline boy; reload mid-window; boy in two classes.
