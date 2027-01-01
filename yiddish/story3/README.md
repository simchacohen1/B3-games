# Yiddish Story 3

**This repository is public. Nothing of the story may be added here**: no text, timings, word list, questions, pictures or recording.
`tests/yiddish-story3-backend.test.cjs` fails if any of it is.

- `index.html` and `reader.js`: the reader, in the Story 2 layout. It asks the Yiddish server for the open steps (`storyContent`; a teacher: `teacherStoryContent`).
- `scripts/yiddish-story3-build.cjs`: checks the illustrated package and writes `story3.json` and `media/` to a private folder (it refuses a git checkout).
- The server (`backend/functions/yiddish-service/core.cjs`) gets the content through `makeService(..., {story3, mediaUrl})`. Until
  `yiddish.js` gives it a private source, the server answers "not ready" and Story 3 is not shown anywhere.
- `scripts/yiddish-story3-local.cjs`: tries it on this computer only, with a made-up class and boys.

The private files are in a private storage bucket that only the staging server reads (`yiddish-service/private-story.cjs`). The live server has no source yet. Sound Builder is hidden for Story 3 until its word parts are written and checked.
