'use strict';
// Shown / Hidden is one switch for every class an activity is given to: with more than one class the page must say so and ask first.
// Runs the page's own scopeOf / setHidden with a tiny stand-in for the page around them.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const page = fs.readFileSync(path.join(__dirname, '..', 'class-activities/teacher.html'), 'utf8').replace(/\r\n/g, '\n');
const src = page.slice(page.indexOf('  function scopeOf(a) {'), page.indexOf('  function render() {'));
assert.ok(src.includes('function setHidden('));
function open(cls) {
  const sent = [], dialogs = [], focused = [];
  const el = (tag, attrs, text) => { const n = { tag, text: text || '', kids: [], appendChild(k) { n.kids.push(k); } }; return n; };
  const btn = (text, cls, fn) => ({ text, click: fn, focus: () => focused.push(text) });
  const classes = [{ id: 'one', name: 'Fictional One' }, { id: 'two', name: 'Fictional Two' }];
  const w = { classes, view: { cls }, el, btn, className: id => (classes.find(c => c.id === id) || { name: id }).name, closeDlg() { dialogs.closed = true; }, act: b => sent.push(JSON.parse(JSON.stringify(b))),
    dialog: (title, body, buttons) => dialogs.push({ title, body, buttons }) };
  vm.runInNewContext(src + '\nthis.setHidden = setHidden; this.scopeOf = scopeOf;', w);
  const all = n => n.text + n.kids.map(all).join('\n');
  return { w, sent, dialogs, focused, words: () => all(dialogs[0].body), press: t => dialogs[0].buttons.find(b => b.text === t).click() };
}
const back = { focus() {} };

test('one class: still one tap, nothing asked', () => {
  const p = open('one');
  p.w.setHidden({ id: 'x', name: 'Quiz', hidden: false, classIds: ['one'] }, back);
  p.w.setHidden({ id: 'x', name: 'Quiz', hidden: true, classIds: ['one'] }, back);
  assert.equal(p.dialogs.length, 0);
  assert.deepEqual(p.sent, [{ action: 'update', id: 'x', hidden: true }, { action: 'update', id: 'x', hidden: false }]);
});
test('several classes: asks first, names every class; Cancel changes nothing; the button sends the same request as before', () => {
  for (const hidden of [false, true]) {
    const a = { id: 'x', name: 'Quiz', hidden, classIds: ['one', 'two'] }, word = hidden ? 'Show' : 'Hide';
    let p = open('one'); p.w.setHidden(a, back);
    assert.equal(p.sent.length, 0);
    assert.equal(p.dialogs[0].title, word + ' "Quiz" in 2 classes?');
    assert.match(p.words(), /Fictional One[\s\S]*Fictional Two/);
    assert.match(p.words(), /You are looking at Fictional One only/);
    assert.deepEqual(p.focused, ['Cancel'], 'Enter by mistake does not change it');
    p.press('Cancel'); assert.equal(p.sent.length, 0); assert.equal(a.hidden, hidden);
    p = open(''); p.w.setHidden(a, back);
    assert.doesNotMatch(p.words(), /You are looking at/);
    p.press(word + ' in all 2 classes');
    assert.deepEqual(p.sent, [{ action: 'update', id: 'x', hidden: !hidden }]);
  }
});
test('a class that is not in the teacher’s list is counted but not named', () => {
  const p = open('one');
  p.w.setHidden({ id: 'x', name: 'Quiz', hidden: false, classIds: ['one', 'secret-class'] }, back);
  assert.equal(p.sent.length, 0, 'it still changes two classes, so it asks');
  assert.match(p.words(), /Fictional One[\s\S]*1 other class not in your class list/);
  assert.doesNotMatch(p.words(), /secret-class/);
});
test('the card says the scope, also for a screen reader, and the switch always goes through the question', () => {
  assert.match(page, /' in all ' \+ scope\.total \+ ' classes'/);
  assert.match(page, /'aria-label': \(a\.hidden \? 'Show to students' : 'Hide from students'\) \+ forAll/);
  assert.equal(page.match(/hidden: (?:!a\.hidden|hide)/g).length, 1, 'only setHidden sends it');
});
