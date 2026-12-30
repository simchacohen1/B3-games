# SOLS Cards (#1658)

Card sets a teacher makes (typed, pasted, or picked from a text), with Flashcards, Multiple choice, Matching and SOLS Live (teams, run from the
teacher's page). A separate tool: SOLS Shoroshim, Shas Milim and Shorashim are not changed. Their word lists are only read, to fill in translations, and Shorashim's approved pictures are only shown.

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

- The lock closes the page, as for every tool; the rules do not know about it. See "Candidate: the lock on direct reads".
- A boy who has the set can study it, so in SOLS Live he may already know the answers.
- Every class needs its school set in Owner Admin, or it is not offered.

## Candidate: the lock on direct reads (tests only: NOT a function, NOT in the proposed rules)

Today a boy could still read his own class's sets straight from the database while the tool is closed. He can never read another class's.
Rules cannot work out the lock themselves: it depends on New York time, class times, days off, all of a boy's classes and his daily minutes.

**The design:** the server writes a short pass, `solsCards/<ws>/passes/<class>/<boy>`, only while the existing lock code says the tool is open for him. No person may read or write passes. Compared, for a class of 25:

| | A. 5-minute pass | B. 30 or 60 seconds, time only | C. 60 seconds, void on close (recommended) |
|---|---|---|---|
| Direct read after the teacher closes | up to 5 minutes | up to 30 or 60 seconds | refused at once |
| Live game after the teacher closes | goes on until the page closes | goes on until the page closes | stops at once: the boy is cut off and the host cannot publish |
| Closing by the clock (the bell) | pass ends then; an open live game goes on | the same | pass ends then; the host cannot publish |
| Server calls a minute | about 6 | about 70 or 35 | about 35, and one more each when the lock changes |

**How C voids a pass at once.** The pass also holds a copy of the small lock values the server saw, read before it decides. The rules compare each one with the value now; if any differs, the pass is void. The database makes this comparison itself: nobody gets to read anything new, and there is no new listener and no second function.
The 14 values: the newest line of the class's lock log (`oneLock/<class>/log/0/at`, which open now, close now, end and plan saves all write; `changed` is written only by plan saves, so it is not enough) and the one-lock switch; the tool's open, closed, allow-now and class-default values; Lock Games; the class's lock choice, timed unlock and site switch; the B3 class choice; the emergency lock; and the tool's own lock and override.

**No live updates after the lock.** Everything a boy sees in a live game is written by the host teacher's page. The same check, on a pass for the host, goes on the one rule that publishes the game. So with the tool closed nothing new can be published, even to a page already listening. Ending a game is always allowed. The rest of a teacher's page (sets, library, results) works as before.

**Where it is now.** `tests/fixtures/sols-cards-pass-candidate.cjs`, used only by the emulator tests. It asks the site's real lock code, for the lock of today and for the new one. Nothing deploys it.

**Size of the change, if approved later:** one new function, `solsCardsPass` (a 13th besides the 12 above); one added "and" on the boys' 9 rules and on the host's publish rule. It can only refuse more. The tool's rules text grows from 58 to 89 KB (compact), so the total size must be checked before staging. No lock file and no existing function changes. The real function must also check who is asking (sign-in, class, role), which the candidate leaves out.

**Renewal and cost.** During a live game a page asks every 45 seconds. In practice it asks only when it is about to read or save and its pass is nearly over, because the cards are already on the page. If asking fails, everything stays closed.
For 25 boys and the host in a 45-minute live lesson: about 1,560 calls, each with 24 to 26 small reads (measured) and one write. Practice alone needs far fewer. Prices were not looked up.

**What can still take up to 60 seconds.** Each was tested on the emulator unless it says otherwise: the old pass works until it ends, never longer, and no new one is given.

| Change | Until it counts |
|---|---|
| The school-wide default is changed | up to 60 seconds |
| Daily minutes are set lower, for the class or the school | up to 60 seconds |
| A boy's daily minutes run out, or extra minutes are taken back | up to 60 seconds |
| A boy's own switch is turned off | up to 60 seconds |
| A boy's other class starts to decide (new lock) | up to 60 seconds |
| Class times are edited, or a game group is changed on the new lock (not tested separately) | up to 60 seconds |
| A tool is switched off in the older site settings (the candidate does not ask about this one yet) | not covered |

**What counts at once:** every close by the class's teacher, the emergency lock, turning the new lock on or off, and leaving the class. A close in the very moment a pass is made also voids it. The bell and timers: the pass ends with them.
Also: any change on the new lock page, even for another tool, voids the class's passes, and each page asks again. What a boy has already seen cannot be taken back.

**Tried on the emulator only.** The real server must still be shown to do the same on staging, above all that it cuts off a page that is listening.

## Words with the same letters and different vowels

Dot's direction of 30 December 2026, built and tested:

- **Filling in a translation** looks for the exact vowels first. Two spellings are equal only when they are two ways to store the same letters and vowels; dagesh and the dot of shin and sin count.
- **Only then by letters**, and only when one meaning is possible. If the vowels differ, it is marked "Please check". More than one meaning: nothing is filled in, and the teacher chooses on the card. The two Shas Milim lists sometimes explain the same word differently; that is a choice too.
- **Picking from a text:** a word with the same letters as a card and other vowels gets a dotted frame. Tapping it adds its own card. "Add every new word" leaves these for the teacher and says how many. Both cards stay, each with a small ≈ mark.
- **Games** use both. A card with no vowels that could be either one is left out of the games.

A word at the end of a pasuk (שָׁמָיִם) also counts as other vowels, because vowels alone cannot tell it from another word. So it gets the dotted frame, and the teacher decides.

## Help with the English

- **Speaker:** beside every English word in the games. It speaks only when pressed. It is the site's own voice (`shared/natural-voice.js`, as in Shorashim), and Hebrew is never sent. **To know:** pressing it sends that English text to the site's existing live voice function, also from a staging or preview page. A text it has not read before counts against the school's monthly speech allowance.
- **Pictures:** only one the owner approved in Shorashim, and only when both the Hebrew and the English of the card are that very word, with one picture for that English. In multiple choice every answer has a picture or none has. SOLS Live shows none, because a boy's page there gets only the English of his answers. Pictures are only read, under the existing rule.

## Two made-up schools for the staging test

`tests/fixtures/sols-cards-two-schools.cjs` is data only: it connects to nothing and holds no password. It lists what to add, what must be empty first, and exactly what to remove afterwards, including everything the tool and the lock write for those classes.
It needs four new made-up teacher accounts (three in school A, one in school B) and boys' passcodes made for that run. A teacher's record names one school, so the shared test teachers must not be used. Each account must use the address in the fixture: a teacher can open his invitation only with that address.

## Tests

- **L** `tests/sols-cards-lock.test.mjs`: the lock lists and the tiles. **P** `tests/sols-cards-core.test.mjs`, `tests/sols-cards-pages.test.mjs`: logic and page safety.
- **R** `tests/sols-cards-rules-emulator.test.cjs`: the real storage and live code against the proposed rules, joined to each of the site's three rules files. The second half tests the 60-second candidate.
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
