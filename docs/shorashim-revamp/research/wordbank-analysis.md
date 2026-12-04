# Shorashim merged word bank: analysis (2026-12-04)

Scripts and data in this folder: extract.js, analyze.js, freq.js, pairs.js; merged.json, vocab-frequency.csv, bank-root-counts.csv,
lookalike-candidates.csv, dupes-vocab.txt, booklet-new.txt, perek-new.txt. VERIFIED = computed from repo data. ESTIMATE = heuristic.

## 0. Where the lists live
- Vocab L1/L2/L3 (231/315/143 = 689): shorashim/chumash-vocab.js and the CSV. VERIFIED.
- Booklet: 180 roots (30 weeks x 6), fronts like "א.כ.ל". VERIFIED.
- "Yud-Ches / Yud-Tes" = Perek 18 / 19 (Bereishis 18, 19). In the repo: Perek 18 = DEFAULT_CATALOG.shorashim in shorashim/app.js (57)
  + PEREK18_FINAL_SHORASHIM in shorashim/teacher.js (13) = 70. Perek 19 = PEREK19_SHORASHIM (84), in app.js and teacher.js.
  The live lists are said to be 108 and 125, so about 38 and 41 words exist ONLY in the Firebase catalog (Firebase is the authority; teachers add words).
  No existing script exports that catalog (scripts/staging-test-class.mjs only creates test classes). NOT accessible to me. Needs a read-only export of
  the catalog from posukPractice/shorashimLearning with staging or owner access. Those ~79 extra words are not in any number below.
- Root mapping: shoresh-bank.js has 372 roots (3 decoy-only). ShorashimBank.rootOfItem maps 426 of 689 vocab words to a root.

## 1. Overlap (VERIFIED unless marked)
Key = consonants only (nikud removed, final letters folded).
- Vocab 689 -> 652 unique consonant keys, 33 collisions. Nearly all are HOMOGRAPHS (different words): אָדָם/אָדֹם, שֵׁם/שָׁם, אֵם/אִם, עֶבֶד/עָבַד,
  דָבָר/דֶבֶר/דַבֵּר, אֲבָל/אֵבֶל. Only ONE true duplicate: אַף (L1 and L2, same word and meaning). Within a level: L1 10 keys, L2 8, L3 2 (homographs).
  So a consonant-only key wrongly merges homographs. The word key must include nikud/id plus English.
- Booklet: 180 unique, no internal dupes. 103 equal a vocab word's consonants; 64 more match through the bank root; 105 by either test; +4 by loose weak-letter match (בוא~בא).
  About 109 already known, about 71 new roots (booklet-new.txt).
- Perek 18+19 (repo part: 154 rows, 153 unique, only dupe בקר = בָּקָר/בֹּקֶר homographs): 99 match a vocab word, 35 match a booklet root; 110 covered exactly/by root,
  +17 loose, only 27 genuinely new (e.g. סְאָה, סֹלֶת, עוּגָה, חָתָן, גׇּפְרִית, קִיטוֹר, כִּבְשָׁן, אֶמֶשׁ, מָחֳרָת). See perek-new.txt.
- Merged (bank root where mapped, else consonant key): 730 entries = 357 bank-rooted + 373 unmapped (74 two-letter, 116 three, 95 four, 82 five+).
  Collapsing weak letters (drop medial ו/י, final ה) gives 629: an over-collapse floor.

## Key: root vs word vs form
ROOT (shoresh, אמר) -> WORD/LEXEME (אָמַר verb, אֹמֶר noun; nikud + English, homographs kept apart) -> FORM (וַיֹּאמֶר, already in shoresh-bank forms).
Bank key = stable lexeme id; each lexeme has root (nullable), level, sources[]. Dedupe lexemes on nikud+English; roots on the bank root id.
Numbers: unique LEXEMES about 750-850 (689 vocab + ~75 new booklet + ~45 new/loose perek + unknown Firebase extras).
Unique ROOTS: ESTIMATE 550-650, central ~600 (730 minus ~74 particles/2-letter minus ~66 four-plus-letter nouns containing a known root).
Guesswork: about 270 vocab words (nouns etc.) have no verified root; 4-5 letter unmapped keys need a human to assign a root.

