'use strict';
// Builds the PROPOSED database rules of SOLS Cards (#1658): security/proposed/sols-cards.rules.json.
// PROPOSAL ONLY. Nothing deploys that file, and it is not part of firebase-rules.json, the hardened file or the staging file.
// The expressions are put together here from a few named parts, because the finished JSON is too long to review by eye.
//   node scripts/build-sols-cards-rules.cjs            writes the file
//   node scripts/build-sols-cards-rules.cjs --check    exit 1 when the file is out of date
const fs = require('node:fs'), path = require('node:path');
const OUT = path.join(__dirname, '..', 'security', 'proposed', 'sols-cards.rules.json');

const W = "'b3Games/workspaces/' + $workspaceId + ";
const at = (rest) => `root.child(${rest})`;
const TEACHER = `${W}'/teachers/' + auth.uid`;
const teacher = (k) => at(`${TEACHER} + '/${k}'`);
const invite = (k) => at(`${W}'/teacherInvites/' + ${teacher('inviteId')}.val() + '/${k}'`);
const cls = (k) => at(`${W}'/classes/' + $classId + '/${k}'`);

const ADMIN = `(auth.token.email == 'simcha5770@gmail.com' && auth.token.email_verified == true || root.child('b3Games/admins/' + auth.uid + '/active').val() == true)`;
// An active teacher whose invitation is active, was claimed by this very account, and names a school that exists. A missing school = no.
const STAFF = `(${teacher('active')}.val() == true && ${teacher('accountType')}.val() != 'principal' && ${teacher('inviteId')}.isString()`
  + ` && ${invite('claimedUid')}.val() == auth.uid && ${invite('active')}.val() != false && ${invite('schoolId')}.isString()`
  + ` && ${at(`${W}'/schools/' + ${invite('schoolId')}.val()`)}.exists())`;
const NOT_BOY = 'auth.token.b3StudentRole == null && auth.token.b3StudentId == null';
const AUTHOR = `(auth != null && ${NOT_BOY} && (${ADMIN} || ${STAFF}))`;
// A teacher of this class: the class is on his record AND on his invitation, is active, and is in his own school.
const CLASS_TEACHER = `(auth != null && ${NOT_BOY} && ${cls('active')}.val() != false && ${cls('schoolId')}.isString() && (${ADMIN} || ${STAFF}`
  + ` && ${at(`${TEACHER} + '/classIds/' + $classId`)}.val() == true && ${at(`${W}'/teacherInvites/' + ${teacher('inviteId')}.val() + '/classIds/' + $classId`)}.val() == true`
  + ` && ${cls('schoolId')}.val() == ${invite('schoolId')}.val()))`;
// A boy signed in to this class who is still an active member of it.
const BOY = `(auth != null && auth.token.b3StudentRole == 'student' && auth.token.b3StudentId != null && auth.token.b3ClassId == $classId && ${cls('active')}.val() != false`
  + ` && ${at(`${W}'/classes/' + $classId + '/members/' + auth.token.b3StudentId + '/active'`)}.val() == true && root.child('b3Games/students/' + auth.token.b3StudentId + '/profile/active').val() != false)`;
const SELF = `(${BOY} && auth.token.b3StudentId == $studentId)`;
const SCHOOL_TEACHER = `(auth != null && ${NOT_BOY} && ${at(`${W}'/schools/' + $schoolId`)}.exists() && (${ADMIN} || ${STAFF} && ${invite('schoolId')}.val() == $schoolId))`;

const NO = { '.validate': false };
const text = (max, min = 0) => ({ '.validate': `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}` });
const TRUE = { '.validate': 'newData.val() == true' };
const NOW = { '.validate': 'newData.val() == now' };
const GRADES = { $grade: { '.validate': '$grade.matches(/^B[2-8]$/) && newData.val() == true' } };

