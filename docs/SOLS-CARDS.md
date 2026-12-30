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

1. **Tile and lock: registered in this draft, not live.** `sols-cards` is one new entry in `arcade-open-policy.js` and in `student-lock-core.js`, with the same entry in their copies in `backend/functions` and `backend/functions-staging`. No lock code changed. Closed for every class until its teacher opens it, with the site's usual exception: outside a class's school day every tool a teacher has not closed is open. Merging would redeploy the 12 live functions that use those lists (`node scripts/plan-live-functions.cjs` names them).
2. **Staging rules.** Add the `solsCards` part of `security/proposed/sols-cards.rules.json` (made by `scripts/build-sols-cards-rules.cjs`) to a fresh copy of the staging rules. New node only. No new function is needed.
3. **Staging test** with made-up accounts: real sign-in, class switching, the lock, two schools.
4. **Live rules**, then the **merge**, each with its own OK.

## Known limits

- The lock closes the page, as for every tool; the rules do not know about it. See "Proposal: the lock on direct reads".
- A boy who has the set can study it, so in SOLS Live he may already know the answers.
- Every class needs its school set in Owner Admin, or it is not offered.

## Proposal: the lock on direct reads (NOT built, NOT in the proposed rules)

Today a boy could still read his own class's sets straight from the database while the tool is closed. He can never read another class's.

**Why the rules cannot check the lock themselves:** open or closed depends on New York time, the class's times, days off, the one-lock switch, all of a boy's classes and his daily minutes. Rules cannot work that out, and a shortened copy would disagree with the page.

**Smallest way that gives the same answer as the page:**

1. The server keeps a short pass: `solsCards/<ws>/openUntil/<class>/<boy>` = a time. No rule lets any person read or write it.
2. One more condition in the `BOY` part of `scripts/build-sols-cards-rules.cjs`: that time must be later than now. It adds one "and" to 9 rules, so it can only refuse more. Teachers' rules do not change.
3. One new function, `solsCardsPass`. It takes the boy and class only from his verified sign-in, checks his membership and his own switch, and asks the existing server lock code (`one-lock-server.cjs`, or the older checks while that switch is off). If open, it writes a pass of at most 5 minutes, never past the time the lock closes; otherwise it removes the pass. The boys' page asks for a pass first and renews it while open.

No lock file or existing function changes: one function more, besides the 12 above. If the function fails, boys get nothing (closed).

**Limits:** after a teacher closes the tool, a direct read could still work until the pass ends (5 minutes at most). A page already listening to a live game keeps getting it until the page closes. What a boy has already seen cannot be taken back.

**Tried on the emulator only, with the rule part:** with a pass, all 30 rules tests still pass. With no pass, an ended one, a broken one, or one for another class or boy, every read and score is refused. The function itself is not written.

## Two made-up schools for the staging test

`tests/fixtures/sols-cards-two-schools.cjs` is data only: it connects to nothing and holds no password. It lists what to add, what must be empty first, and exactly what to remove afterwards, including everything the tool and the lock write for those classes.
It needs four new made-up teacher accounts (three in school A, one in school B) and boys' passcodes made for that run. A teacher's record names one school, so the shared test teachers must not be used. Each account must use the address in the fixture: a teacher can open his invitation only with that address.

## Tests

- **L** `tests/sols-cards-lock.test.mjs`: the lock lists and the tiles. **P** `tests/sols-cards-core.test.mjs`, `tests/sols-cards-pages.test.mjs`: logic and page safety.
- **R** `tests/sols-cards-rules-emulator.test.cjs`: the real storage and live code against the proposed rules, joined to each of the site's three rules files.
- **B** `tests/sols-cards-browser-check.mjs`: real browsers on one computer. Sign-in, gate and lock are stand-ins there.
- **G** `e2e/arcade-closed-all-tools.spec.ts` (GitHub): a boy's real sign-in and the real gate, with emulators.

## Security test matrix (made-up people only)

| Who | Tries | Must happen | Tests |
|---|---|---|---|
| Boy | opens the page before his teacher opened it | closed | L G |
| Boy | his teacher opens it, then closes it | opens and shuts, SOLS Shoroshim stays closed | L G |
| Boy | another class's teacher opened it | still closed | L |
| Boy | uses a set given to his class | allowed | R B |
| Boy of another class, or of another school | a set by its known id | no | R (B: other class) |
| Boy who left the class, or whose sign-in names another class | class sets, live game, results | no | R (B: wrong class) |
| Boy | teachers' library, private sets, making a set | no | R |
| Boy | the teacher page | refused | B |
| Boy | another boy's results, or false or lowered results | no | R |
| Teacher | sets and results of their own class | allowed | R B |
| Teacher, same school | a colleague's private set, or changing a shared one | no, only the shared copy can be read and copied | R (B: reading) |
| Teacher | a class not theirs, closed, without a school, or of another school | no | R |
| Teacher of another school | library, class sets, results, live game | no | R (B: library) |
| Two made-up schools together | each other's library, class sets, results; then removing the test data | no; nothing else in the database changes | R |
| Teacher with no school, switched off, or a stolen or withdrawn invitation | anything | no | R (B: no school) |
| Principal | making sets | no | R B |
| Admin | a teacher's private set | no | R |
| Signed out | a private set | no | R |
| Boy in SOLS Live | joining as another boy, choosing a name, answering twice, late, for others, or a tile he was not dealt | no | R |
| Boy in SOLS Live | reading others' answers or changing the score | no | R |
| Boy removed from the game or the class | coming back | no | R |
| Boy or host | loses the connection or refreshes | the game goes on | R B |
| Second teacher of the class | taking over a running game | only after 10 minutes with no host | R |
| Anyone | other places in the database, unknown fields, too much text, HTML in a card | no, or shown as plain text | R B |
| Any page | AI, outside addresses, points | none | P B |

**Only staging can show:** the real teacher sign-in, a real boy using sets behind the real lock, switching classes, and the finished rules on a real server.
