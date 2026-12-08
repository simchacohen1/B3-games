/* Shorashim revamp: short rounds and which game each question is played as (pure, no DOM, no Firebase).
   A round is ROUND_SIZE questions, each played as a DIFFERENT game (while there are enough games), then a finish screen.
   The engine decides which word comes next and which kind of question (its "activity"); here that is turned into a game:
     heb_to_meaning  Hebrew shown, pick the meaning          multiple choice, word race, true or false
     meaning_to_heb  English meaning shown (with Hear it), pick the Hebrew   multiple choice, target shoot, whack-a-word, catch the falling word, word race
     odd_one_out     look-alike words, pick the right one      odd one out
     match           pairs of words                            match, memory flip
     shoresh         the root inside a real word               find the shoresh, spot the words
   Two quiet games never change mastery, only give effort points: flashcards (flip the card, decorate it) and tracing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimRounds = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const ROUND_SIZE = 9;   // 8 to 10 questions; one round is a few minutes

  /* every game: where it comes from, and which engine activity it counts as. `unlock` = points needed (0 = always there). */
  const GAMES = Object.freeze({
    mc:         { name: 'Multiple choice', icon: '🅰️', from: 'live', unlock: 0 },
    mc2:        { name: 'Pick the Hebrew', icon: '🔤', from: 'live', unlock: 0 },
    odd:        { name: 'Odd one out', icon: '🧐', from: 'new', unlock: 0 },
    match:      { name: 'Match', icon: '🔗', from: 'live', unlock: 0 },
    shoot:      { name: 'Target shoot', icon: '🎯', from: 'live', unlock: 0 },
    whack:      { name: 'Whack-a-word', icon: '🔨', from: 'live', unlock: 0 },
    race:       { name: 'Word race', icon: '🏎️', from: 'live', unlock: 0 },
    findshoresh:{ name: 'Find the shoresh', icon: '🔍', from: 'live', unlock: 0 },
    spotwords:  { name: 'Spot the words', icon: '🔎', from: 'live', unlock: 0 },
    flash:      { name: 'Flashcard', icon: '🃏', from: 'live', unlock: 0, effort: true },
    trace:      { name: 'Tracing', icon: '✍️', from: 'live', unlock: 0, effort: true },
    memory:     { name: 'Memory flip', icon: '🧠', from: 'new', unlock: 60 },
    catch:      { name: 'Catch the falling word', icon: '🪂', from: 'new', unlock: 120 },
    truefalse:  { name: 'True or false', icon: '✅', from: 'new', unlock: 200 },
  });
  const GAME_FOR = Object.freeze({
    heb_to_meaning: ['mc', 'race', 'truefalse'],
    meaning_to_heb: ['mc2', 'shoot', 'whack', 'catch', 'race'],
    odd_one_out: ['odd'],
    match: ['match', 'memory'],
    shoresh: ['findshoresh', 'spotwords'],
  });
  /* the engine activity a game counts as (effort games count as none) */
  const ACTIVITY_OF = Object.freeze({ mc: 'heb_to_meaning', truefalse: 'heb_to_meaning', mc2: 'meaning_to_heb', shoot: 'meaning_to_heb', whack: 'meaning_to_heb', catch: 'meaning_to_heb', odd: 'odd_one_out', match: 'match', memory: 'match', findshoresh: 'shoresh', spotwords: 'shoresh' });
  /* race is played in either direction */
  const raceActivity = activity => (activity === 'meaning_to_heb' ? 'meaning_to_heb' : 'heb_to_meaning');

  const available = (game, total) => total >= GAMES[game].unlock;

  /* Which game for this question. o = { activity, used: [games already played this round], total: his points, hasRoot, rand } */
  function chooseGame(o) {
    const rand = o.rand || Math.random, used = o.used || [];
    let cands = (GAME_FOR[o.activity] || GAME_FOR.heb_to_meaning).filter(g => available(g, o.total || 0));
    if (o.activity === 'shoresh' && !o.hasRoot) cands = [];
    if (!cands.length) cands = GAME_FOR.heb_to_meaning.filter(g => available(g, o.total || 0));
    const fresh = cands.filter(g => !used.includes(g));
    const notLast = cands.filter(g => g !== used[used.length - 1]);
    const list = fresh.length ? fresh : (notLast.length ? notLast : cands);
    return list[Math.floor(rand() * list.length)];
  }
  /* Where the quiet effort games (flashcard, tracing) go: at most one each per round, never on a review or a word he just missed, about one round in two. */
  function effortGame(o) {
    const rand = o.rand || Math.random, used = o.used || [];
    if (o.reason !== 'learn' || o.position < 2 || o.position > o.size - 2 || rand() > 0.5) return null;
    const left = ['flash', 'trace'].filter(g => !used.includes(g));
    return left.length ? left[Math.floor(rand() * left.length)] : null;
  }

  /* 1 to 3 stars from how many of the round's questions were right */
  function stars(right, asked) { if (!asked) return 1; const r = right / asked; return r >= 0.9 ? 3 : (r >= 0.6 ? 2 : 1); }
  const starText = n => '⭐'.repeat(n) + '☆'.repeat(3 - n);
  const newWordsText = n => (n ? n + ' new ' + (n === 1 ? 'word' : 'words') + ' learned!' : '');

  return { ROUND_SIZE, GAMES, GAME_FOR, ACTIVITY_OF, raceActivity, available, chooseGame, effortGame, stars, starText, newWordsText };
});
