# My Files as its own teacher lock (issue #1586)

Status: plan only. Nothing here is built, deployed or approved. No page, rule or function is changed by this branch.

## What happens today
- `class-pointer-prototype/my-files.html` uses Class Pointer's lock. The new lock never closes Class Pointer (`shared/one-lock.js`), so a teacher cannot close My Files, and the Home link shows for every signed-in boy.
- Inside My Files there is no blank board to draw on. A boy's own PDF is read only, and a saved board opens as a picture. The drawing tools appear only on a worksheet the teacher sent (`startFiller` in `my-files.js`).
- `?liveClass=` does not change whose files are read: the class and the boy come from his sign-in. `student-lock.js` uses it only to choose between the classes the boy is already in.
- The Homework Center never opens My Files.

## The conflict to decide first
`my-files.html` is also the **only** page where a boy can open and fill in a worksheet his teacher sent. A plain lock would close those worksheets too.

Recommended: when My Files is closed, a worksheet the teacher sent still opens, by itself, on a small page of its own. That page shows no file list, no saved boards and no "Add a PDF", and the server confirms the worksheet was sent to the boy's class before it opens.
Alternative: the lock closes the worksheets as well.

## What the lock does
| | My Files closed | My Files open |
|---|---|---|
| Home link | hidden | shown |
| Page by address, reload, tab left open | covered | works |
| Worksheet the teacher sent | opens alone (recommended) | opens in My Files |
| Live whiteboard | only if the teacher gives one | only if the teacher gives one |
| Class Pointer lesson | unchanged | unchanged |

- **Board from the teacher:** the board's own 📂 list keeps working while the teacher's board is active, and ends with it. It does not open the My Files page.
- **Closing while a boy is filling in a worksheet:** his work is saved first, then the page is covered. Nothing is deleted.
- **Two classes at the same time:** both must open it, like every other tool.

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
- My Files starts **closed** in every class until a teacher opens it.
- A class that has the whole **Tools** group open gets My Files open with it, like any other tool.
- The site and the functions update separately after a merge. If the site is first, My Files stays closed for those few minutes. Merge outside school hours.

## Steps, each needing its own yes
1. The owner chooses what happens to worksheets the teacher sent.
2. Build it on this branch, with tests.
3. Deploy `oneLockSave` and `oneLockStatus` to **staging** only.
4. Staging browser tests: closed and open, two classes, direct address, made-up `liveClass`, board given and taken back, closed while filling in, saved work kept, signed out, another boy.
5. Screenshots, then the owner's approval to publish.
