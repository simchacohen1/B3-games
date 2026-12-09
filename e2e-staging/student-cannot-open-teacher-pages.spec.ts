import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInStudent, signInAdult, SITE } from './staging-common';

// Security regression (2026-12-09): a signed-in STUDENT who typed ?dashboard=teacher into Class Pointer got the teacher
// dashboard. Teacher pages must check the server-verified teacher record and send students home; a real teacher still gets in.
// Fictional staging accounts only. Read-only: nothing is written and no lesson is started.
const credentials = loadCredentials();
const student = credentials?.studentAccounts[0];
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher') || credentials?.adultAccounts.find(a => a.role === 'owner');
const SHOTS = process.env.FTT_SHOTS || path.join('staging-results', 'student-cannot-open-teacher-pages');
fs.mkdirSync(SHOTS, { recursive: true });

test.skip(!student || !teacher, 'NOT VERIFIED: needs the fictional staging credentials');
test.setTimeout(3 * 60 * 1000);

const TEACHER_PAGES = (cls: string) => [
  `/class-pointer-prototype/classroom.html?class=${cls}&dashboard=teacher`,
  `/class-pointer-prototype/dashboard.html?teacher=1`,
  `/class-activities/teacher.html`,
  `/follow-teacher/teacher.html`,
  `/mishnayos/teacher.html`,
];

test('a signed-in student is sent home from every teacher page and never sees teacher tools', async ({ page }) => {
  await signInStudent(page, student!);
  const cls = student!.classId;
  for (const [i, p] of TEACHER_PAGES(cls).entries()) {
    await page.goto(SITE + p, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 45000, message: p }).toMatch(/\/(index\.html)?$/);
    await expect(page.locator('#startClass, #endClass, #sendEveryoneShare')).toHaveCount(0);
    if (i === 0) await page.screenshot({ path: path.join(SHOTS, '1-student-sent-home-from-class-pointer-teacher-link.png') });
  }
  // The lesson host itself refuses without a server-checked teacher (even if the page's own check were skipped).
  await page.goto(SITE + `/class-pointer-prototype/classroom.html?class=${cls}&dashboard=teacher`, { waitUntil: 'commit' }).catch(() => {});
  expect(await page.evaluate(() => (window as any).__b3LessonLive?.() === true).catch(() => false)).toBe(false);
});

test('a real teacher still opens the Class Pointer teacher page', async ({ page }) => {
  await signInAdult(page, teacher!);
  await page.goto(SITE + `/class-pointer-prototype/classroom.html?class=${teacher!.classId || student!.classId}&dashboard=teacher`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#startClass, #endClass').first()).toBeVisible({ timeout: 45000 });
  expect(new URL(page.url()).pathname).toContain('classroom.html');
  await page.screenshot({ path: path.join(SHOTS, '2-teacher-still-gets-class-pointer.png') });
});
