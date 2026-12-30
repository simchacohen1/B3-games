# SOLS Cards (#1658)

Card sets a teacher makes (typed, pasted, or picked from a text), with Flashcards, Multiple choice, Matching and SOLS Live (teams, run from the
teacher's page). A separate tool: SOLS Shoroshim, Shas Milim and Shorashim are not changed. Their word lists are only read, to fill in translations.

**Credit:** written by a SOLS teacher, who allowed the reviewed source to be public (issue comment 8204615294). Their name is not in the supplied files; add it here once they confirm how they want to be named.

**Status: draft.** No rules, functions, staging or live change has been made.

## Who can see what

| Where a copy is | Who opens it |
|---|---|
| `teacherSets/<teacher>` | only that teacher (not other teachers, not admins) |
| `classSets/<class>` | that class's active boys and its teachers |
| `schoolSets/<school>` | teachers of that one school, never boys |
| `scores/<class>/<boy>` | the boy himself and that class's teachers |
| `live/<class>` | see below |

Access goes by where a copy is, so knowing a set's id opens nothing. A teacher counts only when his record is active, his invitation is active and was
claimed by that same account, the class is on both, and the class is in his school. A missing school or class means no; nothing is guessed. Principals cannot make sets.

**SOLS Live.** One teacher hosts a class's game; another can start one only after 10 minutes with no sign of the host. Boys' names come from the class list.
Each boy can read only his own answers. The rules take one tap a round, only from a joined boy, only for his current round and an answer he was dealt. The host's page decides what is right.

**Practice results** come from the boys' own browsers. They are for practice: no points, prizes or marks.

## Changed from the supplied source

- Sets could be read by any signed-in person with the id, and grade and school libraries were open across schools: replaced by the table above. Boys' grade and school libraries are left out for now.
- The default school, the AI translation and its live address are removed. `translateCards.js` is not included.
- Boys no longer send their own name; the class view no longer carries ids or teammates' answers.
- Pasted text is cleaned and limited (300 cards, 500 letters a side). Outside fonts are removed. Notices have their own row.

## Needs separate approval, in this order

1. **Tile and lock.** Add `sols-cards` to `arcade-open-policy.js` and `student-lock-core.js`. Both have exact copies in `backend/functions` and `backend/functions-staging`, and a merge deploys the live copies. Until then the boys' page stays closed and three tests fail on purpose: `student-lock-pages`, `arcade-close-remaining-tools` and `arcade-default-off`.
2. **Staging rules.** Add the `solsCards` part of `security/proposed/sols-cards.rules.json` (made by `scripts/build-sols-cards-rules.cjs`) to a fresh copy of the staging rules. New node only. No new function is needed.
3. **Staging test** with made-up accounts: real sign-in, class switching, the lock, two schools.
4. **Live rules**, then the **merge**, each with its own OK.

## Known limits

- The lock closes the page, as for every tool; the rules do not know about it.
- A boy who has the set can study it, so in SOLS Live he may already know the answers.
- Every class needs its school set in Owner Admin, or it is not offered.

## Tests

- `tests/sols-cards-core.test.mjs`, `tests/sols-cards-pages.test.mjs`: logic and page safety.
- `tests/sols-cards-rules-emulator.test.cjs`: the real storage and live code against the proposed rules joined to each of the site's three rules files.
- `tests/sols-cards-browser-check.mjs`: a teacher and two boys in real browsers on this computer. Sign-in, gate and lock are stand-ins there.
