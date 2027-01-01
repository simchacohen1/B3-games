// The bounded audio decode for teacher recordings (issue #1589). Sounds are generated test tones.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { EventEmitter } = require('node:events'), { execFileSync } = require('node:child_process');
const { createProbe } = require('../backend/functions/posuk-teacher-evidence-probe.cjs');

const emptyDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'probe-test-'));
function fakeSpawn(report, { code = 0, hang = false } = {}){
  const calls = [];
  const spawn = (cmd, args) => {
    calls.push(args);
    const child = new EventEmitter(); child.stderr = new EventEmitter();
    child.kill = signal => { child.killed = signal; setImmediate(() => child.emit('close', null)); };
    if(!hang) setImmediate(() => { child.stderr.emit('data', report); child.emit('close', code); });
    calls.child = child;
    return child;
  };
  return { spawn, calls };
}
const REPORT = "Input #0, wav, from 'x':\n  Stream #0:0: Audio: pcm_s16le, 8000 Hz\nStream mapping:\nsize=N/A time=00:01:02.50 bitrate=N/A\n";

test('the decode is limited in threads, sources, container and length', async () => {
  const { spawn, calls } = fakeSpawn(REPORT), dir = emptyDir();
  const result = await createProbe({ ffmpegPath: 'ffmpeg', maxSeconds: 900, spawn, tmpDir: dir })(Buffer.from('x'), 'm4a');
  assert.deepEqual(result, { seconds: 62.5, hasAudio: true, hasVideo: false });
  const args = calls[0].join(' ');
  for(const part of ['-nostdin', '-threads 1', '-protocol_whitelist file', '-f mov -i', '-t 901', '-f null']) assert.ok(args.includes(part), part);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('a decode that hangs is killed, and the temporary file is removed', async () => {
  const { spawn, calls } = fakeSpawn('', { hang: true }), dir = emptyDir();
  await assert.rejects(() => createProbe({ ffmpegPath: 'ffmpeg', maxSeconds: 900, spawn, timeoutMs: 20, tmpDir: dir })(Buffer.from('x'), 'wav'), /too long/);
  assert.equal(calls.child.killed, 'SIGKILL');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('a report too long to hold the whole stream list is refused', async () => {
  const flood = "Input #0, wav, from 'x':\n" + '    comment         : x\n'.repeat(5000) + REPORT;
  const probe = createProbe({ ffmpegPath: 'ffmpeg', maxSeconds: 900, spawn: fakeSpawn(flood).spawn, tmpDir: emptyDir() });
  await assert.rejects(() => probe(Buffer.from('x'), 'wav'), /could not be decoded/);
});

test('a failed decode and an unknown type are refused', async () => {
  const probe = createProbe({ ffmpegPath: 'ffmpeg', maxSeconds: 900, spawn: fakeSpawn('Invalid data', { code: 1 }).spawn, tmpDir: emptyDir() });
  await assert.rejects(() => probe(Buffer.from('x'), 'mp3'), /could not be decoded/);
  await assert.rejects(() => probe(Buffer.from('x'), 'm3u8'), /Unknown audio type/);
});

// With a real ffmpeg (skipped, not passed, where there is none).
const ffmpeg = (() => { try{ execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return 'ffmpeg'; }catch{ return null; } })();
test('real files: audio is measured; video, disguised video and damaged files are refused', { skip: ffmpeg ? false : 'no ffmpeg here' }, async () => {
  const dir = emptyDir(), sniffAudio = require('../backend/functions/posuk-teacher-evidence-core.cjs').sniffAudio;
  const make = (name, args) => { const out = path.join(dir, name); execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args, out]); return fs.readFileSync(out); };
  const tone = s => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${s}`];
  const probe = createProbe({ ffmpegPath: ffmpeg, maxSeconds: 5, tmpDir: emptyDir() });
  const check = data => probe(data, sniffAudio(data).ext);
  for(const name of ['a.wav', 'a.mp3', 'a.m4a', 'a.ogg', 'a.webm']){
    const result = await check(make(name, tone(2)));
    assert.deepEqual([result.hasAudio, result.hasVideo], [true, false], name);
    assert.ok(result.seconds > 1.5 && result.seconds < 2.6, name + ' ' + result.seconds);
  }
  assert.ok((await check(make('long.wav', tone(30)))).seconds > 5, 'over the limit is reported as over');
  assert.ok((await check(make('long2.wav', tone(30)))).seconds <= 7, 'and the decode stopped early');
  const picture = ['-f', 'lavfi', '-i', 'color=black:size=64x64:duration=1'];
  // A video named .m4a is still a video.
  const video = make('video.mp4', [...tone(1), ...picture, '-shortest']);
  fs.writeFileSync(path.join(dir, 'fake.m4a'), video);
  assert.equal((await check(fs.readFileSync(path.join(dir, 'fake.m4a')))).hasVideo, true);
  assert.equal((await check(make('video.webm', [...tone(1), ...picture, '-shortest']))).hasVideo, true);
  await assert.rejects(() => probe(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(2000, 7)]), 'ogg'));
});