## 2. Frequency
A full Chumash IS in the repo: weekly-quiz/torah-pointed.json (5 books, 5,846 pesukim, 80,708 tokens; Sefaria "Miqra according to the Masorah", public domain, Jewish source). No lemma tags.
I counted tokens per vocab word (prefixes ו ה ב ל כ מ ש stripped, common suffixes tolerated). ESTIMATE: homographs share counts, short words inflated.
- L1 median 73 occurrences (mean 157, 6 words at 0); L2 median 13 (mean 37, 36 at 0); L3 median 7 (mean 22, 14 at 0).
- Spearman(level, count) = -0.49 (word level), -0.36 (root level, subsequence heuristic that overcounts). Top 100 words by count: 73 from L1, 23 L2, 4 L3.
  So levels are roughly frequency sorted, but order inside a level is alphabetical, and overlap is large (7 L3 words occur 100+ times; 12 L1 words occur 3 or fewer times).
- Booklet weeks are NOT frequency ordered (week vs root count +0.64: later weeks more frequent). Perek words follow the story (median ~32 uses).
Candidate sources:
- OSHB morphhb (hb.openscriptures.org, github openscriptures/morphhb): lemma+morphology CC BY 4.0 (one older page says CC BY-SA 3.0, check LICENSE), text WLC public domain.
  Christian-origin project, NOT Jewish. Allows offline per-lemma counts.
- BYU Frequency Dictionary of the Hebrew Bible (hebrewbible.byu.edu): ranked lemma list on Westminster morphology; licence unclear, sample only; not Jewish.
- Sefaria: open public-domain text (already used here) but I found no lemma tags. Dicta (Israeli) tools can lemmatise; licence and offline use NOT verified.
- No Jewish-school Chumash frequency list or Even-Shoshan data found as freely usable.
Recommendation: do not adopt an outside ranking. Use our own counts from the Masorah text in the repo (Jewish, public domain), matching with the bank's ~1,220 hand-marked forms so counts are per ROOT,
and use them only to sort INSIDE each tier. Keep Vocab 1 -> 2 -> 3 as the coarse order (it already correlates -0.49), then booklet-new, then perek-new. Optional cross-check with OSHB offline (attribution needed).
Re-sorting everything purely by frequency would drop teacher-chosen starter words, so do not.

## 3. Look-alike and same-meaning groups
(a) Method: over 3-letter bank roots flag pairs with one letter differing within a sound class (ח/כ, ק/כ, ט/ת, ס/שׂ, א/ע, ב/פ, ד/ת, ג/ק) or the same letters reordered.
99 candidates in lookalike-candidates.csv, ranked by frequency. A teacher reviews; the quiz shows one root plus look-alikes as decoys.
Ten real pairs: אבה wanted~אהב loved; ירא afraid~יאר river; עבר crossed~ערב guaranteed; עבד worked~אבד lost; שבר broke~בשר flesh; בחר chose~ברח ran away;
משח anointed~משך pulled; מכר sold~מחר tomorrow; ברא created~באר well; ישר straight~יסר punished. (More: שבה captured~שפה lip; ארך length~ערך set up; בקר morning~קבר grave.)
(b) Method: group lexemes sharing a normalized English gloss across different roots (126 groups found automatically); a teacher confirms; store as synonymGroup.
Ten real groups: אָדָם/אִישׁ/אֱנוֹשׁ man; גוֹי/עַם/אֻמָה nation; אֲדָמָה/אֶרֶץ earth/land; נִגֵּד/סִפֵּר tell; קָטֹן/צָעִיר small; עֶבֶד/נַעַר servant;
דֶּרֶךְ/אֹרַח way; צֹאן/כֶּבֶשׂ/עֵדֶר flock/sheep; גֶּשֶׁם/מָטָר rain; בָּרַח/נָס ran away.
More: חָפֵץ/רָצָה/אָבָה wanted; עָנִי/אֶבְיוֹן/דַל/רָשׁ poor; חָזָק/גִבּוֹר/אָדִיר/עָצוּם strong; זָקֵן/יָשָׁן old; בָּרָא/יָצַר created.
Note: אמר/דבר glosses differ (say vs speak) and ראה/הביט does not appear as a pair in the lists, so those need hand grouping.

## 4. Sizing
- ~600 roots (550-650) at 10 per level = about 60 levels (55-65).
- If the unit is the lexeme (~800): about 80 levels.
- Contribution by source (merged keys): vocab-only 436, booklet-only 73, perek-only 44, vocab+perek 72, vocab+booklet 68, all three 35, booklet+perek 2.
- Suggested tiers (ESTIMATE): L1 roots ~14 levels, L2 ~19, L3 ~11, booklet-new ~7, perek-new ~4, remaining noun-only entries fill the rest.
  Verified: bank-mapped vocab words per level = 133 / 186 / 107.
