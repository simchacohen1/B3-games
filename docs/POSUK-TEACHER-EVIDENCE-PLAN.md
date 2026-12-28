# Posuk Practice: teacher-entered grades and attached recordings (issue #1589)

**State:** draft. Only the server logic, the audio decoder and their tests exist. No Cloud Function, page, rules change or deploy.

## What the teacher will do

Marking tab → **Add** → pick the class (already chosen on the page), the boy, Chumash, perek, pasuk or range, then either:

- **Enter grade** (no recording): 0–10, date heard, optional note. Shown as **Heard by teacher**.
- **Attach recording**: pick an audio file, play it before sending, progress bar, Retry and Cancel. Grade now or later. Shown as **Uploaded by teacher**.

These appear in their own list for the boy, not mixed into the recordings the boys sent.

## What it must not do

No student submission or attempt, no points, charge or refund, no gold lock, no redo, no homework tick, no change to
the weekly Nigri marks. The code writes only under `posukTeacherEvidence/`, and a test checks that. Homework auto-tick
(#1576) reads `posukPractice/attempts` and `submissions`, so it cannot see these.

## Access

Every call (add, list, edit, remove, play) names one class. The teacher must be assigned to it, the class must have
Posuk Practice, and the boy must be an active member of it. Records are stored per class, so a boy in two classes never
shows one class's recording to the other's teacher. Leaving the class stops access. The teacher's classes are read from
the database on every check. Access is checked again after decoding, after saving and after reading, so a removal during
a slow step is noticed. A change made in the instant between the last check and the write cannot be ruled out.

## Data

- `posukTeacherEvidence/records/<classId>/<studentId>/<recordId>`: source, sefer, perek, pesukim, date heard, grade,
  note, who and when, version, history (every create, edit and removal), and for a recording its path, size, length,
  type and checksum. The original file name is not kept (it often holds a contact name or phone number).
- Storage: `posukTeacherEvidence/<classId>/<studentId>/<recordId>/<checksum>.<type>`.
- Remove hides the record and stops playback, also while it is still uploading. The file and history are kept.
- Pasuk numbers are checked against each perek's real length (the same table as Chazara).
- A repeated request must match the first one exactly (boy, pesukim, date as sent, note, grade, file, teacher), or it is
  refused. Later edits do not change that. One atomic write per boy decides, so two requests at once make one record.

## Files accepted

M4A, MP3, OGG (WhatsApp voice notes), WebM, WAV. The first bytes of the file decide the type, then ffmpeg must decode
it: sound only, at most 15 minutes and 15 MB. A video track or cover picture is refused, whatever the file is called.
The decode is one thread, stops just past 15 minutes of sound and is killed after 60 seconds. A retry of a failed upload,
a double tap or the same file picked again gives one record. The same file with a different grade, note or date is
refused: change the existing record instead.

## Still to build

1. **Cloud Function `posukTeacherEvidence`**, a new function of its own, so the live rewards function is not touched.
   - Verifies the Google sign-in and builds `{uid, role, classIds}` the same way `requireTeacher` does.
   - `probeAudio` = `createProbe` with `ffmpeg-static` (already a dependency), tested so far with ffmpeg 9 only.
   - `files.save` / `files.read` with the Admin SDK: private object, `Cache-Control: private, no-store`, no download
     token, never public. The playback response sends the headers the core returns.
   - Concurrency 1 per instance, a small `maxInstances`, 512 MiB, 120 s timeout.
   - Upload is the file in the request body (15 MB stays under the 32 MB limit). Playback returns the audio bytes.
   - Same code copied to `backend/functions-staging`, with a test that the copies match.
2. **Page**: the Add form and the list in `record_pesukim/teacher.html`, in its own small script file.
3. **Tests**: browser tests on GitHub Actions with a temporary fictional class (two teachers, a boy in two classes,
   bad and oversize files, retry), `e2e/no-overlap-every-page.spec.ts`, screenshots, a What's new line.

## Rules

None change. Both database rules files and `staging/database.rules.json` deny everything not listed at the root, and
both `storage-rules.hardened.rules` and `staging/storage.rules` end with deny-all. So browsers cannot read or write
either path; only the function can. Not yet checked: that the rules running live match those files. That must be
confirmed, with a signed-out and a signed-in direct read refused, on staging and again before live.

## Deploys (each needs the owner's separate OK)

1. Staging: `firebase --config firebase.staging.json deploy --only functions:staging:posukTeacherEvidence --project fun-torah-tools-staging`,
   then a preview channel. No rules deploy.
2. Live: the deploy Action cannot create a new public HTTPS function, so the owner does the first deploy. Then merge.

## Owner decisions

1. Should a teacher-entered grade ever count for points, the gold lock, homework or the weekly Nigri mark? Draft: **no**.
2. Should the boy see these grades and hear the recording? Draft: **teachers only** for now.
3. Should Remove delete the audio file for good? Draft: it is kept.
