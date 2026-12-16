import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
import { setupReview, axes, byId } from './review.js';

const canvas = byId('canvas');
const holder = byId('canvas-holder');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
const initialView = { position: [2.4, 1.35, 5], target: [0.46, 0.09, -0.2] };
const asset = path => new URL(path, import.meta.url).href;

async function shader(path) {
    const response = await fetch(asset(path));
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.text();
}

async function init() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const outline = new OutlineEffect(renderer, {
        defaultColor: [0.018, 0.012, 0.026], defaultAlpha: 0.95, defaultThickness: 0.004
    });
    const plain = new THREE.Color(0x393947);
    const faces = ['posx', 'negx', 'posy', 'negy', 'posz', 'negz'];
    const sky = new THREE.CubeTextureLoader().load(
        faces.map(face => asset(`SantaMariaDeiMiracoli/${face}.jpg`)), texture => {
            texture.images = texture.images.map(image => {
                const tile = document.createElement('canvas');
                tile.width = tile.height = 512;
                const context = tile.getContext('2d');
                context.filter = 'blur(3px)';
                context.drawImage(image, -8, -8, 528, 528);
                return tile;
            });
            texture.needsUpdate = true;
            render();
        });
    scene.background = sky;
    scene.backgroundIntensity = 0.56;
    camera.position.fromArray(initialView.position);
    const controls = new ArcballControls(camera, canvas);
    controls.enableAnimations = false;
    controls.unsetMouseAction('WHEEL', 'SHIFT');
    controls.unsetMouseAction(1, 'SHIFT');
    controls.minDistance = 0.01;
    controls.maxDistance = 1000;

    function render() {
        controls.update();
        controls._gizmos.updateMatrix();
        outline.render(scene, camera);
        const inverse = camera.quaternion.clone().invert();
        const directions = axes.map(({ label, color }, index) => {
            const point = new THREE.Vector3().setComponent(index, 32).applyQuaternion(inverse);
            return { label, color, point };
        });
        byId('axes').innerHTML = `<svg viewBox="-42 -42 84 84">${directions.sort((first, second) => first.point.z - second.point.z)
            .map(({ label, color, point }) => `<line x2="${point.x}" y2="${-point.y}" stroke="${color}"/>
                <circle cx="${point.x}" cy="${-point.y}" r="10" fill="${color}"/><text x="${point.x}" y="${4-point.y}">${label}</text>`).join('')}</svg>`;
    }

    function restoreCamera(view, up = [0, 1, 0]) {
        camera.position.fromArray(view.position);
        camera.scale.setScalar(1);
        camera.up.set(0, 1, 0);
        controls.target.fromArray(view.target);
        controls.setCamera(camera);
        camera.up.fromArray(up);
        render();
    }

    function captureCamera() {
        return { position: camera.position.toArray(), target: controls._gizmos.position.toArray(), up: camera.up.toArray() };
    }

    controls.addEventListener('change', render);
    new ResizeObserver(() => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.39, 0.51 / camera.aspect)));
        camera.updateProjectionMatrix();
        render();
    }).observe(holder);
    restoreCamera(initialView);
    byId('home').onclick = () => restoreCamera(initialView);
    for (const [id, factor] of [['in', 0.82], ['out', 1 / 0.82]]) {
        byId(id).onclick = () => {
            const target = controls._gizmos.position;
            camera.position.sub(target).multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance).add(target);
            render();
            controls.updateMatrixState();
        };
    }
    byId('environment').onclick = event => {
        scene.background = scene.background === sky ? plain : sky;
        event.currentTarget.setAttribute('aria-pressed', scene.background === sky);
        render();
    };
    byId('expand').onclick = event => {
        const expanded = holder.classList.toggle('expanded');
        event.currentTarget.title = expanded ? 'Exit expanded view' : 'Expand viewer';
    };
    window.addEventListener('keydown', event => {
        if (event.key === 'Escape' && holder.classList.contains('expanded')) byId('expand').click();
    });

    const [geometry, vertexShader, fragmentShader] = await Promise.all([
        new STLLoader().loadAsync(asset('low_drogon-scaled.stl')), shader('shader.vert'), shader('shader.frag')
    ]);
    const material = new THREE.ShaderMaterial({
        vertexShader, fragmentShader,
        uniforms: { lightPosition: { value: new THREE.Vector4(0, 0, 1, 0) } }
    });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    setupReview(model => {
        mesh.position.fromArray(model.position);
        mesh.rotation.set(...model.rotationDeg.map(THREE.MathUtils.degToRad), 'XYZ');
        mesh.scale.setScalar(model.scale);
        render();
    }, captureCamera, restoreCamera);
    byId('loading').hidden = true;
}

init().catch(error => {
    byId('loading').textContent = `Viewer error: ${error.message}`;
    console.error(error);
});
