// Renders the HTML mockups next to this file to PNG (1280x800). Run through the Playwright lock:
//   node scripts/pw-lock.cjs run <session> -- node docs/shorashim-revamp/render-mockups.cjs
const path = require('path');
const fs = require('fs');
const { chromium } = require('D:/GitHub/_pwtools/node_modules/playwright');
(async () => {
  const dir = path.join(__dirname, 'mockups');
  const out = path.join(__dirname, 'images');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  console.log('browser pid', browser.process && browser.process().pid);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const f of fs.readdirSync(dir).filter(n => /^\d\d-.*\.html$/.test(n))) {
    await page.goto('file:///' + path.join(dir, f).replace(/\\/g, '/'));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, f.replace('.html', '.png')) });
    console.log('ok', f);
  }
  await browser.close();
})();
