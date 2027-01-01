// Lien du modèle: https://www.thingiverse.com/thing:3084466
// Lien du skybox: https://www.humus.name/index.php?page=Cubemap&item=SantaMariaDeiMiracoli

"use strict";
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';

import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

let scene, camera, renderer, canvas;  // Bases pour le rendu Three.js
// Variable pour stocker la lumière directionnelle.
let directionalLight;
// Variable pour les contrôles de la caméra.
let controls;
// Variable pour le matériau à appliquer sur les objets 3D.
let material; 
// Variable pour l'effet de contour appliqué au modèle
let outlineEffect;
let modelMesh;
const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const BASELINE = { position: { x: 0, y: -1, z: 0 }, rotationDeg: { x: -90, y: 0, z: 0 }, scale: 0.04 };
const LIMITS = { position: 100, rotation: 36000, scaleMin: 0.001, scaleMax: 100, camera: 10000 };
const byId = id => document.getElementById(id);
const axes = ['x', 'y', 'z'];


function loadFile(filePath) {
    var result = null;
    var xmlhttp = new XMLHttpRequest();
    xmlhttp.open("GET", filePath, false);
    xmlhttp.send();
    if (xmlhttp.status==200) {
        result = xmlhttp.responseText;
    }
    return result;
}

/* Création de la scène 3D */
function createScene() {
    // Initialisation de la scène
    scene = new THREE.Scene();
    // Définition du fond de la scène avec une couleur blanche
    scene.background = new THREE.Color(0xffffff);

    // Ajout d'une caméra perspective avec un champ de vision de 75 degrés
    camera = new THREE.PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    // Positionnement de la caméra (x, y, z)
    camera.position.set(0, 0, 5);

    // Création et ajout d'une lumière directionnelle
    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0); // Lumière blanche avec intensité maximale
    directionalLight.position.set(0, 0, 1); // Position relative à la caméra pour suivre sa vue
    camera.add(directionalLight); // Ajout de la lumière directionnelle à la caméra

    // Ajout d'une lumière ambiante 
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3); // Lumière blanche avec faible intensité
    scene.add(ambientLight); // Ajout de la lumière ambiante à la scène

    scene.add(directionalLight); // Ajout de la lumière directionnelle à la scène
}


function createEnvironment() {
    // Création d'un chargeur de texture cubique pour charger les images du skybox
    const loader = new THREE.CubeTextureLoader();

    // Chargement des six images constituant la skybox.
    const textureCube = loader.load([
        './source/SantaMariaDeiMiracoli/posx.jpg', // face positive de l'axe x (droite)
        './source/SantaMariaDeiMiracoli/negx.jpg', // face négative de l'axe x (gauche)
        './source/SantaMariaDeiMiracoli/posy.jpg', // face positive de l'axe y (haut)
        './source/SantaMariaDeiMiracoli/negy.jpg', // face négative de l'axe y (bas)
        './source/SantaMariaDeiMiracoli/posz.jpg', // face positive de l'axe z (avant)
        './source/SantaMariaDeiMiracoli/negz.jpg'  // face négative de l'axe z (arrière)
    ]);

    // Application de la texture cubique comme arrière-plan de la scène
    scene.background = textureCube;
}


function createMaterial(vertShader, fragShader){
    var x = 0, y = 0, z = 1, w = 0.0; // coordonnees de la lumière
    // Création d'un objet contenant les uniformes pour le shader
    const uniforms = {
        // Direction de la lumière pour le calcul de l'éclairage dans le shader (normalisée pour une longueur unitaire)
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },

        // Position de la caméra pour le calcul de l'éclairage et des effets basés sur la vue
        viewPosition: { value: camera.position },
        lightPosition: { type: 'v4', value: new THREE.Vector4(x, y, z, w) }
    }

    // Création d'un matériau personnalisé utilisant les shaders fournis en param
    // Les uniforms sont passés aux shaders pour un comportement dynamique
    const toonShaderMaterial = new THREE.ShaderMaterial({
        vertexShader: vertShader,
        fragmentShader: fragShader,
        uniforms: uniforms
    })

    // Renvoi du matériau créé pour utilisation sur le modele
    return toonShaderMaterial
}


function animate() {
    requestAnimationFrame(animate);

    // Dessine la scène avec la caméra actuelle
    renderer.render(scene, camera);

    // Mise à jour des uniformes dans le matériau du shader
    if (material && material.uniforms && material.uniforms.lightDirection) {
        // Convertit la position de la lumière en direction relative à la caméra
        var lightDirection = directionalLight.position.clone().sub(camera.position).normalize();
        material.uniforms.lightDirection.value = lightDirection;
    }

    // Ajoute la caméra à la scène
    scene.add(camera); 

    // Met à jour les contrôles de la caméra
    controls.update();


    // Dessiner un contour autour du modele
    outlineEffect.render(scene, camera);
}


