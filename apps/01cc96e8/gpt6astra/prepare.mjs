import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
// Emit committed browser modules; the served site never needs a build step.
for (const dir of ['', 'core', 'ui']) {
  const root = path.join('source/src', dir);
  fs.mkdirSync(path.join('app', dir), { recursive: true });
  for (const name of fs.readdirSync(root).filter(n => n.endsWith('.ts'))) {
    let js = ts.transpileModule(fs.readFileSync(path.join(root, name), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
    js = js.replace(/from '(\.[^']+)'/g, (_, value) => `from '${value}.js'`);
    fs.writeFileSync(path.join('app', dir, name.replace('.ts', '.js')), js);
  }
}
const original = fs.readFileSync('source/index.html', 'utf8');
let controls = original.split('<div id="controls">')[1].split('<!-- Independent Export Panel -->')[0];
controls = controls.replace(/<div class="param-desc">[\s\S]*?<\/div>/g, '').replace(/<div class="control-item" style="font-size:[\s\S]*?<\/div>/g, '').replace(/[🎲🏔️🏜️🌧️🏞️]/gu, '');
controls = controls.replace('id="randomizeSeed"', 'title="Randomize seed" aria-label="Randomize seed" id="randomizeSeed"').replace(/(<button[^>]*id="randomizeSeed"[^>]*>).*?(<\/button>)/s, '$1&#9858;$2');
controls = controls.replace(/<label>([^<]+)<\/label>\s*<input([^>]*id="([^"]+)"[^>]*)>/g, '<label for="$3">$1</label><input$2>');
const extra = `<div class="control-group"><h3>Terrain setup</h3><div class="control-item"><label for="terrainType">Landscape</label><select id="terrainType">${['continental','island_chain','mountain_range','valley_system','plateau','coastal','desert','volcanic','glacier','canyon'].map(x=>`<option value="${x}">${x.replaceAll('_',' ')}</option>`).join('')}</select></div><div class="control-item"><label for="resolution">Resolution</label><input id="resolution" type="number" min="2" max="256" value="256"></div><label class="check"><input type="checkbox" id="advancedMode" checked> Advanced generation</label></div>`;
fs.writeFileSync('index.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Weltbuilder | Terrain Studio</title><link rel="stylesheet" href="style.css"><script type="importmap">{"imports":{"three":"../../../vendor/three/build/three.module.js","three/addons/":"../../../vendor/three/examples/jsm/"}}</script></head><body><header><div class="brand"><span class="brand-mark">W</span><strong>Weltbuilder</strong><span class="studio">TERRAIN STUDIO</span></div><div class="project-actions"><button id="importProject">Import Project</button><button id="exportProject">Export Project</button><input id="projectFile" type="file" accept=".json,application/json" hidden></div></header><main><section id="viewport"><canvas id="canvas"></canvas><div class="viewport-top"><span class="scene-name"><i></i> Untitled landscape</span><button id="modeToggle">Mode: Orbit</button></div><div id="preview"><span>HEIGHTFIELD</span></div><div class="viewport-bottom"><span>Perspective <b> / </b> Shaded</span><label><input type="checkbox" id="gridToggle" checked> Grid</label></div><div id="projectMessage" role="status" aria-live="polite"></div></section><aside><div class="inspector-title"><span>Landscape</span><span class="badge">PROCEDURAL</span></div><div id="controls">${controls.replace(/<div class="control-item">\s*<label>\s*<input type="checkbox" id="gridToggle"[\s\S]*?<\/div>/, '').replace(/<\/div>\s*$/, '')}${extra}</div><div class="export-footer"><button id="exportHeightmap">Export Heightmap <span>PNG</span></button></div></aside></main><footer><span><i></i> Local workspace</span><span>WELTBUILDER <b> / </b> 1.0</span></footer><script type="module" src="app/main.js"></script></body></html>`);
