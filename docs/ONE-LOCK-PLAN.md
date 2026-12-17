# One simple lock for sols.tools: the plan

Plan only, 17 Dec 2026. No code, rules, or live settings change with this document.

## The new system in one minute

**For a boy:** he sees what is open. He doesn't see anything else.

**For a teacher:** one page for his class.

| | Davening 8:45–9:15 | Class 9:15–10:15 | Recess 10:15–10:30 |
|---|---|---|---|
| Davening | open | | |
| Tools | | open, except Chazara | |
| Learning games | | | open |
| Recess games | | | open, except Checkers |

- He sets a **whole category** for a time slot with one tap.
- He can make an **exception** for any single item, both ways: "all recess games except Checkers", or "no learning games, only Gematria".
- An empty box means locked.
- He also has one column for free time: after all of a boy's classes are done, and days off.
- **Open now:** he picks one or two items and how long. It works at any time in his own hours, even when everything is locked.

**How the site decides, in this order:**
1. Owner's emergency lock on? Locked.
2. Class Pointer? Open.
3. Opened with Open now? Open until the time he picked.
4. Is there an exception for this item in this slot? Follow it.
5. Is its category open in this slot? Open.
6. Anything else: locked.

One shared piece of code answers this for the home page, the Arcade, every tool page and the server, so they can't disagree.

**Categories:** Davening (Davening, Chayus Meter), Tools, Learning games, Recess games. The last three exist today. Davening is new, so one tap covers a davening slot.

## What it replaces

| Today | What happens to it |
|---|---|
| Class schedule (Keep to schedule / Locked / Open) | Replaced by time slots. The class **hours** stay, because they show whose time it is. They no longer open or close anything. |
| "Whole site closes in class" switch | Removed. |
| Evenings and days off open by themselves | Removed. Locked unless a teacher opens them. |
| Class Access, with its stars | Removed. |
| The Arcade's own lock ("Lock Games") and "What can the boys use?" | Replaced by the new page. |
| "Starts the day open" settings, class and school | Removed. |
| Recess opening by itself (PR 1398, not live) | Not needed. Recess is a time slot. |
| 15-minute unlock, "Close until recess" | Removed. Open now does this. |
| Allow now | Becomes Open now. |
| Teacher bar lock button | Becomes one Open now button, with a line saying what is open and until when. |
| My Island ON/OFF switch | Removed. My Island becomes a normal item (question 8). |
| Switches for which tools a class has | No longer a lock. They become the owner's list of what appears on a teacher's page. |
| Special passes for one boy | Removed (question 7). |
| Older Locks system, with built-in Chayus Meter times for B3 | Removed. Chayus Meter follows the slots. |
| "Closed right now" pages, grey tiles, padlocks | Removed. A boy with an old link goes quietly to his home page. |
| Emergency lock | Stays, and gets stronger. Today, for B3 ET and WT, stars and one-boy passes get past it. |

**Not locks, so they stay:** daily minutes for games, a tool turned off for one boy, and choices inside a tool (which perek, which siman, what is open for sending).

## Day one

