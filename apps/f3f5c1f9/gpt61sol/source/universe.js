import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
const KEY = 'sketchsphere.pose-review.v1';
const baseline = { position: [0,-1,0], rotationDeg: [-90,0,0], scale: 0.04 };
let pose = structuredClone(baseline), mesh, camera, controls, renderer, bookmarks = [], selected = '';
const $ = id => document.getElementById(id);
function report(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }
function exact(value, keys, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value,k))) throw Error(`${label}: expected exactly ${keys.join(', ')}.`);
}
function vector(value, bound, label) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= bound)) throw Error(`${label}: use three finite numbers between -${bound} and ${bound}.`);
}
function validateModel(model) {
    exact(model, ['position','rotationDeg','scale'], 'Model');
    vector(model.position, 100, 'Position'); vector(model.rotationDeg, 360, 'Rotation');
    if (typeof model.scale !== 'number' || !Number.isFinite(model.scale) || model.scale < 0.001 || model.scale > 10) throw Error('Scale must be between 0.001 and 10.');
}
function validate(value) {
    exact(value, ['version','name','model','camera'], 'Bookmark');
    if (value.version !== 1) throw Error('Version must be 1.');
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 80) throw Error('Name must contain 1 to 80 characters.');
    validateModel(value.model); exact(value.camera, ['position','target'], 'Camera');
    vector(value.camera.position, 100, 'Camera position'); vector(value.camera.target, 100, 'Camera target');
    if (Math.hypot(...value.camera.position.map((n,i) => n-value.camera.target[i])) < 0.001) throw Error('Camera position and target must be at least 0.001 apart.');
    return {...structuredClone(value), name: value.name.trim()};
}
function applyPose(value) {
    pose = structuredClone(value);
    if (mesh) {
        mesh.position.fromArray(pose.position);
        mesh.rotation.set(...pose.rotationDeg.map(THREE.MathUtils.degToRad), 'XYZ');
        mesh.scale.setScalar(pose.scale); mesh.updateMatrixWorld(true);
    }
    document.querySelectorAll('[data-pose]').forEach(input => {
        input.value = input.dataset.pose === 'scale' ? pose.scale : pose[input.dataset.pose][Number(input.dataset.axis)];
        input.removeAttribute('aria-invalid');
    });
}
function applyBookmark(bookmark) {
    applyPose(bookmark.model);
    // Discard control inertia and rebuild its state from absolute saved values.
    controls.dispose(); camera.position.fromArray(bookmark.camera.position); camera.up.set(0,1,0); camera.zoom = 1; camera.updateProjectionMatrix();
    controls = new ArcballControls(camera, renderer.domElement);
    controls.target.fromArray(bookmark.camera.target); controls.setCamera(camera); controls.update(); configureControls();
}
function configureControls() {
    controls.setGizmosVisible(false);
    // Three r160 pans the gizmo center without synchronizing its public target.
    controls.addEventListener('change', () => controls.target.copy(controls._gizmos.position));
}
function refresh() {
    $('bookmarks').replaceChildren(new Option('Select a bookmark', ''), ...bookmarks.map(b => new Option(b.name,b.name)));
    $('bookmarks').value = selected; $('delete').disabled = $('export').disabled = !selected;
    $('bookmark-count').textContent = String(bookmarks.length).padStart(2,'0');
}
function persist(items, selection) {
    localStorage.setItem(KEY, JSON.stringify({version:1, selected:selection, bookmarks:items}));
    bookmarks = items; selected = selection; refresh();
}
function store(bookmark) {
    if (bookmarks.some(b => b.name === bookmark.name) && !confirm(`Overwrite bookmark "${bookmark.name}"?`)) return false;
    persist([...bookmarks.filter(b => b.name !== bookmark.name),bookmark],bookmark.name); $('name').value = bookmark.name; return true;
}
document.querySelectorAll('[data-pose]').forEach(input => input.addEventListener('input', () => {
    try {
        const candidate = structuredClone(pose);
        if (!input.value.trim()) throw Error('Enter a numeric value.');
        const value = Number(input.value);
        if (input.dataset.pose === 'scale') candidate.scale = value; else candidate[input.dataset.pose][Number(input.dataset.axis)] = value;
        validateModel(candidate); applyPose(candidate); report('Pose updated.');
    } catch (error) { input.setAttribute('aria-invalid','true'); report(error.message,true); }
}));
$('reset').onclick = () => { applyPose(baseline); report('Startup pose restored.'); };
$('save').onclick = () => {
    try {
        const bookmark = validate({version:1,name:$('name').value,model:pose,camera:{position:camera.position.toArray(),target:controls.target.toArray()}});
        if (store(bookmark)) report(`Saved "${bookmark.name}".`);
    } catch (error) { report(error.message,true); }
};
$('bookmarks').onchange = () => {
    try {
        const name = $('bookmarks').value; persist(bookmarks,name);
        const bookmark = bookmarks.find(b => b.name === name);
        if (bookmark) { applyBookmark(bookmark); $('name').value = name; report(`Restored "${name}".`); }
    } catch (error) { $('bookmarks').value = selected; report(error.message,true); }
};
$('delete').onclick = () => {
    if (!selected || !confirm(`Delete bookmark "${selected}"?`)) return;
    try { persist(bookmarks.filter(b => b.name !== selected),''); report('Bookmark deleted.'); } catch (error) { report(error.message,true); }
};
$('export').onclick = () => {
    const bookmark = bookmarks.find(b => b.name === selected); if (!bookmark) return;
    $('json').value = JSON.stringify(bookmark,null,2);
    const url = URL.createObjectURL(new Blob([$('json').value],{type:'application/json'}));
    const link = document.createElement('a'); link.href = url; link.download = `${bookmark.name.replace(/[^a-z0-9_-]/gi,'_')}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000); report('Bookmark JSON exported.');
};
$('import').onclick = () => {
    try {
        let value; try { value = JSON.parse($('json').value); } catch { throw Error('Invalid JSON. Check the pasted document.'); }
        const bookmark = validate(value);
        if (store(bookmark)) { applyBookmark(bookmark); report(`Imported "${bookmark.name}".`); }
    } catch (error) { report(error.message,true); }
};
async function init() {
    const canvas = $('canvas'); renderer = new THREE.WebGLRenderer({canvas,antialias:true}); renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    const scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(75,1,0.1,1000); camera.position.set(0,0,5);
    controls = new ArcballControls(camera,canvas); configureControls();
    const effect = new OutlineEffect(renderer,{defaultColor:[0,0,0],defaultAlpha:0.8,defaultThickness:0.01});
    const asset = path => new URL(path,import.meta.url).href;
    scene.background = new THREE.CubeTextureLoader().load(['posx','negx','posy','negy','posz','negz'].map(face => asset(`SantaMariaDeiMiracoli/${face}.jpg`)));
    const resize = () => { const {width,height} = canvas.parentElement.getBoundingClientRect(); renderer.setSize(width,height,false); camera.aspect = width/height; camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(canvas.parentElement); resize(); applyPose(baseline);
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const data = JSON.parse(raw); exact(data,['version','selected','bookmarks'],'Stored review');
            if (data.version !== 1 || !Array.isArray(data.bookmarks) || typeof data.selected !== 'string') throw Error('Invalid stored review.');
            const loaded = data.bookmarks.map(validate);
            if (new Set(loaded.map(b => b.name)).size !== loaded.length || (data.selected && !loaded.some(b => b.name === data.selected))) throw Error('Invalid stored selection.');
            bookmarks = loaded; selected = data.selected;
            const saved = bookmarks.find(b => b.name === selected); if (saved) { applyBookmark(saved); $('name').value = saved.name; }
        }
    } catch (error) { report(`Could not restore bookmarks: ${error.message}`,true); }
    refresh(); renderer.setAnimationLoop(() => { controls.update(); effect.render(scene,camera); });
    const [geometry,vertexShader,fragmentShader] = await Promise.all([
        new STLLoader().loadAsync(asset('low_drogon-scaled.stl')),
        fetch(asset('shader.vert')).then(r => { if (!r.ok) throw Error('Shader unavailable'); return r.text(); }),
        fetch(asset('shader.frag')).then(r => { if (!r.ok) throw Error('Shader unavailable'); return r.text(); })
    ]);
    const material = new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:{lightPosition:{value:new THREE.Vector4(0,0,1,0)}}});
    mesh = new THREE.Mesh(geometry,material); scene.add(mesh); applyPose(pose); $('loading').textContent = 'LOCAL ASSETS / READY';
}
init().catch(error => { report(`Viewer error: ${error.message}`,true); $('loading').textContent = 'LOAD ERROR'; });
