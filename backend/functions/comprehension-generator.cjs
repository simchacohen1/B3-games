'use strict';
// Writes (and independently checks) the Chumash Chidon questions for one posuk. Used by generateComprehensionQuestions
// (index.js, the first set for a posuk) and by the teacher tools (chumash-question-sets.js).
const { resolveAnswerWordSets } = require('./question-answer-spans.cjs');

const FRUM_BIBLICAL_NAME_PRONUNCIATIONS = {
  "Adam": "Odom",
  "Eve": "Chava",
  "Cain": "Kayin",
  "Abel": "Hevel",
  "Seth": "Sheis",
  "Enoch": "Chanoch",
  "Methuselah": "Mesushelach",
  "Noah": "Noach",
  "Shem": "Shem",
  "Ham": "Chom",
  "Japheth": "Yefes",
  "Nimrod": "Nimrod",
  "Terah": "Terach",
  "Abraham (Abram)": "Avrohom (Avrom)",
  "Abraham": "Avrohom",
  "Abram": "Avrom",
  "Sarah (Sarai)": "Sora (Sorai)",
  "Sarah": "Sora",
  "Sarai": "Sorai",
  "Lot": "Lot",
  "Hagar": "Hogor",
  "Ishmael": "Yishmoel",
  "Isaac": "Yitzchok",
  "Rebecca": "Rivka",
  "Abimelech": "Avimelech",
  "Eliezer": "Eliezer",
  "Laban": "Lovan",
  "Esau": "Eisov",
  "Jacob": "Yaakov",
  "Leah": "Leah",
  "Rachel": "Rochel",
  "Bilhah": "Bilha",
  "Zilpah": "Zilpa",
  "Reuben": "Reuven",
  "Simeon": "Shimon",
  "Levi": "Levi",
  "Judah": "Yehuda",
  "Dan": "Dan",
  "Naphtali": "Naftoli",
  "Gad": "Gad",
  "Asher": "Osher",
  "Issachar": "Yissochor",
  "Zebulun": "Zevulun",
  "Dinah": "Dina",
  "Benjamin": "Binyomin",
  "Joseph": "Yosef",
  "Tamar": "Tomor",
  "Perez": "Peretz",
  "Zerah": "Zerach",
  "Potiphar": "Potifar",
  "Asenath": "Osnas",
  "Pharaoh": "Paro",
  "Manasseh": "Menashe",
  "Ephraim": "Efrayim"
};

function applyFrumBiblicalNames(text) {
  let out = String(text || "");
  const entries = Object.entries(FRUM_BIBLICAL_NAME_PRONUNCIATIONS)
    .sort((a, b) => b[0].length - a[0].length);
  for (const [englishName, frumName] of entries) {
    const escaped = englishName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp("\\b" + escaped + "\\b", "gi"), frumName);
  }
  return out;
}

/* Generates (and independently reviews) one posuk's comprehension questions.
   Returns { status, body } instead of writing to res so both the student-facing
   generateComprehensionQuestions and the teacher-only
   regenerateComprehensionQuestions can use it. */
