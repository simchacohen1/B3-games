'use strict';
// Decodes a teacher's audio file to find out what is really in it (issue #1589).
// NOT WIRED UP YET. The function that uses it must run one upload at a time per instance.
//
// Bounded: one thread, a wall-clock limit that kills ffmpeg, a cap on how much is decoded and on
// how much of its report is kept. Only local files may be opened, and the container is forced
// from the file's first bytes, so a playlist or a link inside a file is never followed.

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const childProcess = require('node:child_process');

const DEMUXERS = Object.freeze({ m4a: 'mov', mp3: 'mp3', ogg: 'ogg', wav: 'wav', webm: 'matroska' });
const TIMEOUT_MS = 60 * 1000;
const REPORT_MAX = 64 * 1024;

function createProbe({ ffmpegPath, maxSeconds, spawn = childProcess.spawn, timeoutMs = TIMEOUT_MS, tmpDir = os.tmpdir() }){
  function run(args){
    return new Promise((resolve, reject) => {
      const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let head = '', tail = '', late = false;
      // The start of the report lists the streams; the end says how far the decode got.
      child.stderr.on('data', chunk => {
        const text = String(chunk);
        if(head.length < REPORT_MAX) head = (head + text).slice(0, REPORT_MAX);
        tail = (tail + text).slice(-4096);
      });
      const timer = setTimeout(() => { late = true; child.kill('SIGKILL'); }, timeoutMs);
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => {
        clearTimeout(timer);
        if(late) return reject(new Error('Decoding took too long.'));
        resolve({ code, head, tail });
      });
    });
  }

  return async function probeAudio(data, ext){
    if(!Object.hasOwn(DEMUXERS, ext)) throw new Error('Unknown audio type.');
    const file = path.join(tmpDir, `evidence-${crypto.randomBytes(12).toString('hex')}.${ext}`);
    await fs.writeFile(file, data, { mode: 0o600, flag: 'wx' });
    try{
      const { code, head, tail } = await run(['-nostdin', '-hide_banner', '-threads', '1', '-protocol_whitelist', 'file',
        '-f', DEMUXERS[ext], '-i', file, '-map', '0:a:0?', '-vn', '-sn', '-dn', '-t', String(maxSeconds + 1), '-threads', '1', '-f', 'null', '-']);
      // Only the input's stream list, not the output's. A cover picture counts as video and is refused.
      const end = head.search(/^(?:Output #|Stream mapping:)/m);
      // Oversized tags could push a stream line past what is kept, so an incomplete list is refused.
      if(end < 0 && code === 0) throw new Error('The file could not be decoded.');
      const input = end < 0 ? head : head.slice(0, end);
      const streams = [...input.matchAll(/^\s*Stream #\d+:\d+[^:\n]*(?::\s*)(Audio|Video):/gm)].map(m => m[1]);
      const hasVideo = streams.includes('Video'), hasAudio = streams.includes('Audio');
      // A file with only video ends in an error too; report it as video. Any other error is a bad file.
      if(code !== 0 && !(hasVideo && !hasAudio)) throw new Error('The file could not be decoded.');
      // The length actually decoded, not what the file's header claims.
      const times = [...tail.matchAll(/time=\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/g)];
      const last = times.at(-1);
      const seconds = last ? Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]) : 0;
      return { seconds, hasAudio, hasVideo };
    } finally {
      await fs.rm(file, { force: true });
    }
  };
}

module.exports = { createProbe, DEMUXERS };