// The short record a list shows, and the words themselves. Both are written in one update; neither may exist without the other.
const summary = (write, extra) => ({
  '.write': write,
  '.validate': "$setId.matches(/^[A-Za-z0-9_-]{1,60}$/) && newData.hasChildren(['title', 'subject', 'ownerUid', 'ownerName', 'count', 'updatedAt'])"
    + " && newData.parent().parent().child('cards/' + $setId + '/ownerUid').val() == newData.child('ownerUid').val()",
  title: text(200, 1), subject: text(40, 1),
  ownerUid: { '.validate': 'newData.val() == auth.uid' },
  ownerName: { '.validate': `newData.isString() && newData.val().length <= 80 && (${ADMIN} || newData.val() == ${teacher('displayName')}.val())` },
  count: { '.validate': 'newData.isNumber() && newData.val() >= 1 && newData.val() <= 300 && newData.val() % 1 == 0' },
  updatedAt: NOW,
  sample: { $n: { '.validate': '$n.matches(/^[0-5]?[0-9]$/) && newData.isString() && newData.val().length <= 40' } },
  ...extra, $other: NO
});
const cards = (write) => ({
  '.write': write,
  '.validate': "newData.hasChildren(['ownerUid', 'items']) && newData.parent().parent().child('list/' + $setId + '/ownerUid').val() == newData.child('ownerUid').val()",
  ownerUid: { '.validate': 'newData.val() == auth.uid' },
  items: { $n: {
    '.validate': "$n.matches(/^([0-9]|[1-9][0-9]|[12][0-9][0-9])$/) && newData.hasChildren(['id', 'term', 'def'])",
    id: { '.validate': 'newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{1,40}$/)' },
    term: text(500), def: text(500),
    auto: { '.validate': "newData.val() == 'list' || newData.val() == 'root'" }, $other: NO
  } },
  $other: NO
});
const MINE = `auth != null && auth.uid == $uid && ${AUTHOR}`;
// Put in or change: only his own set, and only where he teaches. Take out: his own set, even from a place he no longer teaches.
const place = (may) => `${may} && newData.exists() && newData.child('ownerUid').val() == auth.uid && (!data.exists() || data.child('ownerUid').val() == auth.uid)`
  + ` || ${AUTHOR} && data.exists() && !newData.exists() && (data.child('ownerUid').val() == auth.uid || ${ADMIN})`;

const LIVE = "'solsCards/' + $workspaceId + '/live/' + $classId + ";
const live = (k) => at(`${LIVE}'/${k}'`);
const liveBoy = (k, more = '') => at(`${LIVE}'/${k}/' + $studentId${more}`);
const IS_HOST = `${CLASS_TEACHER} && ${live('host/uid')}.val() == auth.uid`;
const kept = (better) => `(data.exists() ? (newData.val() == data.val() || newData.val() == newData.parent().child('last').val()) && newData.val() ${better} data.val() : newData.val() == newData.parent().child('last').val())`
  + ` && newData.val() ${better} newData.parent().child('last').val()`;
const score = (game, last, better) => ({
  '.write': `${SELF} && newData.exists() && ${at(`'solsCards/' + $workspaceId + '/classSets/' + $classId + '/list/' + $setId`)}.exists()`,
  '.validate': "newData.hasChildren(['best', 'last', 'plays', 'at'])",
  last: { '.validate': `newData.isNumber() && newData.val() % 1 == 0 && ${last}` },
  best: { '.validate': `newData.isNumber() && ${kept(better)}` },
  plays: { '.validate': 'newData.isNumber() && (data.exists() ? newData.val() == data.val() + 1 : newData.val() == 1)' },
  at: NOW, $other: NO
});

