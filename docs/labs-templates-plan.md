# Teacher Labs: start from an existing tool (issue #1648)

A builder teacher makes his own copy of a ready tool, changes it with an AI, looks at it, and gives it to his own classes.
The original never changes.

## Phases

| Phase | What | Needs from the owner |
| --- | --- | --- |
| 1. ZIP upload | `labs/zip.js`: one ZIP instead of choosing files. PR #1649 | OK to merge |
| 2. Start from an existing tool (pilot) | List, own copy, starter ZIP, preview. One tool. Its own PR, on top of phase 1 | OK to merge; Dot's design |
| 3. More tools | First a small whiteboard that works by itself, then others from the table below. One PR per tool | OK for each tool |
| 4. Remember the source on the server | `source: { id, version }` on the tool record, so the owner can see copies | OK for a live function change |
| 5. Class Pointer shared board | See the last section. Nothing is built | OK for the design, then rules and functions |

Phases 1 and 2 are web pages only: no database rule, function, sign-in or sandbox change.

## How phase 2 works

1. My lab, **Create a tool**, **Start from an existing tool**: the list comes from `labs/templates/index.json`.
2. **Make my own copy** loads the files and joins them into one page, like any upload. Or **Download starter ZIP**: the same files,
   the SolsLab helper (only so it can be tried at home) and `START-HERE.md` with steps and rules for the AI.
3. He names it. No class is ticked for him.
4. **Preview**, as a boy and as the teacher, before anything is sent. Pretend names; nothing is saved.
5. **Upload** sends it as a new tool with a new id. So saved work, classes and the 🔒 switch are its own, by the rules that are
   live today. It starts closed, like every uploaded tool.

**Where it came from:** one line in the page, `<meta name="sols-template" content="page-questions@1">`. It is a note, not proof:
a teacher or an AI can delete it. Phase 4 would keep it on the server.

**The helper in an uploaded ZIP is thrown away** and the site's current `labs/sols-lab.js` is put in.

**Preview is locked** like an uploaded tool: no `allow-same-origin`, and the same content rules as `pageHeaders` in
`class-activities-core.cjs` (a unit test compares them). One difference: an uploaded tool also sits on its own address
(`apps.sols.tools`); the preview has no address at all.

## Adding a tool to the list

An entry is `id`, `version`, `name`, `icon`, `about`, `change` (what to change first) and `files` (`name` in the ZIP, `from` inside `labs/`).

- The files are read by people in a PR. The unit test also refuses an internet address, Firebase, a key, an email, browser storage,
  cookies, network calls, and a file from outside `labs/`. The test is a safety net; it does not replace reading the files.
- It must work with only SolsLab: `me`, `save`, `load`, `classList`, `allWork`, `page`, `onGoToPage`, `onLock`.
- No real names, no recordings or pictures we may not hand out, nothing from Owner Admin, no server code.
- When a file changes, add 1 to `version`. Copies that teachers already made do not change.

## Which tools can be copied

Looked at on 2026-12-29. "Not checked" means nobody has read the whole tool for this yet.

| Tool | Can it be copied? |
| --- | --- |
| Page-by-page questions (`labs/samples/follow-me-sample.html`) | Yes. This is the pilot |
| Live competition sample (`class-activities/samples/`) | The page stands alone, but it is for live games, which Labs does not run |
| A small whiteboard | Must be written new (draw, type, move, undo, own save). Next one to do |
| Hebrew word tiles (`board-tiles-core.js`) | Good candidate: its own notes say the rules use no network. The page around it must be written |
| Rashi letters | Not checked. The page is large and loads shared services |
| Yiddish story | No. 6.3 MB, over the 5 MB limit |
| Class Pointer | No, not whole. Its parts depend on sign-in, live connections and shared services |

## For Dot (design)

Working today with the plain My lab look, no new styling: the two buttons at the top of the form, the list of tools, the
"your copy is ready" line, and the preview window. Needed: a picture and card for each tool, how the list looks with 10 or more
tools, the steps (choose, name, preview, classes), and the preview window. Must fit 1366x768 with nothing overlapping.

## Class Pointer shared board (B5): proposal only

**Goal:** a teacher's copied board where the class works together, without giving a tool the database or Class Pointer's own channels.

Today a Labs tool can save only a boy's own work. Class Pointer's boards travel over a direct connection between computers
(PeerJS). A tool must never get that connection, its peer names, or a database reference.

**What the tool would get:** four more SolsLab requests, answered by the SOLS page and checked again on the server.

| Request | Who | What |
| --- | --- | --- |
| `board.open()` | teacher, boys | The board now, and its change number |
| `board.send(op)` | teacher; a boy only when the teacher allows it | One change: `add`, `move`, `remove`, or `clear` (teacher only) |
| `board.onChange(fn)` | all | Changes in order, each with its number |
| `board.setWriting(on)` | teacher | May the boys write? Starts off |

**Rules it must keep**

- The class, tool and person come from the sign-in and the page, never from the tool. One board per class and tool.
- A boy may move or remove only what he added. The server writes who made it. The tool sees a code for this board, not a student id.
- Only known shapes (line, shape, words, tile), with limits. Class Pointer's `cleanStroke` is the model: up to 600 points a line and
  400 marks a board. No pictures at first.
- Suggested limits, to be measured on staging: 10 changes a second per person, 4 KB a change, 500 KB a board.
- After a lost connection: ask for changes after the last number, or the whole board if it is too old. The same change sent twice counts once.
- When the tool is closed or the class is locked, boys cannot read or write it. Saved boards are deleted with the tool.
- No points, grades, attendance, screens, voice, other classes, or Owner Admin.

**What it needs (none of it started):** a new database place that browsers cannot write directly, a server action, tests of the rules with a boy
from another class, a cost estimate for a class of 25, and the owner's separate OK. A new function needs the owner's own first deploy;
an action inside `teacherLabs` does not.

**Open question for the owner:** should boys see each other's names on the board, or only the teacher?
