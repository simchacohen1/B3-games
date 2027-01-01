# Open for the whole school (issue 1711, draft)

The owner can make one chosen tool open in every class, all day, unless a teacher closes it. First planned for SOLS Shoroshim & Shas Milim only. Nothing is on the list until he adds it: What's open, when > Open for the whole school (only he sees the button).

- **Where:** `b3Games/workspaces/<school>/oneLockSchoolOpen/<item>` = `{ on, at, by }`. Written only by the server (`oneLockSave`, action `schoolOpen`, owner only). No database rules change; browsers can neither read nor write it. Another school has its own list.
- **It fills in only where a class chose nothing.** Order: emergency lock, then anything unreadable (closed), then what the classes chose, then this list, then closed.
- **A close always wins:** the tool closed by hand (class or chosen boys), Close all, Close everything, or the tool closed in a time of the weekly schedule. When a close by hand ends, the tool opens again by itself.
- **A group left on Closed in the weekly schedule is saved as nothing,** the same as never chosen, so this tool is open there. To keep it closed in that time, tap the tool itself.
- **Two classes:** in class time only the classes that meet now count, and one close is enough. In free time a close counts, and between an open and a close the newest wins, as before.
- **Which tools:** a tool page, or a game with its own page. Not Davening, My Island or the Arcade's games. The Arcade page never opens because of this list.
- **If the list cannot be read,** it opens nothing, and everything else works as set.
- **While the new lock is off,** the list does nothing.
- **Go back:** take the tool off the list. No class record was changed, so every class has exactly what its teacher set.
