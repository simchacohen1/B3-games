# One simple lock for sols.tools: the plan

Plan only, 17 Dec 2026, with the owner's decisions. No code, rules, or live settings change with this document.

## The new system in one minute

**For a boy:** he sees what is open. He doesn't see anything else.

**For a teacher:** one page for his class.

| | Davening 8:45–9:15 | Class 9:15–10:15 | Recess 10:15–10:30 | Evening 5:00–8:00 |
|---|---|---|---|---|
| Davening | open | | | |
| Tools | | open, except Chazara | | only Homework |
| Learning games | | | open | |
| Recess games | | | open, except Checkers | |

- He sets a **whole category** for a time slot with one tap.
- He can make an **exception** for any single item, both ways: "all recess games except Checkers", or "no learning games, only Gematria".
- An empty box means locked.
- **Set once, stays until he changes it.** Slots repeat every day, and nothing has to be redone. A day that is different, such as Friday, can have its own slots.
- **After-school slots** work the same way: "Homework open in the evening" is set once. They start only when all of a boy's classes are done. Days off can have their own slots too.
- **Open now:** he picks one or two items, for the whole class, one boy or a few boys. It works even when everything is locked, but not during another class's hours. It is the only thing that runs out: it ends when the slot ends.

**How the site decides, in this order:**
1. Owner's emergency lock on? Locked.
2. Class Pointer? Open.
3. Opened with Open now, for his class or for him? Open until the slot ends.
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
| 15-minute unlock, "Close until recess" | Removed. Open now replaces it. |
| Allow now | Becomes Open now. |
| Teacher bar lock button | Becomes one Open now button, with a line saying what is open and until when. |
| My Island ON/OFF switch | Removed. My Island becomes a normal item (decision 8). |
| Switches for which tools a class has | No longer a lock. They become the owner's list of what appears on a teacher's page. |
| Special passes for one boy | Replaced by Open now for one boy or a few boys. Unlike today, it can't get past the emergency lock. |
| Older Locks system, with built-in Chayus Meter times for B3 | Removed. Chayus Meter follows the slots. |
| "Closed right now" pages, grey tiles, padlocks | Removed. A boy with an old link goes quietly to his home page. |
| Emergency lock | Stays, and gets stronger. Today, for B3 ET and WT, stars and one-boy passes get past it. |

**Not locks, so they stay:** daily minutes for games, a tool turned off for one boy (Open now doesn't turn it back on), and choices inside a tool (which perek, which siman, what is open for sending).

## Day one

1. **Before:** the new page is there, marked "Not in use yet". Teachers fill in their slots. Boys see no change.
2. Known class hours are filled in for the teacher to check (B3's own times, and the Master Schedule for B1–B8). Nothing is marked open.
3. **Switch day:** outside school hours, best on a Sunday, you turn on one switch for every class at once. All together, because many boys are in two classes.
4. Everything starts locked except Class Pointer. Only slots a teacher filled in himself will open.
5. **Way back:** the same switch returns to the old system for the first week. Only one system ever works at a time.
6. Old settings are not deleted.

**Warn teachers and parents first:** B3 ET and B3 WT are open in the evening by themselves today, and other classes may have tools left open. From switch day boys have nothing at home, not even homework, unless a teacher has set an after-school slot. He sets it once and it stays. The new page reminds a teacher who has none.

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
| 1 | The one piece of code that decides open or locked. Nothing uses it yet. | Nothing more from you except a go-ahead. Tests for every rule here. |
| 2 | **HIGH RISK, rules only:** a new place to save slots. Boys can read their own classes. Only the server can write. | Your OK to merge and deploy. |
| 3 | **HIGH RISK, server:** saves slots and Open now (class, one boy or a few), checks whose hours it is, sends the clash warning, records who changed what. | Step 2 live. Your OK. |
| 4 | The teacher's page, marked "Not in use yet". | Steps 1 and 3. You judge how it looks. |
| 5 | **HIGH RISK, server:** games, My Island, Yiddish, Labs and Class Activities can follow the new lock. Switch off. | Step 1. Your OK. |
| 6 | **HIGH RISK, boys' pages and teacher bar:** home, Arcade and tool pages can follow the new lock. Switch off. | Steps 4 and 5. Full staging test. Your OK. |
| 7 | **Switch day.** No PR. | Teachers' slots filled in. Your OK. |
| 8 | Remove the old controls and code. | One good week. Your OK. |
| 9 | **HIGH RISK, rules only:** close the old saving places. | Step 8 live. Your OK. |

- **Staging test before step 7:** two teachers and three boys, one of them in both classes. It covers every slot change, slots repeating the next day, Open now for the class and for one boy, the clash warning, old links and the emergency lock.
- **Old tests:** many of today's tests protect the old lock behavior. Step 8 replaces them. Approving this plan approves that.
- **A limit that stays:** some tools are only hidden by the page, not refused by the server, the same as today. Games, My Island, Yiddish, Labs and Class Activities are checked on the server too.

## Decisions

**How the rules fit together:**
- **"No automatic opening" and time slots:** slots open by the clock, but only what a teacher set himself.
- **Class Pointer and the emergency lock:** the emergency lock wins.
- **Pages made for teachers:** never offered to open. Boys can never see them.
- **Chess:** it is not on the site today. Checkers is the closest, so the examples use that.

**The 12 questions, decided by the owner on 17 Dec 2026:**
1. **A boy's two classes overlap:** an item opens only if both classes opened it.
2. **Time between his two classes, such as lunch:** free time, with the clash warning.
3. **Breaks inside a class's day:** they belong to that class. Its hours run from its first slot to its last. After-school slots don't count as class hours.
4. **A real clash:** another teacher chose to open or close that item at that time, in a slot that is still in use or an Open now that hasn't ended. If he says yes, the newest choice wins, only for boys in both classes.
5. **Two teachers in one class:** they share one page, which shows who changed it last.
6. **Homework and activities the teacher leads:** a led activity opens only while he leads it. Homework opens only its own task, and only while Homework is open.
7. **One boy or a few boys:** yes, from the start, even when the class is locked. It uses Open now, so it ends with the slot.
8. **Hiding an unfinished tool from the whole school:** on the owner's list of tools, so teachers never see it as a lock.
9. **A new game added later:** it follows its category.
10. **A slot ends in the middle of a game or recording:** one-minute warning, save his work, then his home page.
11. **How long Open now lasts:** until the slot ends. If no slot is running, until the next one starts or his class hours end. In free time with no slot, until midnight.
12. **Days off and snow days:** a "No school today" button uses the class's slots for days off. It lasts that one day.
