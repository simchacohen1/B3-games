# Shorashim revamp, small first version (owner, 2026-12-06)

Learning engine plus **Vocab Level 1 only** (231 words, 24 levels of 10). Nothing here is loaded by the live Shorashim tool.

- `engine.js`: the pure learning engine (mastery, mistakes, levels, daily plan, points).
- `bank.json`: built by `node scripts/shorashim-revamp/build-bank.cjs` (do not edit by hand; a test checks it).
- Data goes to its own node `shorashimPath` (rules: separate HIGH RISK PR #1227, not deployed).

**On hold** (kept whole on branch `claude/shorashim-revamp-stage-1-full`): prefix/suffix forms, Booklet + Perek 18/19 merge
(`SHORASHIM_BANK_SCOPE=full` still builds the 764-word bank), carry-over of old progress (`migrate.js`), the owner sample doc.
