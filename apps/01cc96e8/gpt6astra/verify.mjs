import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], external = [];
page.on('pageerror', e => errors.push(e.message));
page.on('request', r => { if (!r.url().startsWith('http://localhost:8000')) external.push(r.url()); });
await page.goto('http://localhost:8000');
await page.waitForFunction(() => window.editor);
const result = await page.evaluate(() => {
  const e = window.editor;
  const original = JSON.parse(e.exportProject());
  const p = structuredClone(original);
  p.config.resolution = 16; p.config.seed = 123; p.config.size = 3;
  p.heightData = Array.from({ length: 256 }, (_, i) => 100 + i * 0.123456789012345);
  p.gridVisible = false;
  e.setMode('brush');
  const camera = e.getCamera().matrixWorld.toArray();
  for (let i = 0; i < 5; i++) e.importProject(JSON.stringify(p));
  const exported = JSON.parse(e.exportProject());
  const same = JSON.stringify(exported.heightData) === JSON.stringify(p.heightData);
  const preserved = JSON.stringify(camera) === JSON.stringify(e.getCamera().matrixWorld.toArray()) && e.getMode() === 'brush';
  const count = e.scene.children.filter(c => c.geometry?.type === 'PlaneGeometry').length;
  let rejected = 0;
  const invalid = ['', '{', JSON.stringify({...p, version:'9'}), JSON.stringify({...p,config:{}}), JSON.stringify({...p,gridVisible:1}), JSON.stringify({...p,heightData:[1]}), JSON.stringify({...p,heightData:p.heightData.map((h,i)=>i===0?null:h)}), JSON.stringify(p).replace('100,','1e999,')];
  for (const text of invalid) {
    try { e.importProject(text); } catch { rejected++; }
  }
  const unchanged = JSON.stringify(JSON.parse(e.exportProject()).heightData) === JSON.stringify(p.heightData);
  const brush = e.getBrushSystem();
  brush.setBrushSettings({size:500,strength:1,mode:'raise'});
  brush.modifyHeightmap(8,8); brush.updateTerrainMesh();
  const sculpted = JSON.parse(e.exportProject()).heightData;
  e.applyErosion({iterations:2});
  const eroded = JSON.parse(e.exportProject()).heightData;
  e.importProject(e.exportProject());
  return {same,preserved,count,rejected,unchanged,sculpted:JSON.stringify(sculpted)!==JSON.stringify(p.heightData),eroded:JSON.stringify(eroded)!==JSON.stringify(sculpted),roundtrip:JSON.stringify(eroded)===JSON.stringify(JSON.parse(e.exportProject()).heightData),png:e.exportHeightmap().startsWith('data:image/png'),original:original.heightData.length};
});
assert.deepEqual(result, {same:true,preserved:true,count:1,rejected:8,unchanged:true,sculpted:true,eroded:true,roundtrip:true,png:true,original:65536});
await page.locator('#projectFile').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
await page.waitForFunction(()=>document.querySelector('#projectMessage').textContent.includes('Import failed'));
const valid = await page.evaluate(()=>window.editor.exportProject());
await page.locator('#projectFile').setInputFiles({name:'restored.json',mimeType:'application/json',buffer:Buffer.from(valid)});
await page.waitForFunction(()=>document.querySelector('#projectMessage').textContent.includes('Imported restored.json'));
assert.equal(await page.locator('#seed').inputValue(), '123');
assert.equal(await page.locator('#resolution').inputValue(), '16');
assert.equal(await page.locator('#terrainSize').inputValue(), '3');
assert.equal(await page.locator('#gridToggle').isChecked(), false);
for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
  await page.setViewportSize(viewport);
  const layout = await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,canvas:document.querySelector('#canvas').getBoundingClientRect().toJSON(),aside:document.querySelector('aside').getBoundingClientRect().toJSON(),export:document.querySelector('#exportProject').getBoundingClientRect().toJSON()}));
  assert.equal(layout.overflow,false); assert.ok(layout.canvas.width>0 && layout.canvas.height>0); assert.ok(layout.export.right<=viewport.width);
  console.log(viewport, layout);
}
assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
console.log('PASS',result,'No browser errors or external requests.');
await browser.close();
