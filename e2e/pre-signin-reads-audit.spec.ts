import { test } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { PROJECT, CLASS_ID, DB_PORT, fictionalOwnerRules, serveSyntheticSite, closeSyntheticSite, configureBrowser } from './helpers/synthetic-firebase';

// Loads every page signed out against the real rules and records each Firebase read that was refused.
// A refused listener is cancelled for good, so a page that starts one before sign-in loses its data.
const SKIP = /backup|^tests\/|^e2e|^staging\/|^docs\/|^drafts|^preview|samples|^scripts\//;
const pages = execSync('git ls-files "*.html"', { encoding: 'utf8' }).split('\n').filter(f => f && !SKIP.test(f));
test('audit: pages signed out', async ({ browser }) => {
  test.setTimeout(900000);
  const env = await initializeTestEnvironment({ projectId: PROJECT, database: { host: '127.0.0.1', port: DB_PORT, rules: fictionalOwnerRules() } });
  const { server, origin } = await serveSyntheticSite();
  const out: Record<string, string[]> = {};
  for (const f of pages) {
    for (const q of ['', `?class=${CLASS_ID}`]) {
      const ctx = await browser.newContext(); const page = await ctx.newPage();
      const errors: string[] = [], failed: string[] = [], warns: string[] = [];
      await configureBrowser(page, errors, failed, 'owner');
      page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warns.push(m.text()); });
      try { await page.goto(`${origin}/${f}${q}`, { waitUntil: 'load', timeout: 20000 }); await page.waitForTimeout(2500); } catch (e) { warns.push('NAV ' + String(e).slice(0, 80)); }
      const denied = [...new Set(warns.filter(w => /permission_denied/i.test(w)).map(w => (w.match(/(?:for|at) (\/[^\s:]+)/) || [, w.slice(0, 120)])[1]))];
      if (denied.length) out[f + q] = denied;
      await ctx.close();
    }
  }
  fs.writeFileSync(process.env.AUDIT_OUT || 'test-results/pre-signin-denied.json', JSON.stringify(out, null, 2));
  await closeSyntheticSite(server); await env.cleanup();
});
