import { test } from '@playwright/test';
import { loadCredentials } from './staging-common';
test('diag shape', async () => {
  const c = loadCredentials();
  const cnt: Record<string, number> = {};
  for (const s of c?.studentAccounts || []) cnt['student:' + s.classId + ':' + (s.name || '').replace(/\d+$/, '#')] = (cnt['student:' + s.classId + ':' + (s.name || '').replace(/\d+$/, '#')] || 0) + 1;
  for (const a of c?.adultAccounts || []) cnt['adult:' + a.role + ':' + a.classId] = (cnt['adult:' + a.role + ':' + a.classId] || 0) + 1;
  console.log('SHAPE ' + JSON.stringify({ loaded: !!c, cnt, env: { p: !!process.env.FTT_ACTIVITIES_PREVIEW } }));
});
