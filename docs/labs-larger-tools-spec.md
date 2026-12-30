# Teacher Labs: larger tools with the owner's approval (issue #1651)

**Design only. Nothing here is built, and nothing on staging or live has changed.**

The normal limit stays 5 MB. A teacher who needs more asks for one tool, the owner says yes or no in Owner Admin, and the big
files (pictures, sounds) are kept apart from the page and loaded only when a boy needs them.

## Today

- A tool is one joined page of up to 5 MB, checked in the browser and again in `teacher-labs-core.cjs`. 30 tools per teacher, 30 per class.
- Opening a tool sends the whole page every time (`no-store`). Pictures inside a page also grow by a third when joined.
- So raising the 5 MB number alone would be wrong: 25 boys opening a 50 MB page is 1.25 GB, each time they open it.

## What the teacher sees

1. The tool is over 5 MB. The message says how big it is and which files are the biggest, and offers **Make it smaller** (tips) and
   **Request larger project**.
2. The request: tool name, size measured in his browser (joined, and unpacked), size he wants (10, 25 or 50 MB), why. A line says not to
   write boys' names. The files are not sent with the request.
3. My lab shows **Waiting**, **Approved up to 25 MB** or **Not approved** with the owner's note.

## What the owner sees

- A small count on Teacher Labs in Owner Admin. No pop-up. No email, unless the owner decides on it later.
- Each request: teacher, tool, sizes, reason, how much space this teacher uses now, and the estimated download for a class of 25.
- **Approve** (may choose a smaller size) or **Not now**, with an optional note. Only the owner, not other admins.
- A list of approved tools with **Stop larger uploads** and the existing off switch.

## Rules

| Rule | How |
| --- | --- |
| Approval is for one tool | Saved under that tool's id. For a new tool the server first gives a reserved draft id, good for 30 days |
| A copy does not get it | A copy is a new id, so it starts at 5 MB |
| Size is never taken from the browser | The request shows the browser's number, labelled so. At upload the server adds up the real bytes |
| Asking twice | One open request per tool; at most 5 open per teacher |
| Approving twice, or an old request | The decision is one transaction on the request's current state. A decided request cannot be decided again |
| Lower or stopped approval | The tool boys use now keeps working. Only the next upload must fit. Nothing is deleted |
| Teacher is no longer a builder | As today: his tools stop showing. The approval alone gives nothing |
| History | Who asked, who decided, when, sizes, note. Added to, never edited |

**Records** (written only by the server, like the rest of `teacherLabs/`):

```
teacherLabs/drafts/<id>            { owner, name, at, exp }
teacherLabs/sizeRequests/<reqId>   { toolId, owner, name, seenJoined, seenUnpacked, want, why, at, state: open|approved|denied, by, decidedAt, cap, note }
teacherLabs/sizeCaps/<toolId>      { cap, reqId, by, at, stopped }
teacherLabs/sizeLog/<pushId>       { what, toolId, by, at, from, to }
```

`teacherLabs/` is already closed to browsers, so this should need **no database rule change**. To be proved with the rules emulator.

## Limits to start with

| | Normal | With approval |
| --- | --- | --- |
| Whole tool | 5 MB | 10, 25 or 50 MB |
| The page itself (HTML, scripts, styles) | 5 MB | 5 MB |
| One picture or sound | in the page | 10 MB |
| Files | 300 | 300 |
| Kept versions | 1 (as today) | 2: current and last good |
| One teacher, all tools | 150 MB (30 x 5) | 300 MB |
| Whole school | | 3 GB, then new approvals wait for the owner |

No video at first. No programs or archives inside a tool. Scripts stay in the page, so nothing loaded later can run.

## Uploading

1. The browser opens the ZIP with the checks of #1649 (`labs/zip.js`): names, paths outside the folder, same name twice, links, passwords,
   lying sizes, too many files. Its limits become a parameter; the default stays as it is.
2. `beginPackage`: the server checks builder, classes and cap, takes the file list (name, size, SHA-256) and answers with an upload id, good for 30 minutes.
3. Each file is sent by itself. The server checks its size, its hash, and that its first bytes match its type. SVG is refused as a separate file: it can hold scripts.
4. `commitPackage`: every listed file is there and the total fits the cap **as it is now**. Then one update switches the tool to the new version.
   Until then boys use the old one. If anything fails, nothing changes.
