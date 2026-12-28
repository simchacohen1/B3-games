# Sefer HaMitzvos content review — 2026-10-20

All 248 positive and 365 negative references have an original concise English classroom description in `descriptions.js` and an explicit vocabulary selection in `../word-bank/sefer-vocabulary-catalog.js`. These are explanations of individual mitzvos, not complete practical halachic rulings. Court penalties refer only to a properly authorized Torah court and its required procedures.

## Primary sources reviewed

- Rambam, Sefer HaMitzvot, Hebrew: https://www.sefaria.org/Sefer_HaMitzvot ; full positive and negative sections retrieved through the Sefaria text API, Hebrew version `Sefer Hamitzvot, Warsaw 1883` (edition metadata supplied by the API).
- Rambam's enumerated mitzvah summaries, Mishneh Torah introduction: https://www.sefaria.org/Mishneh_Torah,_Positive_Mitzvot and https://www.sefaria.org/Mishneh_Torah,_Negative_Mitzvot . Hebrew text used to cross-check each subject and its central terms, not to reassign Sefer HaMitzvos numbering.
- Chabad's Sefer HaMitzvot Digest indexes, the established app numbering: https://www.chabad.org/library/article_cdo/aid/900181/jewish/Positive-Commandments.htm and https://www.chabad.org/library/article_cdo/aid/900433/jewish/Negative-Commandments.htm .
- Explicit edition check: https://www.chabad.org/library/article_cdo/aid/900731/jewish/Negative-Commandment-295.htm and https://www.chabad.org/library/article_cdo/aid/900732/jewish/Negative-Commandment-296.htm . The app continues to use N295 for ransom for an intentional murderer and N296 for ransom replacing exile. Some Hebrew editions reverse these two numbers. P17/P18 and N167/N168/N327–329 likewise follow the existing Sefer HaMitzvos reference table, not a differently ordered Mishneh Torah list.

## Review decisions

- Every reference has an explicit action or prohibition, replacing reliance on ambiguous subject-only picture captions. The authoritative classroom description is displayed immediately above the picture. Existing picture files remain intact; their shorter captions are illustrations rather than the full explanation.
- All 613 vocabulary sets are explicit per reference. No regex, substring, or generic fallback chooses lesson words. Each set has one to three central terms. Existing vocalized spellings are retained where the reviewed term is unchanged. No existing collected words or student records are migrated or deleted.
- Distinguish P247 (rescue from an attacker) from N297 (do not stand by in mortal danger); N265 (pressuring acquisition of another's possession) from N266 (desiring it); P236 (monetary liability for injury) from unrelated family vocabulary; N31–38 (different prohibited practices) from a generic sorcery label.
- City-of-refuge lessons P182, P225 and N296 include the city-of-refuge term; ransom lessons include כופר.
- Numbering, card order, calendar, navigation floor, future-date restrictions and account access are unchanged.

## Understanding questions (issue #1577) — pilot, Dec 27, 2026 – Jan 2, 2027

`understanding-questions.js` holds one hand-written question for each of that week's 14 mitzvos. Each right answer was compared with the Hebrew text of Rambam, Sefer HaMitzvos (Sefaria, retrieved Dec 27, 2026) and with `descriptions.js`. **A teacher's review of the wording and halacha is still needed before going live.** Points taken from the text beyond the description:

- P180: only עדים זוממים: two other witnesses say "you were with us somewhere else" (Mishneh Torah, Edus 18:2), after beis din ruled (20:1). Witnesses who only contradict each other are not punished this way, so the question must never say that every false witness is. The money they planned to make him lose is paid by them, divided between them (18:1).
- N195: only the ben sorer u'moreh "under the conditions" of that law, never everyday eating. The story uses stealing from his father, meat and wine, eating greedily, and a bad group (Mishneh Torah, Mamrim 7:1–2). It is a short example, not the full list of conditions; the punishment is left out on purpose for the boys' age.
- P210: honor is giving food and drink (Sifra, quoted there). P211: awe is not sitting in his place (same).
- N319: hitting either the father or the mother.
- P37: a kohen becoming tamei for listed relatives is required, not his choice. N168: the Kohen Gadol not even for father or mother.
- N167: being under one roof is its own prohibition, apart from touching (N168).
- N166: the question says others are burying the neighbor, so that a body with nobody to bury it does not come into question.

To add a week: write entries in the same form after checking each source, then extend `tests/sefer-hamitzvos-understanding.test.cjs`. Mitzvos without an entry show no question.
