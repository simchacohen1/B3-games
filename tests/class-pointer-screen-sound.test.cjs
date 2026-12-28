'use strict';
// Screen-share sound: the teacher's 🔊 switch, keeping the sound through the 🔍 View step, and the boy's player.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const S = require('../class-pointer-prototype/screen-sound.js');

function track(kind, readyState = 'live') { return { kind, readyState }; }
function stream(tracks) {
  return {
    tracks,
    getVideoTracks() { return tracks.filter(t => t.kind === 'video'); },
    getAudioTracks() { return tracks.filter(t => t.kind === 'audio'); },
  };
}
class FakeMediaStream { constructor(tracks) { return stream(tracks); } }

function fakeButton() {
  const handlers = {};
  return {
    hidden: true, textContent: '', title: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { handlers[type] = fn; },
    click() { handlers.click({ preventDefault() {}, stopPropagation() {} }); },
  };
}
function fakeVideo(blockSound) {
  return {
    muted: true, plays: 0,
    play() {
      this.plays++;
      if (blockSound && !this.muted) { const e = new Error('blocked'); e.name = 'NotAllowedError'; return Promise.reject(e); }
      return Promise.resolve();
    },
  };
}
const tick = () => new Promise(r => setImmediate(r));

test('sound off: the share asks for no sound, as before', () => {
  const base = { video: { frameRate: { ideal: 8 } }, audio: false, controller: { id: 1 } };
  const out = S.displayOptions(base, false);
  assert.equal(out.audio, false);
  assert.equal(out.systemAudio, undefined);
  assert.equal(out.controller, base.controller);
});

test('sound on: asks for tab/screen sound, keeps the picture settings, teacher still hears it', () => {
  const base = { video: { frameRate: { ideal: 8 } }, audio: false, controller: { id: 1 }, preferCurrentTab: false };
  const out = S.displayOptions(base, true);
  assert.equal(typeof out.audio, 'object');
  assert.equal(out.audio.suppressLocalAudioPlayback, false);
  assert.equal(out.audio.echoCancellation, false);
  assert.equal(out.systemAudio, 'include');
  assert.deepEqual(out.video, base.video);
  assert.equal(out.controller, base.controller);
  assert.equal(base.audio, false, 'the original options are not changed');
});

test('the 🔍 View picture gets the captured sound added back', () => {
  const cropped = stream([track('video')]);
  const captured = stream([track('video'), track('audio')]);
  const out = S.withSound(cropped, captured, FakeMediaStream);
  assert.equal(out.getVideoTracks()[0], cropped.getVideoTracks()[0], 'cropped picture is sent');
  assert.equal(out.getAudioTracks()[0], captured.getAudioTracks()[0], 'captured sound is sent');
});

test('nothing changes when there is no sound or no cropping', () => {
  const cropped = stream([track('video')]);
  const silent = stream([track('video')]);
  assert.equal(S.withSound(cropped, silent, FakeMediaStream), cropped);
  const captured = stream([track('video'), track('audio')]);
  assert.equal(S.withSound(captured, captured, FakeMediaStream), captured);
  assert.equal(S.withSound(null, captured, FakeMediaStream), null);
});

test('hasSound and the teacher note', () => {
  assert.equal(S.hasSound(stream([track('video')])), false);
  assert.equal(S.hasSound(stream([track('audio', 'ended')])), false);
  assert.equal(S.hasSound(stream([track('audio')])), true);
  assert.equal(S.soundNote(false, stream([])), '');
  assert.match(S.soundNote(true, stream([track('audio')])), /Sound is shared/);
  assert.match(S.soundNote(true, stream([track('video')])), /Also share tab audio/);
});

test('boy: sound plays; the button mutes it for him', async () => {
  const video = fakeVideo(false), button = fakeButton();
  const L = S.createListener(video, button);
  await L.attach(stream([track('video'), track('audio')]));
  assert.equal(video.muted, false);
  assert.equal(button.hidden, false);
  assert.match(button.textContent, /Sound on/);
  button.click(); await tick();
  assert.equal(video.muted, true);
  assert.match(button.textContent, /Tap for sound/);
  button.click(); await tick();
  assert.equal(video.muted, false);
});

test('boy: when the browser blocks sound, the picture still plays and "Tap for sound" turns it on', async () => {
  const video = fakeVideo(true), button = fakeButton();
  const L = S.createListener(video, button);
  await L.attach(stream([track('video'), track('audio')]));
  assert.equal(video.muted, true, 'falls back to a muted picture');
  assert.equal(L.state().blocked, true);
  assert.match(button.textContent, /Tap for sound/);
  video.play = function () { this.plays++; return Promise.resolve(); }; // a click allows sound
  button.click(); await tick();
  assert.equal(video.muted, false);
  assert.match(button.textContent, /Sound on/);
});

test('boy: no button when the share has no sound; cleared when the share ends', async () => {
  const video = fakeVideo(false), button = fakeButton();
  const L = S.createListener(video, button);
  await L.attach(stream([track('video')]));
  assert.equal(button.hidden, true);
  assert.equal(video.muted, true);
  await L.attach(stream([track('video'), track('audio')]));
  assert.equal(button.hidden, false);
  L.clear();
  assert.equal(button.hidden, true);
  assert.equal(video.muted, true);
});

test('wiring: page, share, boy player and teacher switch', () => {
  const html = read('class-pointer-prototype/classroom.html');
  const js = read('class-pointer-prototype/classroom.js');
  const dash = read('class-pointer-prototype/teacher-dashboard.js');
  const iSound = html.indexOf('screen-sound.js?v='), iRoom = html.indexOf('classroom.js?v=');
  assert.ok(iSound > 0 && iSound < iRoom, 'screen-sound.js loads before classroom.js');
  assert.match(html, /<video id="lesson" autoplay muted playsinline>/, 'the teacher preview stays muted (no echo)');
  assert.match(html, /id="lessonSound"[^>]*data-stage-ui="true"[^>]*hidden/);
  assert.match(js, /getDisplayMedia\(Sound\?Sound\.displayOptions\(displayOptions,wantSound\):displayOptions\)/);
  assert.ok(js.indexOf('outgoing=Sound.withSound(outgoing,captured)') < js.indexOf('screen=outgoing;'), 'sound is added before sending');
  assert.match(js, /lessonSound\?lessonSound\.attach\(incoming\)/);
  assert.match(js, /function clearStudentVideo\(\)\{[^}]*lessonSound\?\.clear\(\)/);
  assert.match(js, /captureBrowserTab[\s\S]*?audio:false/, 'the 📸 still picture never asks for sound');
  assert.match(dash, /shareScreenBtn\.after\(soundBtn\)/);
});