5. Unfinished uploads are deleted after a day.

A ZIP is never unpacked on the server. One request stays far below Google's 32 MB limit for this kind of function.

## Loading: the tool still has no internet

A tool has no address of its own and `connect-src 'none'`. **That does not change.** The SOLS page fetches the file and hands it in:

```
tool:  SolsLab.asset('pictures/map.jpg')          -> an address that works only inside this tool
page:  checks the name is in this version's list, fetches it, sends the bytes to the frame
tool:  the helper makes a blob: address, which today's content rules already allow for pictures and sounds
```

- The tool can name only a file in its own list. It never gets a web address, a token or another tool's file.
- Each fetch is checked by the server: signed in, in the class, tool open now, version is the current one. When the class is locked, new files stop.
- The page fetches at most 4 at a time, and 60 MB in one sitting.
- **When it is needed:** pictures marked `data-sols-src` load as they come near the screen; sounds when played. Nothing loads ahead.
- **Not again and again:** a file's address holds its hash, so it never changes and the browser may keep it (`private, max-age=30 days, immutable`).
  On a shared Chromebook the kept file stays on that computer. So: no private pictures in tools, and the guide says so.
- **Not chosen: signed links.** Anyone who has such a link can use it until it ends, and storage settings would have to change.

## Cost

Prices to be checked again before a deploy. Firebase lists 5 GB kept and 100 GB downloaded a month free for this kind of bucket; SOLS already
uses part of it, and how much was not checked. Files that pass through a function may be billed as network use of the function instead.

| One 50 MB tool, class of 25 | Download |
| --- | --- |
| Every boy opens everything once | 1.25 GB |
| Same class, every school day for a month (20), nothing kept | 25 GB |
| Same, and the browser keeps the files | about 1.25 GB, more on shared or cleared computers |

As a rough guide only, at 12 cents a GB (Firebase's listed price for its older buckets) 25 GB is about $3 a month for one such tool.

**Brakes:** the limits above, a daily download limit per tool (suggested 5 GB; then the tool opens without the extra files and My lab says so),
and a size line for each teacher in Owner Admin.

## What could go wrong

| Danger | Answer |
| --- | --- |
| A teacher asks for tool A and uploads as tool B | Cap is read by id on the server at commit |
| He says 6 MB and sends 50 | Server counts bytes |
| A boy asks for files of a closed tool or another class | Every fetch is checked like opening the tool |
| A ZIP made to fill memory | #1649's checks in his browser; the server only takes single files with a known size |
| A picture that is really a page | Type and first bytes checked; sent as a download type with `nosniff`; only ever turned into a blob inside the box |
| Two uploads at once | Each has its own id; the second commit fails if the version moved, and says so |

## Test on staging (after approval), two builders and two classes

Over 5 MB without approval is refused by the server · request shows once in Owner Admin · another admin, the teacher himself and a boy cannot approve ·
approved for A does not work for B or for a copy of A · one byte over the cap is refused · failed upload leaves the old version ·
replace, then go back to the last good version · stop larger uploads: the tool still opens · picture is not fetched until it is near the screen ·
second open downloads nothing again · a boy of the other class gets no file · locking the class stops new files · tools of 5 MB and less work exactly as before.

## Phases and what needs a separate OK

| Phase | What | Needs |
| --- | --- | --- |
| A | This spec | Owner's answers below |
| B | Request form and owner list, with a pretend server | Dot's design |
| C | Requests, approvals and caps on the server | OK for staging functions, later live |
| D | Separate files, `SolsLab.asset`, limits | OK for staging functions and storage, later live |

These would be new actions in the existing `teacherLabs` function, so no new public function for C. D also changes `classActivityServe` or adds one action.
**Order:** #1649 and #1653 first. #1657 (GitHub) uses the same cap and the same upload.

## Direction given on 2026-12-29

- 5 MB stays the normal limit. Requests are for one tool, and only the owner approves.
- The most is 50 MB. **Recommended:** offer 10 and 25 MB at first, and add 50 MB when real download numbers are known.
- The owner is told by a count in Owner Admin.

Still open: an email to the owner. Nothing is built for it until he decides.
