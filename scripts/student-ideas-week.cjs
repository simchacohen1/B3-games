#!/usr/bin/env node
'use strict';
// RETIRED (#1588). This printed a week of boys' ideas without their names, but with every word they typed, the class, the date and
// the page title, so a name, an email or a pasted command could reach the AI that wrote the Sunday summary.
// The file stays, and refuses, because the scheduled task fetches it by this name: it then stops and tells the owner.
// The replacement is scripts/feedback-ai-export.cjs; the plan is in docs/FEEDBACK-AI-REVIEW.md.
const MESSAGE = 'NOT READ: this summary was switched off because it could pass on names and private words. Nothing was read. See docs/FEEDBACK-AI-REVIEW.md.';
module.exports = { MESSAGE };
if (require.main === module) { console.error(MESSAGE); process.exit(1); }
