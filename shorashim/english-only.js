/* Shorashim reads only English aloud, never Hebrew (owner 2026-12-28, issue 1604). Every Shorashim page passes what it is about to say through here, whatever the
   word data holds: "to eat אוכל" is said "to eat", and a text with no English in it is not said at all. For Shorashim only: the shared voice is not changed. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimEnglish = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const H = '\\u0590-\\u05FF\\uFB1D-\\uFB4F', HEB = new RegExp('[' + H + ']');
  const BRACKET = new RegExp('\\([^()]*[' + H + '][^()]*\\)|\\[[^\\[\\]]*[' + H + '][^\\[\\]]*\\]', 'g');   // an aside about the Hebrew goes as a whole
  const RUN = new RegExp('[' + H + '\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]+', 'g');
  function only(raw) {
    const text = String(raw == null ? '' : raw);
    if (!HEB.test(text)) return text.trim();
    const parts = text.replace(BRACKET, ' ').replace(RUN, ' ').replace(/["'“”‘’]\s*["'“”‘’]/g, ' ').replace(/\s+/g, ' ')
      .split(/\s*[\/|=;]\s*|\s+[-–—]\s+/).map(s => s.replace(/^[\s,.:–—-]+|[\s,:–—-]+$/g, '')).filter(s => /[a-z0-9]/i.test(s));
    return parts.join(' / ');
  }
  return { only };
});
