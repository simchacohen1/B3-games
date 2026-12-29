# Local change to rrweb.umd.min.js (2026-12-08)

One condition changed, in the parent page's `handleMessage` for cross-origin iframes:

    t.origin!==t.data.origin            (original)
    t.origin!==t.data.origin&&t.origin!=="null"    (ours)

Why: a Class Activity frame is sandboxed without allow-same-origin, so the browser reports the message origin as `"null"`
while rrweb puts the frame's address in `data.origin`; the original check rejects every message from such a frame.
Still safe: the parent only accepts a message whose `source` is the window of an iframe it is already recording
(`crossOriginIframeMap`), so the origin check added nothing here. A test keeps this patch in place and keeps the copy under
`backend/functions*/mirror-frame/` identical.

# Second local change (2026-12-24)

In the two copies of the helper that adds a short-lived `<iframe>` to get clean browser functions (`Bs` and `pi`):

    try{const a=document.createElement("iframe");...}catch(a){return t}                          (original)
    let f;try{const a=f=document.createElement("iframe");...}catch(a){return f&&f.remove(),t}    (ours)

Why: in a sandboxed Class Activity the helper frame cannot be read, so the original stopped halfway and left it on the page:
two empty boxes at the bottom of the boy's activity while a teacher watched Student Screens. It still falls back the same way.
Tests: `tests/class-activities-student-tiles.test.cjs`, `e2e-staging/activity-no-empty-boxes.spec.ts`.
