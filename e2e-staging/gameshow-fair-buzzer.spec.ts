import { test, expect } from '@playwright/test';
import { loadCredentials } from './staging-common';
import { A1, A2, buzzCall, dbOp, Show } from './gameshow-common';

// The boy who pressed first wins even when his buzz reaches the server second.
const SITE = String(process.env.FTT_GSFAIR_PREVIEW || '').replace(/\/$/, '');
const CLASS = process.env.FTT_GSFAIR_CLASS || '';
const ENABLED = !!SITE && !!loadCredentials() && /^TEST-[A-Z0-9-]+$/.test(CLASS) && !['TEST-ALEF', 'TEST-BEIS'].includes(CLASS);
const Q = [1, 2, 3, 4, 5, 6].map(n => ({ q: `Fair question ${n}?`, ans: 'x' }));

(ENABLED ? test : test.skip)('Game Show: the earliest press wins, made-up times are refused', async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const show = new Show(browser, CLASS, SITE);
  try {
    await show.open(Q, {});
    const t = show.teacher;
    const [fast, slow] = await Promise.all([show.boy(A1), show.boy(A2)]);
    const live = () => dbOp(t, 'get', show.live);
    const next = async (n: number) => {
      await t.getByRole('button', { name: 'Next ▶' }).click();
      for (const p of [fast, slow]) await expect(p.locator('#qtext')).toHaveText(Q[n].q);
      await expect.poll(async () => (await live()).buzzedBy ?? null).toBeNull();
      await fast.waitForTimeout(700);
    };
    await t.locator('#startGameShowBtn').click();
    await expect.poll(async () => (await live()).roundActive).toBe(true);
    await fast.waitForTimeout(500);

    // Refused: before the buzzer opened, in the future, not a time.
    const open = (await live()).buzzUnlockAt;
    expect(await buzzCall(fast, { action: 'buzz', pressedAt: open - 1000 }), 'before it opened').toBe(409);
    expect(await buzzCall(fast, { action: 'buzz', pressedAt: Date.now() + 60000 }), 'in the future').toBe(409);
    expect(await buzzCall(fast, { action: 'buzz', pressedAt: 'now' }), 'not a time').toBe(409);
    expect((await live()).buzzedBy ?? null).toBeNull();
    await buzzCall(slow, { action: 'buzz', pressedAt: open - 1000 }); // warms this boy's connection too

    // The slow boy's buzz is held back on its way to the server.
    const arrivals: string[] = [];
    let lag = 200;
    await slow.route('**/gameShowStudentAction', async r => { if (r.request().method() === 'POST') { await new Promise(d => setTimeout(d, lag)); arrivals.push('slow'); } await r.continue(); });
    await fast.route('**/gameShowStudentAction', async r => { if (r.request().method() === 'POST') arrivals.push('fast'); await r.continue(); });
    const race = async (name: string) => {
      arrivals.length = 0;
      const pressed = await slow.evaluate(() => { document.getElementById('buzzBtn')!.click(); return Date.now(); });
      const pressed2 = await fast.evaluate(() => { document.getElementById('buzzBtn')!.click(); return Date.now(); });
      expect(pressed2, 'the slow boy really pressed first').toBeGreaterThan(pressed);
      await expect.poll(async () => (await live()).buzzedBy ?? null, { timeout: 20000 }).toBe(A2);
      expect(arrivals, name + ': his buzz left last').toEqual(['fast', 'slow']);
      await expect(slow.locator('#status')).toContainText("You're first!");
      await expect(fast.locator('#status')).toContainText(A2 + ' buzzed in first.');
    };
    await next(1); await race('plain');
    await show.shot(slow, 'fair-1-slow-boy-pressed-first-wins'); await show.shot(fast, 'fair-1-fast-boy-pressed-second'); await show.shot(t, 'fair-1-teacher');
    await next(2); await race('plain again');

    // Same race with "Randomize the winner" on: the teacher screen picks, by press time.
    await dbOp(t, 'update', show.live, { revealDelayOn: true, revealDelaySeconds: 0.1, preferUnanswered: false });
    await expect(t.locator('#revealDelayToggle')).toBeChecked();
    await next(3); await race('teacher-picked');

    // A lone buzz still wins, and quickly.
    await dbOp(t, 'update', show.live, { revealDelayOn: false });
    await expect(t.locator('#revealDelayToggle')).not.toBeChecked();
    await next(4);
    await fast.locator('#buzzBtn').click();
    await expect(t.locator('#buzzedName')).toHaveText(A1, { timeout: 5000 });
  } finally { await show.close(); }
});