function loadSTLModel() {
    const loader = new STLLoader();

    // Chargement du modèle STL
    loader.load('./source/low_drogon-scaled.stl', function (geometry) {

        // Charger les shader depuis les fichiers
        const vertexShaderSource = loadFile("./source/shader.vert");
        const fragmentShaderSource = loadFile("./source/shader.frag");

        // Création du matériau shader à partir des sources chargées
        material = createMaterial(vertexShaderSource, fragmentShaderSource);

        // Création d'un mesh en utilisant la géométrie du modèle STL et le matériau shader
        const mesh = new THREE.Mesh(geometry, material);
        modelMesh = mesh;

        // Redimensionnement et positionnement du modèle
        mesh.scale.set(BASELINE.scale, BASELINE.scale, BASELINE.scale);
        // Rotation pour orienter correctement le modèle
        mesh.rotation.set(-Math.PI / 2, 0, 0);
        // Positionnement du modèle dans la scène
        mesh.position.set(BASELINE.position.x, BASELINE.position.y, BASELINE.position.z);
        refreshPoseFields();

        // Ajout du modèle à la scène
        scene.add(mesh);
    });
}



function init() {
    try {
        canvas = document.getElementById("canvas");
        renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true});
        renderer.setSize( canvas.clientWidth, canvas.clientHeight );

        // Initialiser OutlineEffect avec le renderer
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000), // Couleur noire pour le contour
            defaultAlpha: 0.8, // Opacité du contour 
            defaultThickness: 0.01 // Épaisseur du contour
        });
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML="<p><b>Sorry, an error occurred:<br>" +
            e + "</b></p>";
        return;
    }
    
    // Création de la scène 3D
    createScene();
    createEnvironment();

    loadSTLModel();
    controls = new ArcballControls(camera, renderer.domElement);
    setupPoseReview();

    // Animation de la scèene (appelée toutes les 30 ms)
    animate();
}

init();