// opts: { apiKey, reference(perek, from, to, sefer) (optional), avoidQuestions: [question text] (optional, for "Redo this question"), fetch (tests) }
async function generateComprehensionItems(body, opts) {
  const { apiKey, reference, avoidQuestions = [], fetch = globalThis.fetch } = opts || {};
  const { posukText, posukTranslation, perekNum, posukNum } = body || {};
  const questionLimit = Math.max(1, Math.min(20, Number((body || {}).questionLimit) || 5));
  let classroomReferenceTranslation = (body || {}).classroomReferenceTranslation || '';
  if (reference && !String(classroomReferenceTranslation).trim() && perekNum && posukNum) {
    classroomReferenceTranslation = reference(perekNum, posukNum, posukNum, (body || {}).sefer);
  }
  if (!posukTranslation || !String(posukTranslation).trim()) {
    return { status: 400, body: { error: "posukTranslation is required" } };
  }

  const systemPrompt = `You create oral comprehension questions for a 3rd-grade Chumash student.

SOURCE RULE: The accepted English translation is the main meaning anchor. A Torah Umesorah classroom-reference translation may also be supplied as a second child-friendly reference. Use both when present. Do not require exact wording from either source, and do not treat one published phrasing as the only possible correct English. Every generated fact must be supported by the supplied references and must not conflict with them. Do not add Midrash, outside background, motives, identities, reasons, or explanations that are not stated in the supplied references. The Hebrew may be shown only as reference; never use it to introduce an interpretation absent from the supplied English references.

GOAL: cover essentially EVERY explicit, independently testable detail in the posuk. Before writing questions, silently break the translation into atomic facts. Look for: speaker, listener/addressee, person, action, object, possession/relationship, description, number/amount, place, direction, position, time, sequence, quotation/request/command/promise, comparison, condition, and an explicit reason ONLY when the translation itself states the reason.

QUESTION RULES:
- Write one short, concrete question for each meaningful atomic fact that a careful 3rd grader could answer from this posuk.
- Questions should be answerable in a few words or one short sentence.
- Include dialogue attribution when the translation makes it explicit: who spoke, to whom, what was asked/said/commanded/promised.
- Do not ask interpretive “why” questions unless the verse explicitly gives a reason. If it does, asking for that stated reason is encouraged.
- Do not create trivia from grammar/function words that are not meaningful comprehension details.
- Avoid duplicates: two questions must not test the same fact merely with different wording.
- Avoid answer leakage inside the question. Do not state the answer while asking for it.
- Preserve ambiguity in the accepted translation. Do not resolve an unclear pronoun/name from outside knowledge.
- Use simple, natural English suitable for an 8-year-old.
- For Biblical proper names in the QUESTION and EXPECTED ANSWER, use the Frum/Ashkenazi classroom pronunciation spelling supplied by the application (for example Adam → Odom). Do not change ordinary English words. “Hashem” is acceptable for a Divine name.

ANSWER-FIRST DESIGN (REQUIRED): Build each question from its answer evidence, never the other way around.
1. Read the Hebrew verse as tokens split on whitespace. Choose a short, meaningful, contiguous phrase of exact Hebrew tokens that is directly supported by the accepted English translation (and classroom-reference translation when present). This phrase is the answer evidence. Do not begin by trying to fit a prewritten question.
2. Write a short child-friendly English question whose answer is clearly and fully expressed by that exact Hebrew phrase. A person who knows the translation should be able to see why the selected phrase answers the question. The phrase must not merely share a topic with the question.
3. Set expectedAnswer to a concise English meaning of that selected phrase, consistent with the accepted translation. Set answerHebrewPhrases to an array containing the exact Hebrew answer phrase copied from the supplied verse. Do NOT count tokens or return word indexes: application code locates the phrase. Keep the phrase contiguous and preserve whole whitespace-delimited tokens, including maqaf-attached words. Include a second phrase only if it also clearly answers the same question.
4. Number questions require special care: ask about a number only when the selected answer phrase itself clearly states that quantity or an unmistakable equivalent. When a quantity is not explicit, ask a question the selected words do answer instead. Never borrow a nearby number that answers a different fact.
5. Omit any answer phrase/question pair that a reasonable independent reader could not verify from the supplied translation and verse. Prefer fewer clear questions over exhaustive but arguable ones.

OUTPUT: Return ONLY JSON, no markdown or commentary:
{"items":[{"sourceFact":"one explicit fact from the accepted translation","question":"child-friendly question","expectedAnswer":"short direct answer supported by that fact","answerHebrewPhrases":["exact Hebrew answer phrase copied from the verse"]}]}

QUALITY CHECK BEFORE RETURNING: For every item, inspect the exact Hebrew phrases in answerHebrewPhrases first. Confirm they form a contiguous phrase, confirm expectedAnswer translates that phrase, and confirm the question is plainly answered by that phrase. If any link in this chain is uncertain, omit the item. Remove duplicates; never invent a reason or identity.`;

  const userPrompt = `Perek: ${perekNum || ""}, Posuk: ${posukNum || ""}\nAccepted English translation: "${String(posukTranslation).trim()}"${classroomReferenceTranslation && String(classroomReferenceTranslation).trim() ? `\nTorah Umesorah classroom-reference translation: "${classroomReferenceTranslation.trim()}"` : ""}${posukText ? `\nHebrew for reference only: ${String(posukText).trim()}` : ""}\nGenerate up to ${questionLimit} clear question-and-answer pairs.${avoidQuestions.length ? `\nThe class already has the questions below. Do not repeat or reword any of them, and test a different fact wherever the posuk allows it:\n${avoidQuestions.map(q => "- " + String(q)).join("\n")}` : ""}`;

  try {
    let response = null;
    let lastApiError = "";
    for (let apiAttempt = 0; apiAttempt < 2; apiAttempt++) {
      response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 3500,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
          output_config: {
            format: {
              type: "json_schema",
              schema: {
                type: "object",
                properties: {
                  items: {
                    type: "array",
                    minItems: 0,
                    items: {
                      type: "object",
                      properties: {
                        sourceFact: { type: "string" },
                        question: { type: "string" },
                        expectedAnswer: { type: "string" },
                        answerHebrewPhrases: {
                          type: "array", minItems: 1,
                          items: { type: "string" }
                        }
                      },
                      required: ["sourceFact", "question", "expectedAnswer", "answerHebrewPhrases"],
                      additionalProperties: false
                    }
                  }
                },
                required: ["items"],
                additionalProperties: false
              }
            }
          }
        }),
      });
      if (response.ok) break;
      lastApiError = await response.text();
      if (![429, 500, 502, 503, 529].includes(response.status) || apiAttempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 750 * (apiAttempt + 1)));
    }
    if (!response.ok) {
      const errText = lastApiError || await response.text();
      console.error("Anthropic question-generation error:", response.status, errText);
      return { status: 502, body: { error: "Question generation service error" } };
    }

    const data = await response.json();
    const textBlock = (data.content || []).find((b) => b.type === "text");
    let parsed;
    try {
      let cleaned = (textBlock?.text || "").replace(/```json|```/g, "").trim();
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) cleaned = match[0];
      parsed = JSON.parse(cleaned);
    } catch (err) {
      console.error("Could not parse generated questions:", textBlock?.text);
      return { status: 502, body: { error: "Could not parse generated questions" } };
    }

    // Independently audit the question/evidence/key chain. The generator's
    // own confidence is not evidence that its selected Hebrew words answer
    // its question. A separate model pass must approve each exact span.
    const candidates = (Array.isArray(parsed.items) ? parsed.items : [])
      .map(item => ({ ...item, answerWordSets: resolveAnswerWordSets(posukText, item?.answerHebrewPhrases) }))
      .filter(item => item.answerWordSets.length);
    let approvedIndices = [];
    if (candidates.length) {
      const reviewResponse = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 1200,
          system: `You are an independent reviewer for a Hebrew verse comprehension activity. Review every candidate skeptically. Approve a candidate only if (1) its exact listed Hebrew tokens form a contiguous span in the supplied verse, (2) the span's meaning is directly supported by the accepted English translation, and (3) a reasonable independent reader would agree that those exact words clearly answer the question. Reject ambiguous, misleading, overbroad, under-specified, wrong-number, wrong-speaker, or merely topical matches. Do not repair candidates. Return only the zero-based candidate indexes that pass all three checks; an empty list is valid.`,
          messages: [{ role: "user", content: JSON.stringify({
            posukText: String(posukText || "").trim(),
            acceptedTranslation: String(posukTranslation).trim(),
            classroomReferenceTranslation: String(classroomReferenceTranslation || "").trim(),
            candidates: candidates.map((item, index) => ({
              index,
              question: String(item?.question || ""),
              expectedAnswer: String(item?.expectedAnswer || ""),
              sourceFact: String(item?.sourceFact || ""),
              answerHebrewPhrases: item?.answerHebrewPhrases,
              resolvedHebrewAnswers: item.answerWordSets.map(set => set.map(i => String(posukText).trim().split(/\s+/)[i]).join(' ')),
              answerWordSets: item?.answerWordSets,
            })),
          }) }],
          output_config: {
            format: {
              type: "json_schema",
              schema: {
                type: "object",
                properties: { approvedIndices: { type: "array", items: { type: "integer" } } },
                required: ["approvedIndices"],
                additionalProperties: false,
              },
            },
          },
        }),
      });
      if (!reviewResponse.ok) {
        console.error("Independent question review failed:", reviewResponse.status, await reviewResponse.text());
        return { status: 502, body: { error: "Could not verify generated questions" } };
      }
      const reviewData = await reviewResponse.json();
      const reviewText = (reviewData.content || []).find((block) => block.type === "text")?.text || "";
      try {
        approvedIndices = JSON.parse(reviewText.replace(/```json|```/g, "").trim()).approvedIndices || [];
      } catch (err) {
        console.error("Could not parse independent question review:", reviewText);
        return { status: 502, body: { error: "Could not verify generated questions" } };
      }
    }

    const seen = new Set();
    const approved = new Set(approvedIndices.map(Number).filter((index) => Number.isInteger(index) && index >= 0 && index < candidates.length));
    const items = candidates
      .filter((_, index) => approved.has(index))
      .map((item) => ({
        sourceFact: String(item?.sourceFact || "").trim(),
        question: applyFrumBiblicalNames(String(item?.question || "").trim()),
        expectedAnswer: applyFrumBiblicalNames(String(item?.expectedAnswer || "").trim()),
        answerHebrewPhrases: item.answerHebrewPhrases,
        answerWordSets: Array.isArray(item?.answerWordSets)
          ? item.answerWordSets.map((set) => Array.isArray(set) ? [...new Set(set.map(Number).filter(Number.isInteger))].sort((a, b) => a - b) : []).filter((set) => set.length).slice(0, 3)
          : [],
      }))
      .filter((item) => item.question && item.expectedAnswer && item.sourceFact && item.answerWordSets.length &&
        item.answerWordSets.every((set) =>
          set.every((index, position) => index >= 0 && index < String(posukText || '').trim().split(/\s+/).filter(Boolean).length &&
            (position === 0 || index === set[position - 1] + 1))))
      .filter((item) => {
        const key = item.question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, questionLimit);

    if(!items.length){
      return { status: 422, body: { error: "No verified questions were produced. Please retry." } };
    }
    return { status: 200, body: { items } };
  } catch (err) {
    console.error("generateComprehensionQuestions error:", err);
    return { status: 500, body: { error: "Something went wrong generating questions." } };
  }
}

module.exports = { generateComprehensionItems, applyFrumBiblicalNames };
