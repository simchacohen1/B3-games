# HIGH RISK: database rules for Class Activities saved progress (owner deploys by hand)

Built from a read-only download of the LIVE rules on 2026-12-08, after the anonymous-reads rules (#1264) went live
(`live-rules-2026-12-08.BEFORE.json`). `database.rules.deploy.json` is that file plus ONE new top-level node,
`classActivityProgress` (the same node as in `firebase-rules.json`). Nothing else changes.

Do NOT deploy the repo's `firebase-rules.json` for this: it is not the live file.

## Deploy (PowerShell, from the repo folder of this branch, after school hours)
1. Logged in? `firebase login:list`
2. Backup, and proof live has not moved since this file was built:
   `node scripts/rules-class-activity-progress-check.cjs --live D:\rules-backups\live-rules-before-class-activity-progress.json`
   It saves the backup (read-only download) and must print "OK: the live rules right now are exactly the BEFORE file". If it says STOP, do not deploy; tell Claude (the live rules moved, so this file must be rebuilt).
3. Deploy only the database rules:
   `firebase deploy --only database --project b3-games --config firebase.rules-deploy-class-activity-progress.json`
4. Check:
   `node scripts/rules-class-activity-progress-check.cjs --after` -> "OK: the live rules are now exactly the deploy file"
   `curl.exe -s -o NUL -w "%{http_code}" "https://b3-games-default-rtdb.firebaseio.com/classActivityProgress.json?shallow=true"` -> 401 (nobody signed out can read it)
   `curl.exe -s -o NUL -w "%{http_code}" "https://b3-games-default-rtdb.firebaseio.com/b3Games/siteSettings.json?shallow=true"` -> 200 (the public control is unchanged)

## Roll back (puts the exact backup from step 2 back)
Copy the backup into the repo as `rules-deploy-class-activity-progress\rollback.json`, then:
`firebase deploy --only database --project b3-games --config firebase.rules-rollback-class-activity-progress.json`
(Rolling back is safe: boys' progress simply stops saving; the activities keep working.)

## Tests
`tests/class-activity-progress-rules-emulator.test.cjs` runs the same boy/other-boy/inactive/teacher/admin/signed-out/delete/size/shape cases in the Firebase emulator against the deploy file itself, `firebase-rules.json`, the hardened file and the staging file. It runs in `migration-checks.yml`.
