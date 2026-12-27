# Messages that covered a boy's whiteboard

Checked on December 27, 2026 against `main` at 19d848bb5. Both problems are on `main`; they did not come from the Hebrew tiles work.

## What covered the board

| Message | Why it covered the board | How long |
|---|---|---|
| “Your last whiteboard … was not saved before the page closed” with Bring it back / Not now (`saved-work.js`, `offerRestore`) | It is pinned to the bottom left corner of the window, over the drawing tools and the board. | Until the boy answers |
| “Drawing on your screen. Your teacher sees it while you share.” (`annotation-toolbar.js`, `showTip`) | It floats next to the drawing tools, which is where the board starts. It also had the wrong words: the tools open a moment before the board is laid out, so they used the message for screen sharing. | 4.5 seconds |

## The remedy (on the draft)

- The question has its own strip between the top bar and the board. The board is a little smaller until the boy answers, then goes back to its size.
- The tip is in the free part of the top bar, with the right words: “Drawing on your whiteboard. Your teacher sees it.” It takes no extra room, so nothing moves when it comes or goes. On a window too narrow for it, it is left out.
- Only the place changed. When the question is asked, what the two buttons do, and what is saved or deleted are the same as before. No points, rules or server change.
- Tests: `e2e-staging/whiteboard-messages-room.spec.ts` (three window sizes), and unit tests in `class-pointer-whiteboard-round2` and `class-pointer-annotation-toolbar`.

## Seen, not changed

1. **Bring it back replaces the whole board.** The question is asked when the board is empty. If the teacher sends an activity while the question is still open, pressing Bring it back puts the old whiteboard in place of the new activity on that boy's board. A safe fix would be to take the question away, and keep the saved copy, when something new arrives. That changes when a copy is offered, so it needs its own OK.
2. **“My files is full”** is pinned to the same corner and covers the same place. The strip would suit it too.
3. **The teacher's own whiteboard** still shows the question in the corner. That page has a different layout, so it needs its own small change.
4. **The drawing tools** lie over about 18 pixels of the board's empty left edge on a boy's screen.
