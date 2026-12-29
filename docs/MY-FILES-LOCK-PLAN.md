# My Files as its own teacher lock (issue #1586)

Status: built on this branch as a draft and tested with made-up classes in memory. **Nothing is deployed, on staging or live.** No database or storage rule changes.

## What happens on the live site today
- `class-pointer-prototype/my-files.html` uses Class Pointer's lock. The new lock never closes Class Pointer (`shared/one-lock.js`), so a teacher cannot close My Files, and the Home link shows for every signed-in boy.
- Inside My Files there is no blank board to draw on. A boy's own PDF is read only, and a saved board opens as a picture. The drawing tools appear only on a worksheet the teacher sent (`startFiller` in `my-files.js`).
- `?liveClass=` does not change whose files are read: the class and the boy come from his sign-in. `student-lock.js` uses it only to choose between the classes the boy is already in.
- The Homework Center never opens My Files.

## Decided (28 Dec 2026)
A worksheet the teacher sent still opens while My Files is closed, on a page of its own: `class-pointer-prototype/worksheet.html` ("My worksheets").
- It lists only what the server says was sent to the boy's class, with his own work on each.
- The PDF shown is always the teacher's copy from the server, never a saved file of the boy's.
- It has no saved boards, no PDFs of his own, no folders, no "Add a PDF" and no way to a whiteboard.
- It follows Class Pointer's lock, exactly as sent worksheets did before.

## What the lock does
| | My Files closed | My Files open |
|---|---|---|
| Home link | "My worksheets" | "My files" |
| Page by address, reload, tab left open | covered | works |
| Worksheet the teacher sent | opens alone | opens in My Files |
| Live whiteboard | only if the teacher gives one | only if the teacher gives one |
| Class Pointer lesson | unchanged | unchanged |

- **Board from the teacher:** the board's own 📂 list keeps working while the teacher's board is active, and ends with it. It does not open the My Files page.
- **Closing while a boy is filling in a worksheet:** the page is covered at once and the answer boxes and drawing tools go with it. His work is saved, then the worksheet closes. If saving does not work at that moment it is tried again every few seconds while the page stays open. Nothing is deleted.
- **The teacher takes back one worksheet:** it is saved and closed at the next look (within 30 seconds). The boy's work stays in My Files.
- **Two classes:** the class that is in class time decides, like every other tool.

## Server change (needs approval: Cloud Functions)
`oneLockSave` refuses an item it does not know, and `oneLockStatus` always calls it closed. So the shared list must know `my-files`:

`{ id: 'my-files', name: 'My Files', group: 'tool', arcadeOnly: true }`

| File | Copies that must stay equal |
|---|---|
| `arcade-open-policy.js` | `backend/functions/arcade-open-policy.cjs`, `backend/functions-staging/arcade-open-policy.cjs` |
| `student-lock-core.js` (feature `my-files`, group `class`) | the same file in `backend/functions` and `backend/functions-staging` |

Only `oneLockSave` and `oneLockStatus` need the new item. Because other functions load the same files, merging makes `deploy-functions-from-main.yml` redeploy 12 (from `scripts/plan-live-functions.cjs`): myIslandAction, yiddishApi, studentLocks, multiplayerGameAction, gameShowStudentQuestions, gameShowStudentAction, classPointerShareAuth, classActivities, classActivityServe, teacherLabs, oneLockSave, oneLockStatus.

No database or storage rule changes. The lock is on the pages, not on the stored files: a boy can already read only his own files, and that stays so.

## Site change
- `my-files.html`: both lock scripts use `my-files` instead of `class-pointer`.
- `index.html`: the Home link follows the lock.
- `my-files.js`: save before the page is covered. The worksheet-only page reuses this file.
- `saved-work.js`: the board's worksheet buttons open the worksheet-only page.
- An icon for the new item, the page lists in the tests, and one line in `shared/whats-new.json`.

## Know before release
- **Emergency lock:** with the new lock, My Files closes but My worksheets stays open, because Class Pointer always stays open.
- **Old locks (the owner's switch off):** My worksheets closes when Class Pointer closes.
- **The board's own 📂 list** still shows a boy's saved whiteboards while the teacher's board is active, also with My Files closed.
- My Files starts **closed** in every class until a teacher opens it.
- A class that has the whole **Learning** group open (called "tools" in the code) gets My Files open with it, like any other tool.
- The site and the functions update separately after a merge. If the site is first, My Files stays closed for those few minutes. Merge outside school hours.

## Steps
1. Done: the owner's choice about worksheets, the code, and tests with made-up classes.
2. Needs its own yes: deploy `oneLockSave` and `oneLockStatus` to **staging** only, then staging browser tests and screenshots.
3. Needs its own yes: publish.
