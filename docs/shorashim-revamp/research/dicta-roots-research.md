# Dicta / Chumash per-word roots research (2026-12-04)

VERIFIED (I ran it): POST https://nakdan-5-1.loadbalancer.dicta.org.il/api, task=nakdan, addmorph=true, no key, on "ויאמר אלהים יהי אור".
- Returns per word a list of OPTIONS each with "lex" (lemma), "morph" (opaque bitmask), flag fTanakh. No single answer, no "shoresh" field.
- ויאמר -> lex אמר (fine). אלהים -> lex אֱלוֹהִים / אֱלוֹהַּ / אֱלֹהִים / אֶלְהֵם->"להי" (nouns return noun lemma, not a root).
- יהי -> top option lex "היי", others "הוי", and "היה" only on the fTanakh-flagged option. So the top-ranked answer was WRONG for Chumash; correct root only appears if you filter on fTanakh.
- אור -> lex אוֹר / אור (noun/verb ambiguity).
Conclusion: usable as a candidate generator, not a ready root-per-word source.

DOCS-ONLY CLAIMS (not verified by me):
- dicta-il/dictabert-joint: lemma + POS + morph + dependency + NER; CC BY 4.0; no accuracy on the HF page; training data (modern vs biblical) not stated on page (paper arXiv 2403.06970 not read in full).
- dicta-il/dictabert-morph: POS/morph only, NO lemma. CC BY 4.0.
- dicta-il/dictabert-lex: lemmatizer; CC BY 4.0, but use_lexicon mode depends on wordlist data CC BY-NC 4.0; page says free commercial licence for small initiatives via contact email. Page's own dev-set numbers show lexicon mode right 113 / wrong 75 / both wrong 18 of 206 disagreements: i.e. lemma errors are routine. Also outputs lemmas, not 3-letter roots.
- Dicta's GitHub org (Dicta-Israel-Center-for-Text-Analysis): no Tanakh morphology dataset listed. I found no Dicta Tanakh root/lemma dataset.
- Dicta's public nakdan API: no published terms/rate limits found; no key needed in my call. Don't rely on it for production; for a one-off offline batch, run the CC BY models locally instead.

SEFARIA
- https://www.sefaria.org/api/words/אמר worked: returns lexicon entries (Klein Dictionary, BDB, Jastrow etc.). It is dictionary lookup by form, not a tagged per-word index of Chumash. Klein is Jewish-authored (Ernest Klein, modern etymological); BDB is Christian-origin scholarship.
- Sefaria's lexicon has WordForm objects linking forms to headwords, but not a complete per-word Chumash tagging; a third-party project compiled only verb forms. Sefaria credits Dicta only for Hebrew search.
- Roots module on AlHaTorah (mg.alhatorah.org/Roots_Module.html): history of root theory with a few example words; no per-word root index; no stated licence.
- Mechon Mamre / Even-Shoshan / Bar-Ilan Responsa: I found no downloadable per-word root dataset from these (Even-Shoshan is a printed/commercial concordance; not licensable by me to verify). Not verified either way.

HONEST ANSWER: No Jewish source I could find gives a verifiable, licensable, per-word root for all of Chumash as a dataset. The only complete machine-readable per-word lemma/morph sets are OSHB/Westminster-type (Christian-origin, excluded per instruction).

ERROR RISK: weak roots (ל"ה, פ"נ, ע"ו, פ"י e.g. יהי), nouns (Dicta gives noun lemma, not shoresh), segolates/derived nouns, proper names, forms ambiguous between roots (אור noun vs verb; ידע/נדע), prefixes/suffix pronouns, and DictaBERT is general Hebrew so Chumash accuracy unproven.

RECOMMENDATION: (c) include Perakim only with a human-checked root list per perek (or leave out of v1). Do NOT promise "every word in every perek" automatically.
Minimal pre-build test:
1. Pull Chumash text (Sefaria/Mechon Mamre) 187 perakim; run dictabert-joint/lex locally (CC BY 4.0, no API) or nakdan restricted to fTanakh options.
2. Count unique words; flag words with [BLANK], multiple candidate lemmas, lemma length != 3, noun lemmas, names.
3. Compare to repo shorashim/shoresh-bank.js 372 roots: coverage of those roots and agreement rate.
4. Random sample audit (e.g. 100 words per sefer) by a teacher; need >=98% right, else human review of every perek's list before it goes live.
5. Decide licence: CC BY needs attribution; confirm commercial/NC terms with Dicta if any lexicon mode used.

URLS
https://huggingface.co/dicta-il/dictabert-joint
https://huggingface.co/dicta-il/dictabert-morph
https://huggingface.co/dicta-il/dictabert-lex
https://arxiv.org/abs/2403.06970
https://github.com/Dicta-Israel-Center-for-Text-Analysis
https://nakdan-5-1.loadbalancer.dicta.org.il/api (live call)
https://www.sefaria.org/api/words/%D7%90%D7%9E%D7%A8 (live call)
https://mg.alhatorah.org/Roots_Module.html
https://developers.sefaria.org/docs/lexicon-docs (search snippet only)
https://www.sefaria.org.il/dicta-thanks (search snippet only)