1. **Before:** the new page is there, marked "Not in use yet". Teachers fill in their slots. Boys see no change.
2. Known class hours are filled in for the teacher to check (B3's own times, and the Master Schedule for B1–B8). Nothing is marked open.
3. **Switch day:** outside school hours, best on a Sunday, you turn on one switch for every class at once. All together, because many boys are in two classes.
4. Everything starts locked except Class Pointer. Only slots a teacher filled in himself will open.
5. **Way back:** the same switch returns to the old system for the first week. Only one system ever works at a time.
6. Old settings are not deleted.

**Warn teachers and parents first:** B3 ET and B3 WT are open in the evening by themselves today, and other classes may have tools left open. From switch day boys have nothing at home, not even homework, until a teacher opens it.

## Open PRs

| PR | What to do |
|---|---|
| [1403](https://github.com/simchacohen1/B3-games/pull/1403) closed items show as closed | **Drop**, as you planned. It is the opposite of rule 2. |
| [1398](https://github.com/simchacohen1/B3-games/pull/1398) recess | **Hold**, as you planned. It opens games by itself, so close it once the new system is live. |
| [1409](https://github.com/simchacohen1/B3-games/pull/1409) classes follow the Master Schedule | **Hold, then close.** Same reason. Its class times are already on the site. |
| [1408](https://github.com/simchacohen1/B3-games/pull/1408) timed Open all / Close all | **Hold, then close.** Categories and Open now cover it. |
| [1434](https://github.com/simchacohen1/B3-games/pull/1434) change several classes at once | **Hold.** It changes the old controls. The new page gets "Copy to my other classes". |
| [1441](https://github.com/simchacohen1/B3-games/pull/1441) six class times a day | **Can go ahead** if Shmully needs it now, after a staging test and your OK (it is HIGH RISK). The hours will carry over. |
| [1152](https://github.com/simchacohen1/B3-games/pull/1152), [1206](https://github.com/simchacohen1/B3-games/pull/1206) multiplayer games | Not about locking, but they change the same Arcade files. Merge before step 5, or wait until step 8 is done. |
| [1134](https://github.com/simchacohen1/B3-games/pull/1134), [1227](https://github.com/simchacohen1/B3-games/pull/1227), [1253](https://github.com/simchacohen1/B3-games/pull/1253) rules | Not about locking. Don't merge at the same time as step 2 or 9. |

The other open PRs don't change the main lock files. From now on, no new lock features in the old system, only urgent fixes.

## Build order

Steps 1–6 change nothing for boys.

| Step | Small PR | What it needs |
|---|---|---|
| 1 | The one piece of code that decides open or locked. Nothing uses it yet. | Your answers below. Tests for every rule here. |
| 2 | **HIGH RISK, rules only:** a new place to save slots. Boys can read their own classes. Only the server can write. | Your OK to merge and deploy. |
| 3 | **HIGH RISK, server:** saves slots and Open now, checks whose hours it is, sends the clash warning, records who changed what. | Step 2 live. Your OK. |
| 4 | The teacher's page, marked "Not in use yet". | Steps 1 and 3. You judge how it looks. |
| 5 | **HIGH RISK, server:** games, My Island, Yiddish, Labs and Class Activities can follow the new lock. Switch off. | Step 1. Your OK. |
| 6 | **HIGH RISK, boys' pages and teacher bar:** home, Arcade and tool pages can follow the new lock. Switch off. | Steps 4 and 5. Full staging test. Your OK. |
| 7 | **Switch day.** No PR. | Teachers' slots filled in. Your OK. |
| 8 | Remove the old controls and code. | One good week. Your OK. |
| 9 | **HIGH RISK, rules only:** close the old saving places. | Step 8 live. Your OK. |

- **Staging test before step 7:** two teachers and three boys, one of them in both classes. It covers every slot change, Open now, the clash warning, old links and the emergency lock.
- **Old tests:** many of today's tests protect the old lock behavior. Step 8 replaces them. Approving this plan approves that.
- **A limit that stays:** some tools are only hidden by the page, not refused by the server, the same as today. Games, My Island, Yiddish, Labs and Class Activities are checked on the server too.

## Clashes and open questions

**Clashes in the rules, and how I read them:**
- **"No automatic opening" and time slots:** slots do open by the clock. I read it as: only what a teacher set himself.
- **"Class Pointer always works" and "the emergency lock beats everything":** I let the emergency lock win.
- **"Teacher tools" locked for boys:** pages made for teachers are never offered to open. Boys can never see them.
- **Chess:** it is not on the site today. Checkers is the closest, so the examples use that.

**Please decide. My suggestion is in bold:**
1. **Two classes at the same hour.** B3 ET runs until 3:15 and B3 WT starts at 12:20. If a boy is in two classes that overlap, who decides? **An item opens only if both classes opened it.**
2. **Time between a boy's two classes,** such as lunch. It is in neither class's hours, and not yet "after school". **Treat it as free time, with the clash warning.**
3. **Breaks inside a class's day,** such as 10:15–10:30. **They belong to that class: its hours run from its first slot to its last.**
4. **What is a real clash?** Everything starts locked, so "he never opened it" can't count. **Warn only if another teacher chose to open or close that item for a time that isn't over. If he says yes, the newest choice wins, only for boys in both classes.**
5. **Two teachers in one class.** **They share one page, which shows who changed it last.**
6. **Homework and activities the teacher leads.** Today both can open a locked tool. **An activity he is leading opens only while he leads it. Homework opens only its own task, and only while Homework is open.**
7. **Opening something for one boy only.** **Leave it out at first.**
8. **Hiding an unfinished tool from the whole school,** as My Island's switch does today. **Keep this on the owner's list of tools, so teachers never see it as a lock.**
9. **A new game added later.** **It follows its category, so teachers don't have to set each one.**
10. **When a slot ends in the middle of a game or recording.** **Give a one-minute warning, save his work, then go to his home page.**
11. **How long Open now lasts.** **The teacher picks. It starts at "until this slot ends" and can't pass the end of his own hours. In free time, it can't pass midnight.**
12. **Days off and snow days.** Weekly slots would still run. **Add a "No school today" button that uses the class's free-time settings.**
