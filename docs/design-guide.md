# Fun Torah Tools design guide

The look of every new or redesigned teacher, admin and student page. It is taken from two screens that already have it:

- the **🔒 "What can the boys use?"** pop-up (`multiplayer/center.js`, the `.bp-*` styles, and the lock banner in `class-lock-bar.js`)
- the **Games & tools settings** page (`games-tools-settings.html` and `.js`, as rebuilt in the mockup version)

If this guide and those two screens disagree, the screens win; fix the guide. It sits beside the rules in [AGENTS.md](../AGENTS.md)
(nothing overlaps, no page scrolling, what's new). Those rules always apply.

## 1. The idea in one line

A calm light page, one big title, and rounded coloured sections made of white cards. Big icons, big words, one obvious
switch per thing. A teacher in front of a class must be able to read it from a glance and hit the right button first time.

## 2. Colors

Use these exact values. Do not invent new blues or greens.

| Use | Value |
|---|---|
| Page background | `#f1f5fb` |
| Tray behind cards | `#f8fafd` (or `#f1f5fb` inside a pop-up) |
| Card / bar / panel background | `#fff` |
| Main text | `#0f172a` |
| Page title | `#0f1f4a` |
| Secondary text | `#475569` (never lighter than `#64748b`) |
| Card border | `#d4deec` |
| Section border | `#dbe4f0` |
| Divider / input border | `#cbd5e1` (inputs and small selects `#94a3b8`) |
| Footer strip | `#e8f0fb`, top border `#cfdcee` |
| Link / small button text | `#1d4ed8` |
| "Mine / selected" accent | teal `#0f766e` (5px left border on a card) |

**Section header colors** (one colour per kind of thing; keep the same colour for the same kind of thing on every page):

| Section kind | Header |
|---|---|
| Student tools | blue `#2f80ed` |
| Learning games | purple `#8b5cf6` |
| Recess games | green `#22a447` |
| Anything else | slate `#475569` |
| Danger / destructive area | red `#dc2626` |

Header text is always white.

**State colors** (the same everywhere):

| State | Color | Used for |
|---|---|---|
| Open / on / ok | green `#16a34a` (text on a light tray `#166534` or `#14532d`) | Open pill, "Unlock", connected |
| Closed / off | grey `#8b95a5` (segmented control `#64748b`) | Closed pill |
| Locked / stop / warning | red `#dc2626` (text `#991b1b`) | "Lock now", errors |
| Action / follow schedule | blue `#1d4ed8` | neutral primary action |
| Error text | `#b91c1c` | inline messages |

**Banners:** open/ok = background `#dcfce7`, border `#86efac`, text `#14532d`/`#166534`. Locked/warning = background `#fee2e2`,
border `#fca5a5`, text `#991b1b`. Info = `#dbeafe`. Never rely on colour alone: the words "Open", "Closed", "Locked" are always there.

## 3. Fonts and text size

- Font: `system-ui, Segoe UI, Arial, sans-serif`. No extra web fonts on teacher and admin pages.
- Page title (h1): **26px**, bold, `#0f1f4a`.
- Section header (h2/h3): **20px**, bold, white.
- Banner state line: **20px** bold; sub line 15px bold; helper message 13px.
- Card name: **15-16px**, weight 800.
- Buttons and pills: **14px** weight 800 (big banner buttons 19px).
- Body and table text: 14-16px. Hints: **never below 12px**, and not for anything the teacher has to read.
- Hebrew text keeps the page's existing Hebrew font and is at least as large as the English next to it.

## 4. Page layout

1. **Top bar** (white, 1px `#cbd5e1` bottom border, padding 8px 16px): a pill **← Back** button (grey `#64748b`, white text,
   14px, 16px radius) on the left, the title, then an optional rounded search pill and one text-style link action
   (for example "Reset to school defaults", blue, underlined, 16px bold) on the right.
2. **Status line** (13px, `#475569`) directly under the bar. It has its own row: never floats over the page.
3. **Main area**: sections stacked on the left, optional **300px side panel** on the right. 12px gaps, 16px page padding.
4. The sections column scrolls inside itself; the page does not.
5. Inside a pop-up: the window's own title and ✕ are used once. Do not repeat the title in the body.

## 5. Sections (the coloured header bar)

- Rounded **16px**, `1px #dbe4f0` border, `overflow:hidden`, 12px gap below.
- A full-width solid colour header (see section 2), padding **7-8px 14px**, white 20px bold text.
- Section-wide actions sit on the right of the header as small white pills: "Open all" / "Close all" (see Buttons).
- Under the header a tray (`#f8fafd`) with **8px** padding holding the cards in an auto-fill grid:
  `grid-template-columns: repeat(auto-fill, minmax(250px, 1fr))` (pop-up) or `minmax(330px, 1fr)` (page with more controls per card), **8px** gap.

## 6. Cards

- White, **14px** radius, `1px #d4deec` border, shadow `0 1px 2px #0001`, padding **8px 10px**, content in one row with a 10px gap.
- Left: the **icon**, 34px (pop-up) to 44px (page) wide. Real picture icons live in `assets/item-icons/<id>.webp` (40x40 shown); when
  there is none use one emoji at 26-30px. Decorative, so `aria-hidden` / `alt=""`.
- Then the **name**, bold, can wrap to two lines.
- Right: the control, one per card (see Toggles). If a card needs more controls they sit on small rows under the name (13px), never in a wide table.
- A card that belongs to the teacher's own class setting uses the teal 5px left border.

## 7. Toggles, buttons and inputs

**Open / Closed pill** (the main control): a button with `role="switch"` and `aria-checked`, min-width **72px**, **16px** radius,
white bold 14px text, padding 5px 12px. Text is the word for the state ("Open" green `#16a34a`, "Closed" grey `#8b95a5`).
The label says the next action for screen readers ("Gematria: open, tap to close").

**Segmented Open / Closed** (when a card also has other settings): two buttons in one rounded track `#94a3b8`; the chosen one is green (`open`) or `#64748b` (`closed`), 12px bold.

**Small section pill** (in a coloured header): white background, `#1d4ed8` bold 14px text, `2px solid #cbd5e1` border, 16px radius, padding 4px 14px.

**Small tint pill** (inside a card or side panel, for example "Boys"): 12px bold, 12px radius, `2px solid #93c5fd`, background `#eff6ff`, text `#1d4ed8`. Selected: background `#1d4ed8`, white text. Disabled: 45% opacity.

**Big banner buttons**: 14px radius, 19px bold white text, padding 10px 18px. Green `#16a34a` to open/unlock, red `#dc2626` to lock, blue `#1d4ed8` for "follow the schedule". Only on a banner.

**Close ✕**: round, `#e2e8f0` background, 18px.

**Inputs and selects**: font inherits, 12-16px, 1px `#94a3b8` border, 8-10px radius, 6-10px padding. Number box about 58px wide. Search: a pill with a 2px `#cbd5e1` border and a 🔍.

**Rules for controls:** one clear primary action per area; destructive actions are red and ask first; a control that cannot be used is disabled, not hidden, with the reason in words next to it.

## 8. The state banner (like the lock bar)

One banner at the top of the work area says the main state of the page. Rounded 16px, `2px` border, padding 10px 14px, a **38px** icon on
the left, the state in 20px bold, a 15px line under it, then the action buttons. Green when everything is open/ok, red when locked/needs attention.
It holds the only big buttons on the page.

## 9. Side panel (300px)

White, 16px radius, `1px #dbe4f0` border. Header in blue `#2f80ed` (20px bold white). A "picked item" chip (`#dbeafe`, 12px radius, 18px bold) with its icon, then a list that scrolls inside the panel: one row per person, name 16px bold with
ellipsis, small tint-pill buttons on the right. A hint line (12px) at the bottom. On a narrow window the panel moves below or into a tab, it does not cover the cards.

## 10. Footer strip

Optional. `#e8f0fb`, top border `#cfdcee`, padding 10px 16px, bold, holds the default for the page (for example "Opened tools stay open: [15 min]") and the link to settings on the right (`#1d4ed8`, 17px).

## 11. Spacing scale

4, 6, 8, 10, 12, 14, 16px only. Radii: **12** (small pills, side-panel rows), **14** (cards, big buttons), **16** (sections, banners, pop-ups, pill buttons). Shadow only on cards.

## 12. Icons

- One icon per card/section; the same thing has the same icon on every page (the existing `ICONS` map in `multiplayer/center.js` and `games-tools-settings.js` is the list; add new ones there, do not repeat different emoji for the same tool).
- Never an icon alone as the only control: it always has a word beside it or an `aria-label`.
- Do not mix emoji and flat-line icons in one section.

## 13. The 1366x768 rule

Every teacher and admin page must fit **one screen at 1366x768** with no page scrolling.

- Put the most important thing at the top. The banner and the main sections come first; settings and history go in tabs, a "More" panel or the side panel.
- Lay out side by side (grid columns, the 300px side panel) before stacking.
- Only long lists and tables scroll, **inside their own box** with a sticky header. Use `html,body{height:100%;overflow:hidden}` with a flex column and `min-height:0` on the scrolling part, as `games-tools-settings.html` does.
- Check the page in a 1366x768 screenshot before asking for review; also look at 1280x720 and a Chromebook size. Run `e2e/no-overlap-every-page.spec.ts`.

## 14. Nothing overlaps

Floating controls (teacher bar, Share screen, "Report a bug") have their own reserved space; the page leaves room for them. Notices close on their own
or have an ✕. Layout, not `z-index`, fixes a collision. See AGENTS.md.

## 15. Student pages

Student pages may keep their own friendly theme (parchment for Mishnayos and Posuk, wood for Yiddish, the Learning Island sky). What they take from this guide:
the same state colours, big readable buttons, one icon + one word per choice, the same Open/Closed language when a teacher's setting shows, the 1366x768 rule, and
no overlap. The teacher-facing chrome (top bar, banners, sections) always follows sections 1-14.

## 16. Quick check before you open the PR

- [ ] Light `#f1f5fb` page, white top bar, 26px navy title, ← Back pill.
- [ ] Content in 16px coloured-header sections with white 14px cards.
- [ ] One Open/Closed pill (green `#16a34a` / grey `#8b95a5`) per switchable thing; words, not only colour.
- [ ] Spacing from the scale; no text under 12px.
- [ ] Fits 1366x768 with no page scroll; lists scroll inside their own box.
- [ ] No overlaps at the three window sizes (the sweep passes).
- [ ] One plain-English line added to `shared/whats-new.json` if teachers will notice the change.
