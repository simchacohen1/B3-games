import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { menuAction, openUpload } from './class-activities-ui';
import { findOverlaps } from '../e2e/helpers/overlap-detector';

// Class Activities, Shown / Hidden on an activity of several classes: the card says it is for all of them and the page asks first, naming them.
// Archive (⋯ menu, dragging, Move to folder) hides from all of them too, so it asks the same way.
// Cancel, ✕ and Escape change nothing; an activity of one class stays one tap; only "hidden" is changed. A boy's browser confirms it.
// Staging preview only, fictional accounts, the run's OWN temporary class plus two made here. Everything added is removed at the end.
const SITE = String(process.env.FTT_ACTSCOPE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ACTSCOPE_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_ACTSCOPE_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_ACTSCOPE_SHOTS || path.join('staging-results', 'class-activities-visibility-scope');
fs.mkdirSync(SHOTS, { recursive: true });
const creds = loadCredentials();
const teacher = creds?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF'), boy = creds?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !teacher || !boy, 'NOT VERIFIED: set FTT_ACTSCOPE_PREVIEW, FTT_ACTSCOPE_CLASS and the fictional credentials');
test.setTimeout(6 * 60 * 1000);

const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com', WS = 'b3Games/workspaces/b3-2026', LABEL = 'Temp Test ' + CLASS.slice(5);
const token = () => process.env.ACCESS_TOKEN || execSync('gcloud auth application-default print-access-token', { encoding: 'utf8' }).trim();
async function patch(values: Record<string, unknown>) {
  const r = await fetch(`${DB}/.json?access_token=${encodeURIComponent(token())}`, { method: 'PATCH', body: JSON.stringify(values) });
  if (!r.ok) throw new Error('staging write failed ' + r.status);
}
async function read(p: string): Promise<any> { const r = await fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(token())}`); if (!r.ok) throw new Error('staging read failed ' + r.status); return r.json(); }
const SECOND = CLASS + '-SECOND', SECOND_NAME = 'Spec Second Class', OTHER = CLASS + '-OTHER', OTHER_NAME = 'Spec Not This Teacher';
const TWO = 'Spec two classes', ONE = 'Spec one class', FIXTURE = path.join(__dirname, 'fixtures', 'class-activity-sample.html');
const shot = async (p: Page, n: string) => { await expect(p.locator('html')).not.toHaveAttribute('aria-busy', 'true'); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const call = (p: Page, body: Record<string, unknown>) => p.evaluate(async b => {
  const t = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}, body);

// Known on main and not from this change: in a small window "Report a bug" sits on "New folder" (its fix is in PR 1403). Only that pair is let through.
const overlaps = async (p: Page) => (await findOverlaps(p)).filter(o => !(/b3rb-bug/.test(o.a + o.b) && /#newFolder/.test(o.a + o.b)));

test('several classes: says so and asks first; one class: one tap', async ({ browser }) => {
  const errors: string[] = [], size = { viewport: { width: 1366, height: 768 } };
  const tctx = await browser.newContext(size), sctx = await browser.newContext(size), t = await tctx.newPage(), s = await sctx.newPage();
  for (const x of [t, s]) { x.on('pageerror', e => errors.push(String(e))); x.setDefaultTimeout(45000); }
  const sentHidden: string[] = [], sentArchive: string[] = [];
  t.on('request', r => { if (/classActivities$/.test(r.url()) && r.method() === 'POST' && /"archived"/.test(r.postData() || '')) sentArchive.push(r.postData()!); });
  t.on('request', r => { if (/classActivities$/.test(r.url()) && r.method() === 'POST' && /"hidden"/.test(r.postData() || '')) sentHidden.push(r.postData()!); });
  let undo: Record<string, unknown> | null = null; const made: string[] = [];
  try {
    await signInAdult(t, teacher!, SITE);
    const uid = await t.evaluate(() => (window as any).firebase.auth().currentUser.uid as string);
    const cls = (await read(`${WS}/classes/${CLASS}`)) || {}, extra = (name: string) => ({ name, active: true, ...(cls.schoolId ? { schoolId: cls.schoolId } : {}), toolGrants: { 'class-activities': true } });
    const add: Record<string, unknown> = { [`${WS}/classes/${CLASS}/toolGrants/class-activities`]: true, [`${WS}/classes/${SECOND}`]: extra(SECOND_NAME), [`${WS}/classes/${OTHER}`]: extra(OTHER_NAME), [`${WS}/teachers/${uid}/classIds/${SECOND}`]: true };
    undo = Object.fromEntries(Object.keys(add).map(k => [k, null]));
    await patch(add);
    const page = async (cid: string) => { await t.goto(`${SITE}/class-activities/teacher.html?class=${cid}`, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#app')).toBeVisible(); };
    const row = (n: string) => t.locator('#list .row', { hasText: n });
    const upload = async (name: string, labels: string[]) => {
      await openUpload(t); await t.locator('#title').fill(name); await t.locator('#file').setInputFiles(FIXTURE);
      for (const box of await t.locator('#classes input').all()) await box.uncheck();
      for (const l of labels) await t.locator('#classes label', { hasText: l }).locator('input').check();
      await t.locator('#upload').click(); await expect(row(name)).toBeVisible();
      const id = (await row(name).getAttribute('data-id'))!; made.push(id); return id;
    };
    await page(CLASS);
    const two = await upload(TWO, [LABEL, SECOND_NAME]); await page(CLASS);
    const one = await upload(ONE, [LABEL]); await page(CLASS);
    const rec = (id: string) => Promise.all([read(`teacherAddons/profile/${id}`), read(`teacherAddons/state/${id}`)]);
    const isHidden = async (id: string) => (await rec(id))[1]?.hidden === true;
    const first = await rec(two);
    expect(Object.keys(first[0].classIds).sort()).toEqual([CLASS, SECOND].sort());

    // The boy of the first class.
    await s.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await s.locator('#studentNameInput').fill(boy!.name); await s.locator('#classPinInput').fill(boy!.passcode); await s.locator('#studentSignInBtn').click();
    const pick = s.getByRole('button', { name: LABEL });
    await pick.or(s.locator('#studentBar:not(.hidden)')).first().waitFor();
    if (await pick.isVisible()) await pick.click();
    await expect(s.locator('#studentBar')).toBeVisible();
    const boySees = async (yes: boolean) => { const names = ((await call(s, { action: 'list' })).data.activities || []).map((a: any) => a.name); expect(names.includes(TWO)).toBe(yes); };
    await boySees(true);

    // ---- The card says it; the question names both classes; Cancel, ✕ and Escape leave it alone.
    await expect(row(TWO).locator('.scope')).toHaveText('Shown in all 2 classes');
    await expect(row(ONE).locator('.scope')).toHaveCount(0);
    await shot(t, '1-card-says-all-2-classes');
    const sw = row(TWO).getByRole('button', { name: 'Hide from students in all 2 classes' });
    for (const how of ['Cancel', '✕', 'Escape']) {
      await sw.click();
      await expect(t.locator('#dlg')).toBeVisible();
      await expect(t.locator('#dlgTitle')).toHaveText(`Hide "${TWO}" in 2 classes?`);
      await expect(t.locator('#dlgBody li')).toHaveText([LABEL, SECOND_NAME], { useInnerText: true });
      await expect(t.locator('#dlgBody')).toContainText('You are looking at ' + LABEL + ' only');
      await expect(t.locator('#dlgFoot button', { hasText: 'Cancel' })).toBeFocused();
      if (how === 'Cancel') { await shot(t, '2-question-names-both-classes'); await t.locator('#dlgFoot button', { hasText: 'Cancel' }).click(); }
      else if (how === '✕') await t.locator('#dlgX').click(); else await t.keyboard.press('Escape');
      await expect(t.locator('#dlg')).toBeHidden();
      await expect(row(TWO).locator('.sw')).toHaveText('Shown');
    }
    expect(sentHidden, 'nothing was sent').toEqual([]);
    expect(await rec(two), 'the saved activity is exactly as it was').toEqual(first);
    await boySees(true);

    // ---- Agreeing hides it in both, and only that; showing it asks too.
    await sw.click(); await t.locator('#dlgFoot button', { hasText: 'Hide in all 2 classes' }).click();
    await expect(row(TWO).locator('.sw')).toHaveText('Hidden');
    await expect(row(TWO).locator('.scope')).toHaveText('Hidden in all 2 classes');
    expect(await isHidden(two)).toBe(true); await boySees(false);
    await shot(t, '3-hidden-in-both');
    await page(SECOND); await expect(row(TWO).locator('.sw')).toHaveText('Hidden');
    await row(TWO).getByRole('button', { name: 'Show to students in all 2 classes' }).click();
    await expect(t.locator('#dlgTitle')).toHaveText(`Show "${TWO}" in 2 classes?`);
    await expect(t.locator('#dlgBody li')).toHaveCount(2);
    await shot(t, '4-showing-asks-too');
    await t.locator('#dlgFoot button', { hasText: 'Show in all 2 classes' }).click();
    await expect(row(TWO).locator('.sw')).toHaveText('Shown');
    await boySees(true);
    const last = await rec(two); expect(last[0].classIds).toEqual(first[0].classIds); expect(last[0].version).toBe(first[0].version);

    // ---- One class: one tap each way.
    await page(CLASS);
    await row(ONE).locator('.sw').click(); await expect(row(ONE).locator('.sw')).toHaveText('Hidden'); await expect(t.locator('#dlg')).toBeHidden();
    expect(await isHidden(one)).toBe(true);
    await row(ONE).locator('.sw').click(); await expect(row(ONE).locator('.sw')).toHaveText('Shown'); await expect(t.locator('#dlg')).toBeHidden();

    // ---- Archive hides from every class too: all three ways ask first, and Cancel, ✕ and Escape leave the folder and Shown as they were.
    const folder = (n: string) => t.locator('.fbtn', { hasText: n }), foot = (n: string) => t.locator('#dlgFoot button', { hasText: n });
    const ways: Record<string, () => Promise<void>> = {
      menu: () => menuAction(t, row(TWO), 'Archive'),
      drag: () => row(TWO).dragTo(folder('Archive')),
      folder: async () => { await menuAction(t, row(TWO), 'Move to folder'); await t.locator('#dlgBody button', { hasText: 'Archive' }).click(); },
    };
    let before = await rec(two);
    for (const [way, how] of [['menu', 'Cancel'], ['drag', 'Escape'], ['folder', '✕'], ['drag', 'Cancel']]) {
      await ways[way]();
      await expect(t.locator('#dlgTitle'), way).toHaveText(`Archive "${TWO}" in 2 classes?`);
      await expect(t.locator('#dlgBody li')).toHaveText([LABEL, SECOND_NAME]);
      await expect(foot('Cancel')).toBeFocused();
      if (way === 'menu') await shot(t, '7-archive-asks');
      if (how === 'Cancel') await foot('Cancel').click(); else if (how === '✕') await t.locator('#dlgX').click(); else await t.keyboard.press('Escape');
      await expect(t.locator('#dlg')).toBeHidden(); await expect(row(TWO).locator('.sw')).toHaveText('Shown');
    }
    expect(sentArchive, 'nothing was sent').toEqual([]);
    expect(await rec(two), 'folder, visibility and everything else as they were').toEqual(before);
    await expect(folder('Archive').locator('.ct')).toHaveText('(0)');
    await boySees(true);
    // The question at the three window sizes.
    for (const [w, h] of [[1024, 768], [1280, 720], [1366, 768]]) {
      await t.setViewportSize({ width: w, height: h }); await menuAction(t, row(TWO), 'Archive'); await expect(t.locator('#dlg .dlg')).toBeInViewport({ ratio: 1 });
      expect(await overlaps(t), `nothing overlaps in the archive question at ${w}`).toEqual([]); await t.keyboard.press('Escape');
    }
    // Agreeing, each way: archived and hidden for both classes, nothing else changed. Restoring asks nothing and leaves it hidden, as before.
    for (const way of Object.keys(ways)) {
      before = await rec(two);
      await ways[way](); await foot('Archive in all 2 classes').click();
      await expect(folder('Archive').locator('.ct'), way).toHaveText('(1)');
      const now = await rec(two); expect(now[0]).toEqual(before[0]); expect(now[1]).toEqual({ ...before[1], archived: true, hidden: true });
      await boySees(false);
      await page(SECOND); await folder('Archive').click(); await expect(row(TWO).locator('.scope')).toHaveText('Hidden in all 2 classes');
      if (way === 'drag') await shot(t, '8-archived-in-both');
      await menuAction(t, row(TWO), 'Restore from archive'); await expect(folder('Archive').locator('.ct')).toHaveText('(0)'); await expect(t.locator('#dlg')).toBeHidden();
      expect((await rec(two))[1]).toEqual({ ...before[1], hidden: true });
      await call(t, { action: 'update', id: two, hidden: false }); await page(CLASS); await boySees(true);
    }
    // One class: archived at once, by the menu and by dragging.
    for (const go of [() => menuAction(t, row(ONE), 'Archive'), () => row(ONE).dragTo(folder('Archive'))]) {
      await go(); await expect(folder('Archive').locator('.ct')).toHaveText('(1)'); await expect(t.locator('#dlg')).toBeHidden();
      expect((await rec(one))[1]).toMatchObject({ archived: true, hidden: true });
      await call(t, { action: 'update', id: one, hidden: false }); await page(CLASS);
    }

    // ---- A class of another teacher that has it too: counted, never named.
    await patch({ [`teacherAddons/profile/${two}/classIds/${OTHER}`]: true });
    await page(CLASS); await row(TWO).locator('.sw').click();
    await expect(t.locator('#dlgTitle')).toContainText('in 3 classes?');
    await expect(t.locator('#dlgBody li')).toHaveText([LABEL, SECOND_NAME, '1 other class not in your class list']);
    expect(await t.locator('body').innerText()).not.toContain(OTHER_NAME);
    await shot(t, '5-class-not-in-my-list-is-counted');
    await t.keyboard.press('Escape');
    await patch({ [`teacherAddons/profile/${two}/classIds/${OTHER}`]: null });

    // ---- Window sizes, the card and the question.
    await page(CLASS); await expect(row(TWO)).toBeVisible();
    for (const [w, h] of [[1024, 768], [1280, 720], [1366, 768]]) {
      await t.setViewportSize({ width: w, height: h }); await t.waitForTimeout(700);
      expect(await overlaps(t), `nothing overlaps at ${w}`).toEqual([]);
      await row(TWO).locator('.sw').click(); await expect(t.locator('#dlg .dlg')).toBeInViewport({ ratio: 1 });
      expect(await overlaps(t), `nothing overlaps in the question at ${w}`).toEqual([]);
      if (w === 1024) await shot(t, '6-small-window');
      await t.keyboard.press('Escape');
    }
    expect(errors, 'no page errors').toEqual([]);
  } finally {
    for (const id of made) await call(t, { action: 'delete', id }).catch(() => undefined);
    if (undo) await patch(undo);
    await tctx.close(); await sctx.close();
  }
});