function showMessage(message, isError = false) {
    const el = byId('message');
    el.textContent = message;
    el.classList.toggle('error', isError);
}
function cloneJSON(value) { return JSON.parse(JSON.stringify(value)); }
function readBookmarks() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.bookmarks)) throw new Error('Stored bookmark data is invalid.');
    return parsed.bookmarks;
}
function writeBookmarks(bookmarks) { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, bookmarks })); }
function captureBookmark(name) {
    return { version: 1, name, model: captureModel(), camera: { position: vectorObject(camera.position), target: vectorObject(controls.target) } };
}
function vectorObject(v) { return { x: v.x, y: v.y, z: v.z }; }
function captureModel() {
    return { position: vectorObject(modelMesh.position), rotationDeg: { x: THREE.MathUtils.radToDeg(modelMesh.rotation.x), y: THREE.MathUtils.radToDeg(modelMesh.rotation.y), z: THREE.MathUtils.radToDeg(modelMesh.rotation.z) }, scale: modelMesh.scale.x };
}
function refreshPoseFields() {
    if (!modelMesh) return;
    document.querySelectorAll('[data-pose]').forEach(input => {
        const kind = input.dataset.pose;
        input.value = kind === 'scale' ? modelMesh.scale.x : kind === 'position' ? modelMesh.position[input.dataset.axis] : THREE.MathUtils.radToDeg(modelMesh.rotation[input.dataset.axis]);
    });
}
function applyModel(model) {
    modelMesh.position.set(model.position.x, model.position.y, model.position.z);
    const r = model.rotationDeg;
    modelMesh.rotation.set(THREE.MathUtils.degToRad(r.x), THREE.MathUtils.degToRad(r.y), THREE.MathUtils.degToRad(r.z), 'XYZ');
    modelMesh.scale.setScalar(model.scale);
    refreshPoseFields();
}
function applyBookmark(bookmark) {
    applyModel(bookmark.model);
    camera.position.set(bookmark.camera.position.x, bookmark.camera.position.y, bookmark.camera.position.z);
    controls.target.set(bookmark.camera.target.x, bookmark.camera.target.y, bookmark.camera.target.z);
    controls.update();
    camera.updateProjectionMatrix();
}
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function exactKeys(value, keys, label) {
    if (!isPlainObject(value) || Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k))) throw new Error(`${label} must contain exactly: ${keys.join(', ')}.`);
}
function finiteNumber(value, label, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number.`);
    if (value < min || value > max) throw new Error(`${label} must be between ${min} and ${max}.`);
    return value;
}
function validateVector(value, label, limit) {
    exactKeys(value, ['x','y','z'], label);
    return { x: finiteNumber(value.x, `${label} X`, -limit, limit), y: finiteNumber(value.y, `${label} Y`, -limit, limit), z: finiteNumber(value.z, `${label} Z`, -limit, limit) };
}
function validateBookmark(value) {
    exactKeys(value, ['version','name','model','camera'], 'Bookmark');
    if (value.version !== 1) throw new Error('Bookmark version must be 1.');
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 80) throw new Error('Name must contain 1 to 80 non-space characters.');
    exactKeys(value.model, ['position','rotationDeg','scale'], 'Model');
    const position = validateVector(value.model.position, 'Model position', LIMITS.position);
    const rotationDeg = validateVector(value.model.rotationDeg, 'Model rotation', LIMITS.rotation);
    const scale = finiteNumber(value.model.scale, 'Scale', LIMITS.scaleMin, LIMITS.scaleMax);
    exactKeys(value.camera, ['position','target'], 'Camera');
    const cameraPosition = validateVector(value.camera.position, 'Camera position', LIMITS.camera);
    const target = validateVector(value.camera.target, 'Camera target', LIMITS.camera);
    const distanceSq = (cameraPosition.x-target.x)**2 + (cameraPosition.y-target.y)**2 + (cameraPosition.z-target.z)**2;
    if (distanceSq < 1e-6) throw new Error('Camera position and target must not coincide.');
    return { version: 1, name: value.name.trim(), model: { position, rotationDeg, scale }, camera: { position: cameraPosition, target } };
}
function syncBookmarkList(selectName) {
    const select = byId('bookmarks');
    const list = readBookmarks();
    select.replaceChildren();
    list.forEach(item => { const option = document.createElement('option'); option.value = item.name; option.textContent = item.name; select.append(option); });
    if (selectName && list.some(item => item.name === selectName)) select.value = selectName;
    byId('bookmark-name').value = select.value || '';
}
function selectedBookmark() { return readBookmarks().find(item => item.name === byId('bookmarks').value); }
function setupPoseReview() {
    try { syncBookmarkList(); } catch (error) { showMessage(error.message, true); }
    document.querySelectorAll('[data-pose]').forEach(input => input.addEventListener('input', () => {
        if (!modelMesh) return;
        const val = Number(input.value);
        const kind = input.dataset.pose, axis = input.dataset.axis;
        const min = kind === 'scale' ? LIMITS.scaleMin : kind === 'rotationDeg' ? -LIMITS.rotation : -LIMITS.position;
        const max = kind === 'scale' ? LIMITS.scaleMax : kind === 'rotationDeg' ? LIMITS.rotation : LIMITS.position;
        if (input.value.trim() === '' || !Number.isFinite(val) || val < min || val > max) { showMessage(`Enter a value between ${min} and ${max}.`, true); return; }
        if (kind === 'scale') modelMesh.scale.setScalar(val);
        else if (kind === 'position') modelMesh.position[axis] = val;
        else modelMesh.rotation[axis] = THREE.MathUtils.degToRad(val);
        showMessage('Pose updated.');
    }));
    byId('reset').addEventListener('click', () => { applyModel(cloneJSON(BASELINE)); showMessage('Baseline pose restored.'); });
    byId('bookmarks').addEventListener('change', () => {
        try { const item = selectedBookmark(); if (item) { applyBookmark(validateBookmark(item)); byId('bookmark-name').value = item.name; showMessage(`Applied “${item.name}”.`); } }
        catch (e) { showMessage(e.message, true); }
    });
    byId('save').addEventListener('click', () => {
        try {
            const name = byId('bookmark-name').value.trim();
            if (!name || name.length > 80) throw new Error('Enter a name of 1 to 80 characters.');
            const list = readBookmarks(), idx = list.findIndex(item => item.name === name);
            if (idx >= 0 && !window.confirm(`Overwrite bookmark “${name}”?`)) return;
            const item = validateBookmark(captureBookmark(name));
            if (idx >= 0) list[idx] = item; else list.push(item);
            writeBookmarks(list); syncBookmarkList(name); showMessage(`Saved “${name}”.`);
        } catch (e) { showMessage(e.message, true); }
    });
    byId('apply').addEventListener('click', () => { try { const item = selectedBookmark(); if (!item) throw new Error('Select a bookmark first.'); applyBookmark(validateBookmark(item)); showMessage(`Applied “${item.name}”.`); } catch(e) { showMessage(e.message, true); } });
    byId('delete').addEventListener('click', () => {
        try { const name = byId('bookmarks').value; if (!name) throw new Error('Select a bookmark first.'); if (!window.confirm(`Delete bookmark “${name}”?`)) return; const list = readBookmarks().filter(item => item.name !== name); writeBookmarks(list); syncBookmarkList(); showMessage(`Deleted “${name}”.`); } catch(e) { showMessage(e.message, true); }
    });
    byId('export').addEventListener('click', () => { try { const item = selectedBookmark(); if (!item) throw new Error('Select a bookmark first.'); byId('json').value = JSON.stringify(validateBookmark(item), null, 2); showMessage(`Exported “${item.name}” as JSON.`); } catch(e) { showMessage(e.message, true); } });
    byId('import').addEventListener('click', () => {
        try {
            const item = validateBookmark(JSON.parse(byId('json').value));
            const list = readBookmarks(), idx = list.findIndex(existing => existing.name === item.name);
            if (idx >= 0 && !window.confirm(`Overwrite bookmark “${item.name}”?`)) return;
            if (idx >= 0) list[idx] = item; else list.push(item);
            writeBookmarks(list); syncBookmarkList(item.name); applyBookmark(item); byId('bookmark-name').value = item.name; showMessage(`Imported and applied “${item.name}”.`);
        } catch(e) { showMessage(`Import failed: ${e instanceof SyntaxError ? 'Malformed JSON.' : e.message}`, true); }
    });
}
