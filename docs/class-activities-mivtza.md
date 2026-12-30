# A mivtza: one approved-only activity that can stay open (issue #1683)

Status: draft. Nothing is deployed, on staging or live. Built on #1632 (Teacher approval) and #1639 (one activity for several classes). Those two are released first, each with its own approval.

The owner uploads one activity that uses Teacher approval, gives it to the classes, and turns it into a mivtza. **Every act needs the rebbi's approval before it counts.** There is no setting for that. No points, prizes or raffle are given.

## For the activity (Dot): what is new in the messages
Everything in [class-activities-teacher-approval.md](class-activities-teacher-approval.md) stays the same. `sols-approval-state` gets one extra field, only when the activity is a mivtza:

```js
mivtza: {
  title: "Yud Shevat Mivtza",
  day: "2027-01-18",      // for a countdown, "" when none
  submitUntil: 0,         // last moment to send (ms), 0 = not decided
  open: true,             // false: show the lists, but no form
  mine: 4,                // this boy's approved acts, in all his mivtza classes
  classTotal: 57          // approved acts of his class
}
```
- Use `mine` and `classTotal` for every goal, bar and star. Never count the list, saved progress, or acts that were just sent.
- `classTotal` can be up to a minute old. `mine` includes his newest approval.
- No `mivtza` field: show no totals. Do not show 0.
- New error code `closed` (`retry` false): not started, over, paused, or not for his class. `message` says which.

## Who decides what
| | |
|---|---|
| Owner only | on or off, title, day, start, last time to send, last time to check, which classes |
| A class's own staff | pause it or go on, for their class only; see their boys' approved numbers |
| Owner | the program's total and each class's number (no names, no acts) |
| A boy | his own number, his class's number |

Server actions (`classActivities`): `mivtza` (boy), `mivtzaSave`, `mivtzaGet` (owner), `mivtzaPause`, `mivtzaTotals` (staff of the class; owner without a class = the program).

## The one exception to the locks
The normal lock is asked first. If it says locked, this activity still opens when **all** of these hold: the mivtza is on and started; the boy's signed-in class is in it and not paused; the activity is shown, not switched off, still given to that class, and still uses Teacher approval.
- The same check runs for opening, the "still open?" question every 4 seconds, the page file, and sending.
- These always close it, with the old and the new lock: the owner's emergency lock, Class Activities switched off for the whole site or the class, and a boy whose teacher took Class Activities away from him. Anything that cannot be read = closed.
- It does pass: Class Activities closed, class time, and the class locked, **also with a teacher's big LOCK button**. Only Pause (or the owner) closes it for one class, so the Pause button must be easy to find and say so.
- **Its own switch decides, also while Class Activities is open.** Off, paused, not started, or a class that was not chosen: closed by any address, with a link he already has, and in an open copy. It is not in the Class Activities list either. What was sent is kept and shows again when it opens. After the last time to send it stays open to read.
- A setting that was never written is not an emergency, like on the rest of the site. A setting that cannot be read is closed.
- A class does not need Class Activities itself (its grant): the owner's choice of classes is the permission.
- Every other activity, and the Class Activities list, stay locked. The boy uses his own page, `class-activities/mivtza.html`, whose address names no activity.

## Counting
Totals are worked out from the approval records each time. There is no counter, so a repeated click, a reload or two teachers at once cannot add twice. Approve, then undo: the number goes down again.

## A boy in two mivtza classes
Tested with a made-up boy in B4 ET and B4 WT:
- An act belongs to the class he was signed in to. The other rebbi does not see it, and he does not see it in his list there.
- His own number is the same in both classes. The same act (same id) approved by both rebbis counts once for him and once for the program. It counts in each class's own number.
- The same words with another id are two acts. Words are never compared.
- Leaving a class, or taking a class out of the mivtza, keeps the record and his number.

**To decide (nothing is chosen):** (a) one mivtza class for each boy, so he has one list and one rebbi; or (b) as built: a list for each class, one number for the boy.

## Home page
A slim panel with the days left and "Open Mivtza". It shows next to the "locked" card, only for a class in a running mivtza. The days follow New York time. On the day it says "Today!", afterwards nothing. It shows no progress and reads no acts.
The server puts a sign on the class (`toolGrants/mivtza`), which the page already listens to. The page asks the server only then. The sign opens nothing by itself.

## Not decided yet (director and rebbis)
1. Start, last time to send, last time to check. The day (Monday, January 18, 2027) is only for the countdown. Yud Shevat begins Sunday evening.
2. The two-class question above.
3. Goals for a boy and a class, by grade or not.
4. Limits: acts in a day, how far back a date may be (now: a year), flags.
5. Prizes, raffle, reports for the office. Nothing is built.
6. A boy in two classes can open it while his other class is meeting (the new lock normally asks all his classes). Is that right?

## Server parts and what they need
| Part | Needs |
|---|---|
| Functions `classActivities` and `classActivityServe` (the page file has the same lock check) | the owner's OK for staging, and another for live |
| Database rules | none |
| New server-only records `classActivityMivtza/...`, and the sign on the class | none |

## Screens
- **Owner:** Class Activities, the ⋯ menu of an activity that uses Teacher approval, "Mivtza settings". Dates are empty until he fills them in. Nothing is saved before he sees the classes by name.
- **Rebbi:** the Approvals page shows the mivtza of his class with "Pause for my class". Locking the class does not close the mivtza (the owner decided this on 30 December 2026); Pause does.
- One activity can now be in 40 classes (it was 20): B2 to B6 are 22 site classes, because Morning and Afternoon are two.
