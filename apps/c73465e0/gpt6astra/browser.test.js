import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://localhost:8000');
  await page.waitForFunction(() => document.querySelectorAll('.object-row').length === 5);
  await page.locator('#save-world').click();
  assert.match(await page.locator('#status-text').textContent(), /World saved/);
  const original = await page.evaluate(() => localStorage.getItem('vibe-draw.world.v1'));
  await page.locator('[data-add="Group"]').click();
  await page.locator('#save-world').click();
  const saved = await page.evaluate(() => localStorage.getItem('vibe-draw.world.v1'));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#status-text').textContent.includes('World restored'));
  assert.equal(await page.locator('.object-row').count(), 6);
  assert.deepEqual(await page.evaluate(async () => { const { world } = await import('./app.js'); const { serializeWorld } = await import('./persistence.js'); return JSON.parse(serializeWorld(world.children)).objects; }), JSON.parse(saved).objects);
  await page.evaluate(() => localStorage.setItem('vibe-draw.world.v1', '{broken'));
  await page.locator('#load-world').click();
  assert.equal(await page.locator('.object-row').count(), 6);
  assert.match(await page.locator('#status-text').textContent(), /Could not load/);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#status-text').textContent.includes('Could not load'));
  assert.equal(await page.locator('.object-row').count(), 5);
  await page.locator('#clear-saved-world').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('vibe-draw.world.v1')), null);
  await page.locator('#save-world').click();
  await page.evaluate(async () => { const { addObject } = await import('./app.js'); const THREE = await import('three'); addObject(new THREE.PointLight()); });
  const before = await page.evaluate(() => localStorage.getItem('vibe-draw.world.v1'));
  await page.locator('#save-world').click();
  assert.match(await page.locator('#status-text').textContent(), /Unsupported object/);
  assert.equal(await page.evaluate(() => localStorage.getItem('vibe-draw.world.v1')), before);
  await page.locator('#load-world').click();
  const downloadPromise = page.waitForEvent('download'); await page.locator('#export').click(); const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'scene.gltf');
  const stream = await download.createReadStream(); let text = ''; for await (const chunk of stream) text += chunk;
  const gltf = JSON.parse(text); assert.equal(gltf.asset.version, '2.0'); assert.equal(gltf.scenes[0].nodes.length, 5);
  // Read pixels numerically only; do not capture or inspect screenshots.
  const pixels = await page.evaluate(() => { const c = document.querySelector('#three-container canvas'); const gl = c.getContext('webgl2'); const bytes = new Uint8Array(4 * gl.drawingBufferWidth * gl.drawingBufferHeight); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes); const colors = new Set(); for (let i = 0; i < bytes.length; i += 400) colors.add(bytes.slice(i, i + 3).join(',')); return colors.size; });
  assert(pixels > 30, '3D canvas has varied, nonblank pixels');
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(300);
    const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, controls: ['save-world', 'load-world', 'clear-saved-world'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { id, x: r.x, y: r.y, width: r.width, bottom: r.bottom }; }) }));
    assert(layout.scroll <= layout.width, 'No horizontal overflow'); console.log('Layout', viewport, layout);
  }
  assert.deepEqual(errors, []); console.log('Browser checks passed: reload, hierarchy, corruption, recovery, unsupported objects, glTF, canvas pixels, responsive layout.');
} finally { await browser.close(); }
