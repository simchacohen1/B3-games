# Six more Multiplayer Arcade games

Chess, Backgammon, Mancala, Battleship, Hangman and Rainbow, added to the Arcade's game list. They use the same
rooms, sign-in, Quick Play, invitations, spectators, points, class locks and `multiplayerGameAction` function as the
other Arcade games. Nothing about the existing games changes.

## What was added
- `backend/functions/multiplayer-board-games-core.cjs`: the rules and a simple computer player for each game.
  `multiplayer-games-core.cjs` hands these six game keys to it. Every move is checked on the server.
- `multiplayer/board-games.js` and `board-games.css`: how the six boards are drawn. Nothing can be typed; Hangman's
  word comes from a built-in list and uses balloons rather than a gallows.
- Battleship: each player sets out their own five ships (tap a ship, tap where it goes, turn it, or mix them all up) and
  presses Ready before any shot. Mancala shows the stones in each pit as well as the count.
- `multiplayer/center.js`, `art.js`, `index.html`: six new cards (25 games), each with its own picture.
- **Hangman words** come from Torah and Chabad life (Chabad English spellings, no Names of Hashem), in two lists:
  level 1 for grades 2-4 (50 words) and level 2 for grades 5-8 (60 words). The teacher picks the level on the Arcade
  page; a class with no choice gets level 1. Stored with the computer switch in `arcadeSettings`.
- **Computer player switch for teachers** (on the Arcade page, teacher sign-in):
  - Tic Tac Toe and Connect 4: on unless the teacher turns it off (unchanged for classes that never touch it).
  - The six new games: off until the teacher turns it on. Until then Quick Play only waits for a classmate.
  - Stored at `b3Private/multiplayerGames/workspaces/<w>/classes/<c>/arcadeSettings`; enforced in the function.

## HIGH RISK items for review
- `backend/functions/multiplayer-games.js` and `multiplayer-games-core.cjs` (Firebase function), copied to
  `backend/functions-staging/`. Changes: two new actions (`computer-setting`, `set-computer-setting`), the check on
  `create` with a computer opponent, the computer taking several moves in a row when it is still its turn, the
  computer's hidden pieces no longer written to the hands path, and `list-rooms` (below).
- **No database rules were changed.** The rules stop a browser writing a waiting-room entry for the original game
  keys, but the six new keys are not in that list. Instead `list-rooms` rebuilds every entry for a new game from the
  server's own room and drops any entry without one, so a hand-written entry never reaches classmates. Adding the six
  keys to the rules later would be tidier; it needs its own rules review.
- One error message changed: "Computer opponents are available for Tic Tac Toe and Connect 4." is now
  "This game does not have a computer player."

## Tests
- `node --test tests/multiplayer-board-games-core.test.cjs` (rules; chess move generation checked against published
  perft counts; whole games for every game; the computer player only makes legal moves and does not peek)
- `node --test tests/multiplayer-board-games-callable.test.cjs` (real function, fictional class: listing, names,
  made-up room entries, the computer switch, each game against the computer)
- `node tests/multiplayer-board-games-browser.e2e.cjs [screenshot-folder]` (real browser pages, in-memory database:
  the Arcade list, six games between classmates, five against the computer, the teacher switch)
- Updated for 25 games: `tests/multiplayer-center-cards.test.cjs`, `tests/multiplayer-games-core.test.cjs`,
  `e2e-staging/multiplayer-center.spec.ts`.
- Not yet run: anything on the staging Firebase project.
