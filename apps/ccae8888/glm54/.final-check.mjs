import { chromium } from '/opt/web3dbench/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
for (const [name, w, h] of [['desktop',1440,900],['mobile',390,844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `/tmp/final-${name}-3s.png` });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `/tmp/final-${name}-6s.png` });
  const galleryTop = await page.evaluate(() => document.querySelector('#work').offsetTop);
  const galleryH = await page.evaluate(() => document.querySelector('#work').offsetHeight - window.innerHeight);
  await page.evaluate(([top, h]) => window.scrollTo(0, top + h * 0.25), [galleryTop, galleryH]);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `/tmp/final-${name}-gallery.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(name, '| errors:', errs.length, '| horizontal overflow:', overflow, '|', JSON.stringify(errs.slice(0,4)));
  await page.close();
}
await browser.close();
