# Teacher Labs: import a tool from a teacher's own GitHub (issue #1657)

**Design and a prototype with a pretend GitHub. No GitHub App, no sign-in with GitHub, no keys, and no staging or live change.**

A builder teacher connects one repository, imports one exact commit as a draft, looks at the preview, and then publishes it to his own
classes. A push to GitHub never changes what the boys see.

Prototype: `tests/prototypes/labs-github-import/`. Its tests: `tests/teacher-labs-github-import.test.cjs`. No page or function loads it.

## What the teacher does

1. My lab, **Connect GitHub**. On GitHub he picks **Only select repositories** and his one repository.
2. He picks the repository, the branch, and if needed the folder with the finished tool (for example `dist`) and the main page.
3. **Import** makes a draft. My lab shows the short commit number and its date.
4. **Preview**, as a boy and as the teacher (the preview of #1653).
5. He ticks classes and presses **Publish**. The first time, the owner looks at that version first (see the end). The tool also has to be opened in 🔒, as today.
6. Later: **Check for updates** says if there is something newer. Importing it makes a new draft. **Go back** publishes an older kept version.
7. **Disconnect** stops all fetching. Published tools stay until he deletes them.

## How it fits with the other work

- One set of checks. Files from GitHub go through the same ZIP reader (`labs/zip.js`, #1649) and joiner (`labs/bundle.js`) as an upload.
- The same preview (#1653), the same 5 MB, and a bigger limit only through #1651.
- Uploading files and ZIPs stays as it is. Tools made that way are not touched.

## GitHub access

- A **GitHub App** with only *Contents: read* and *Metadata: read*. Never a password or a personal token from a teacher.
- "All repositories" is refused, and so is any right to write.
- For each import the server asks GitHub for a key that works for that one repository, read only. GitHub ends such a key after 1 hour.
  It is not stored, not logged, and never sent to a browser. SOLS keeps only the connection number.
- Every import asks GitHub again if the repository is still connected. GitHub also sends a message when the app is removed; that only clears
  the screen sooner, and safety does not depend on it.
- The app's private key would be in Google Secret Manager, readable by one function.

## Records (server only, under `teacherLabs/`, which is closed to browsers today)

```
teacherLabs/github/links/<uid>         { installationId, login, at }
teacherLabs/github/states/<state>      { uid, exp }                       used once, 10 minutes
teacherLabs/versions/<id>/<n>          { state, hash, size, at, source: { repoId, repo, branch, sha } }
teacherLabs/tools/<id>                 as today, plus live: <n>
teacherLabs/github/log/<pushId>        connect, import, publish, go back, disconnect
```

Pages are kept as `teacherLabs/<id>/<n>.html`: the published one and the last 5 others. The current upload keeps one file and goes live at once,
so drafts need a **server change**. A database rule change should not be needed; the rules emulator must prove it.

## Dangers and answers

| Danger | Answer | In the prototype |
| --- | --- | --- |
| Someone uses another person's connection number from the address bar | The number is not trusted. GitHub must say this person may use it | Tested |
| A connect answer is stolen or used twice | Tied to the teacher, once, 10 minutes | Tested |
| Teacher A reads teacher B's repository, or changes his tool | Checked on every step | Tested |
| A push reaches the boys by itself | Exact commit; publishing is always his click | Tested |
| Publish something other than the preview | Publish names the hash of what was previewed | Tested |
| Two windows publish over each other | The version he saw as live must still be live | Tested |
| Links to other files, repositories inside, paths outside, same name twice, programs | Refused | Tested |
| A file arrives broken or changed | GitHub's own hash of each file is checked | Tested |
| Too many files, huge files, a list GitHub cut short | Refused before fetching the files | Tested |
| Project needs its own server, rules or build | Refused in plain words, or choose the finished folder. SOLS never runs a build | Tested |
| Page loads from the internet | Refused | Tested |
| Key leaks to a log, a browser or a boy | Never kept; a boy gets only the page and the tool's name | Tested |
| Boys learn the repository name | Not sent. A tool without a name is called "Imported tool" | Tested |
| Code is shown to boys | A page's code can always be read by whoever opens it. The connect screen must say so | Wording needed |
| Password left in the code | Import warns about things that look like keys. It cannot find them all | Not built |
| Bad scripts in the page | Same box as today: no internet, no sign-in, no other boys' work | Existing |
| A repository is made private later | Refused at the next import or update check | Tested |
| Something harmful in a first import | The owner looks before the first publish. He sees the same locked preview and the exact version | Tested |
| A teacher who is no longer a builder keeps access | Connection deleted at once; every step checks again | Tested |
| Flooding | One import every 10 seconds, 20 an hour per teacher. GitHub allows at least 5,000 requests an hour per connection | Tested |

A prototype test shows the rules are right on paper. It does not show that the real GitHub, database or page behave this way.

## Limits to start with

300 files, 7 MB unpacked, 5 MB finished page, one import per 10 seconds, 5 older versions. No Git LFS, no submodules, no builds.

## Phases and what needs a separate OK

| Phase | What | Needs |
| --- | --- | --- |
| 1 (this draft) | Spec, pretend GitHub, prototype | Nothing |
| 2 | Teacher's screens with the pretend GitHub | Dot's design |
| 3 | Drafts, versions and go back on the server. Useful for ZIP uploads too | OK for staging, later live |
| 4 | Real GitHub App on staging, with two fictional teachers and two test repositories | The owner makes the app and puts in its key |
| 5 | Live, for one teacher first | Separate OK |

If the GitHub part is a new public function, the owner must make its first deploy himself (as with `teacherLabs` on December 11).

## For Dot

Connect screen (what SOLS can and cannot see), choosing repository, branch and folder, draft and published labels, update available, go back,
disconnect, and the refusals in plain words. 1366x768, nothing overlapping.

## Direction given on 2026-12-29

- **Public repositories first**, with the pretend GitHub. Private ones need a separate OK. In the prototype a private repository is refused.
- **When a teacher stops being a builder, his connection is deleted at once** and unpublished drafts can no longer be used. His tools stop showing, as today.
  If he becomes a builder again, he must connect again.
- **The teacher previews and publishes himself**, only to his own classes, and can go back to an older version.
- **Recommended for now: the owner looks at the first import of each tool** before its first publish. Later versions of that tool do not wait.
  This stays until the risk and who may allow what are clear. The prototype works this way; one setting turns it off.

Still open: whether that first look stays, and who may do it besides the owner.