const rules = { rules: { solsCards: { $workspaceId: {
  teacherSets: { $uid: {
    '.read': MINE,
    list: { $setId: summary(MINE, { places: { classes: { $placeId: TRUE }, school: text(60, 1), grades: GRADES, $other: NO } }) },
    cards: { $setId: cards(MINE) }
  } },
  classSets: { $classId: {
    '.read': `${BOY} || ${CLASS_TEACHER}`,
    list: { $setId: summary(place(CLASS_TEACHER)) },
    cards: { $setId: cards(place(CLASS_TEACHER)) }
  } },
  schoolSets: { $schoolId: { // teachers of this one school only; boys never read it
    '.read': SCHOOL_TEACHER,
    list: { $setId: summary(place(SCHOOL_TEACHER), { grades: GRADES }) },
    cards: { $setId: cards(place(SCHOOL_TEACHER)) }
  } },
  scores: { $classId: { // practice results a boy's own browser reports: never points, prizes or marks
    '.read': CLASS_TEACHER,
    $studentId: { '.read': SELF, $setId: {
      choice: score('choice', 'newData.val() >= 0 && newData.val() <= 100', '>='),
      match: score('match', 'newData.val() >= 1000 && newData.val() <= 3600000', '<=')
    } }
  } },
  live: { $classId: {
    // One game in a class, run by the teacher who opened it. Another teacher of the class can open one only after 10 minutes with no sign of the host.
    '.write': `${CLASS_TEACHER} && (newData.exists() ? newData.child('host/uid').val() == auth.uid && (!data.exists() || data.child('host/uid').val() == auth.uid || data.child('host/at').val() < now - 600000)`
      + ` : data.child('host/uid').val() == auth.uid || ${ADMIN})`,
    '.validate': "newData.hasChildren(['host', 'view', 'private'])",
    host: { '.read': CLASS_TEACHER, '.validate': "newData.hasChildren(['uid', 'name', 'tab', 'at'])",
      uid: { '.validate': 'newData.val() == auth.uid' }, name: text(80), tab: text(40, 1), at: NOW, $other: NO },
    private: { '.read': IS_HOST, '.validate': 'newData.isString() && newData.val().length <= 600000' },
    view: { '.read': `${BOY} || ${CLASS_TEACHER}`, '.validate': "newData.child('status').val() == 'lobby' || newData.child('status').val() == 'play' || newData.child('status').val() == 'done'" },
    hands: { $studentId: { '.read': SELF, '.validate': "newData.hasChildren(['team', 'round', 'game'])" } },
    kicked: { '.read': IS_HOST, $studentId: TRUE },
    players: { '.read': IS_HOST, $studentId: {
      '.read': SELF,
      '.write': `${SELF} && ${live('host')}.exists() && ${liveBoy('kicked')}.val() != true`,
      '.validate': "newData.hasChildren(['here', 'at'])",
      here: { '.validate': 'newData.isBoolean()' }, at: NOW, $other: NO // no name: the teacher's page takes it from the class list
    } },
    answers: { '.read': IS_HOST, $studentId: {
      // Counts only while the game runs, from a boy who is in it, once a round, for the round and one of the answers he was really dealt.
      '.write': `${SELF} && newData.exists() && ${live('view/status')}.val() == 'play' && ${liveBoy('kicked')}.val() != true && ${liveBoy('players', " + '/here'")}.val() == true`
        + ` && ${liveBoy('hands', " + '/game'")}.val() == newData.child('game').val() && ${liveBoy('hands', " + '/round'")}.val() == newData.child('round').val()`
        + ` && newData.child('pick').isString() && ${liveBoy('hands', " + '/tiles/' + newData.child('pick').val()")}.exists()`
        + " && (!data.exists() || data.child('game').val() != newData.child('game').val() || data.child('round').val() < newData.child('round').val())",
      '.validate': "newData.hasChildren(['game', 'round', 'pick', 'at'])",
      game: { '.validate': 'newData.isNumber()' }, round: { '.validate': 'newData.isNumber()' },
      pick: { '.validate': 'newData.val().matches(/^[0-3]$/)' }, at: NOW, $other: NO
    } },
    $other: NO
  } },
  $other: NO
} } } };

module.exports = { rules };
if (require.main === module) {
  const want = JSON.stringify(rules, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') !== want) { console.error('Out of date: run node scripts/build-sols-cards-rules.cjs'); process.exit(1); }
  } else { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, want); console.log('written', want.length); }
}
