# HIGH RISK: anonymous reads -> signed-in only + arcade closed-by-default rules (owner deploys by hand)

Built from a read-only download of the LIVE rules on 2026-12-08 (`live-rules-2026-12-08.BEFORE.json`).
`database.rules.deploy.json` is that file with 11 lines changed, `".read": true` -> `".read": "auth != null"`:
`b3Games/workspaces`, `b3Games/admins`, `b3Games/teachers`, and `posukPractice/` students, settings, allowedStudents,
translationChunks, generatedQuestions, classroomTranslations, shorashimLearning, chazara. PLUS the four new arcade nodes from #1255 (everything closed by default), added under `multiplayerCenter/workspaces/$workspaceId`:
`gameGroups`, `schoolDefaults`, and under `classes/$classId`: `itemAccess`, `gameTime` (`gamesLocked` already exists live). Nothing else changes.

Do NOT deploy the repo's `firebase-rules.json` for this: it is not the live file (it has extra nodes live does not).

## Deploy (PowerShell, from the repo folder of this branch, after school hours)
1. Make sure you are logged in: `firebase login:list`
2. Backup + proof live has not moved: `node scripts/rules-auth-reads-check.cjs --live D:\rules-backups\live-rules-before-auth-reads.json`
   (read-only download). Must print "OK: the live rules right now are exactly the BEFORE file". If it says STOP, do not deploy.
3. Deploy only the database rules: `firebase deploy --only database --project b3-games --config firebase.rules-deploy.json`
4. Check (anonymous must now be denied; the control must still be public):
   `curl.exe -s -o NUL -w "%{http_code}" "https://b3-games-default-rtdb.firebaseio.com/b3Games/teachers.json?shallow=true"` -> 401
   `curl.exe -s -o NUL -w "%{http_code}" "https://b3-games-default-rtdb.firebaseio.com/b3Games/siteSettings.json?shallow=true"` -> 200
   Then sign in as a boy and as a teacher on the live site and open Posuk Practice, Shorashim, Quiz Center.

## Roll back (puts the exact backup from step 2 back)
Copy the backup into the repo as `rules-deploy\rollback.json`, then:
`firebase deploy --only database --project b3-games --config firebase.rules-rollback.json` where that config is
`{ "database": { "rules": "rules-deploy/rollback.json" } }`.

## Known issue found in the staging re-run (decide before deploying)
`shorashim/app.js` starts its "is Shorashim open for boys" listener (`posukPractice/shorashimLearning/settings/studentSiteOpen`)
at page load, before sign-in finishes. With `shorashimLearning` read = `auth != null` that first read is denied (seen on staging,
also for a signed-in boy). The page then falls back to "open". For class-space classes the listener is re-attached after sign-in
(root changes), but for the legacy classes `et` / `wt` it is not, so a teacher's "close Shorashim for the boys" switch would stop working for them.
Fix options: (a) in rules, add `"settings": { ".read": true }` under `posukPractice/shorashimLearning` (one boolean switch stays public);
(b) in the client, re-attach the watcher once sign-in completes. Neither is in this file yet.
