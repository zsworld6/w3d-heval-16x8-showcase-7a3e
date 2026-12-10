import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const noise = window.noise;
const NOISE_SEED = 1337;
const NOISE_OCTAVES = 5;
const TIME_NOISE_SCALE = 0.2;
const TERRAIN_HALF_SIZE = 10;
const POST_BASE_OFFSET = 0.18;
const MIN_POST_SEPARATION = 3;
const EPSILON = 1e-6;
const INITIAL_POSTS = Object.freeze([
	{ id: 'survey-1', x: -4.5, y: -3.0 },
	{ id: 'survey-2', x: 3.8, y: -4.5 },
	{ id: 'survey-3', x: 1.8, y: 4.8 }
]);
const READY_MESSAGE = 'Ready. Bounds ±10 · minimum separation 3.0.';

noise.seed(NOISE_SEED);

const dom = {
	viewport: document.getElementById('viewport'),
	runStatus: document.getElementById('run-status'),
	timeReadout: document.getElementById('time-readout'),
	timeInput: document.getElementById('time-input'),
	applyTime: document.getElementById('apply-time'),
	pause: document.getElementById('pause-btn'),
	resume: document.getElementById('resume-btn'),
	postList: document.getElementById('post-list'),
	selectedPost: document.getElementById('selected-post'),
	selectedCoords: document.getElementById('selected-coords'),
	selectedHeight: document.getElementById('selected-height'),
	moveX: document.getElementById('move-x'),
	moveY: document.getElementById('move-y'),
	moveSelected: document.getElementById('move-selected'),
	resetSurvey: document.getElementById('reset-survey'),
	message: document.getElementById('error-message')
};

const posts = INITIAL_POSTS.map((post) => ({ ...post }));
let selectedPostId = INITIAL_POSTS[0].id;
let controlledTime = 0;
let paused = false;
let lastFrameTimestamp = null;

const scene = new THREE.Scene();
scene.name = 'terrain-survey-scene';

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 10000);
camera.position.set(0, -22, 32);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setClearColor(0xffffff);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
dom.viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -3.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.update();

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

const terrainGeometry = new THREE.PlaneGeometry(20, 20, 100, 100);
terrainGeometry.attributes.position.setUsage(THREE.DynamicDrawUsage);

const material = new THREE.MeshStandardMaterial({
	color: 0x77aa33,
	side: THREE.DoubleSide,
	wireframe: false
});

const terrainMesh = new THREE.Mesh(terrainGeometry, material);
terrainMesh.name = 'terrain';
terrainMesh.rotation.x = Math.PI / 2;
terrainMesh.rotation.x += 0.3;
scene.add(terrainMesh);

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-markers';
terrainMesh.add(markerGroup);

function cylinderAlongZ(radiusTop, radiusBottom, height, radialSegments) {
	const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments);
	geometry.rotateX(Math.PI / 2);
	geometry.translate(0, 0, height / 2);
	return geometry;
}

const postGeometries = {
	base: cylinderAlongZ(0.38, 0.42, 0.16, 24),
	stem: cylinderAlongZ(0.075, 0.1, 1.25, 12),
	pick: cylinderAlongZ(0.55, 0.55, 2.2, 12),
	sphere: new THREE.SphereGeometry(0.25, 20, 14),
	octahedron: new THREE.OctahedronGeometry(0.36),
	ring: new THREE.TorusGeometry(0.48, 0.06, 10, 32),
	beacon: new THREE.ConeGeometry(0.16, 0.48, 5)
};
postGeometries.stem.translate(0, 0, 0.16);
postGeometries.pick.translate(0, 0, 0.02);
postGeometries.beacon.rotateX(Math.PI / 2);

const postMaterials = {
	base: new THREE.MeshStandardMaterial({ color: 0x213b42, roughness: 0.6, metalness: 0.1 }),
	stem: new THREE.MeshStandardMaterial({ color: 0x304f56, roughness: 0.45, metalness: 0.2 }),
	head: new THREE.MeshStandardMaterial({ color: 0xffc65a, roughness: 0.42, emissive: 0x4a2a00, emissiveIntensity: 0.2 }),
	selectedBase: new THREE.MeshStandardMaterial({ color: 0xe9fcf6, roughness: 0.4, metalness: 0.18 }),
	selectedStem: new THREE.MeshStandardMaterial({ color: 0xf1fff9, roughness: 0.3, metalness: 0.15, emissive: 0x174b42, emissiveIntensity: 0.25 }),
	selectedHead: new THREE.MeshStandardMaterial({ color: 0x78e7b4, roughness: 0.3, emissive: 0x145743, emissiveIntensity: 0.45 }),
	beacon: new THREE.MeshStandardMaterial({ color: 0xc5f267, roughness: 0.35, emissive: 0x3f5a08, emissiveIntensity: 0.35 })
};

const pickMaterial = new THREE.MeshBasicMaterial({
	transparent: true,
	opacity: 0,
	depthWrite: false,
	side: THREE.DoubleSide
});
pickMaterial.colorWrite = false;

function createPostView(post) {
	const group = new THREE.Group();
	group.name = post.id;
	group.userData.postId = post.id;

	const base = new THREE.Mesh(postGeometries.base, postMaterials.base);
	base.name = `${post.id}-base`;

	const stem = new THREE.Mesh(postGeometries.stem, postMaterials.stem);
	stem.name = `${post.id}-stem`;

	const neutralHead = new THREE.Mesh(postGeometries.sphere, postMaterials.head);
	neutralHead.name = `${post.id}-head`;
	neutralHead.position.z = 1.55;

	const selectedHead = new THREE.Mesh(postGeometries.octahedron, postMaterials.selectedHead);
	selectedHead.name = `${post.id}-selected-head`;
	selectedHead.position.z = 1.6;
	selectedHead.visible = false;

	const ring = new THREE.Mesh(postGeometries.ring, postMaterials.selectedHead);
	ring.name = `${post.id}-selection-ring`;
	ring.position.z = 0.85;
	ring.visible = false;

	const beacon = new THREE.Mesh(postGeometries.beacon, postMaterials.beacon);
	beacon.name = `${post.id}-selection-beacon`;
	beacon.position.z = 2.12;
	beacon.visible = false;

	const pick = new THREE.Mesh(postGeometries.pick, pickMaterial);
	pick.name = `${post.id}-pick-volume`;

	group.add(base, stem, neutralHead, selectedHead, ring, beacon, pick);
	group.traverse((object) => {
		object.userData.postId = post.id;
		object.userData.isSurveyPost = true;
	});
	markerGroup.add(group);

	return { group, base, stem, neutralHead, selectedHead, ring, beacon, pick };
}

const postViews = new Map(posts.map((post) => [post.id, createPostView(post)]));

function sampleHeight(x, y, time = controlledTime) {
	let a = 0.0;
	let scale = 2.0;
	let freq = 0.05;
	const phase = time * TIME_NOISE_SCALE;

	for (let octave = 0; octave < NOISE_OCTAVES; octave++) {
		a += Math.abs(scale * noise.simplex3(
			x * freq + 2.4,
			y * freq - 1.3,
			phase
		));
		scale *= 0.5;
		freq *= 2.0;
	}

	return 3.5 * Math.pow(Math.sin(a * 4) + 1.5, 0.2);
}

function getSelectedPost() {
	return posts.find((post) => post.id === selectedPostId);
}

function tidy(value) {
	return String(Number(value.toFixed(3)));
}

function setMessage(text, tone = '') {
	dom.message.textContent = text;
	dom.message.className = tone ? `message ${tone}` : 'message';
}

function showError(text) {
	setMessage(text, 'error');
}

function showSuccess(text) {
	setMessage(text, 'success');
}

function clearMessage() {
	setMessage(READY_MESSAGE);
}

function syncHeightLabel() {
	const view = postViews.get(selectedPostId);
	if (view) {
		dom.selectedHeight.textContent = `z +${view.group.position.z.toFixed(2)}`;
	}
}

function syncTimeUI(forceInput = false) {
	dom.timeReadout.textContent = `t = ${controlledTime.toFixed(2)} s`;
	if (forceInput || document.activeElement !== dom.timeInput) {
		dom.timeInput.value = tidy(controlledTime);
	}
}

function syncRunUI() {
	dom.runStatus.lastChild.nodeValue = paused ? 'Paused' : 'Running';
	dom.runStatus.classList.toggle('running', !paused);
	dom.runStatus.classList.toggle('paused', paused);
	dom.pause.classList.toggle('active', paused);
	dom.resume.classList.toggle('active', !paused);
	dom.pause.setAttribute('aria-pressed', String(paused));
	dom.resume.setAttribute('aria-pressed', String(!paused));
}

function syncPostUI(forceCoordinates = false) {
	const post = getSelectedPost();
	if (!post) return;
	dom.postList.value = selectedPostId;
	dom.selectedPost.textContent = selectedPostId;
	dom.selectedCoords.textContent = `local x ${tidy(post.x)}, y ${tidy(post.y)}`;
	if (forceCoordinates || document.activeElement !== dom.moveX) dom.moveX.value = tidy(post.x);
	if (forceCoordinates || document.activeElement !== dom.moveY) dom.moveY.value = tidy(post.y);
	syncHeightLabel();
}

function refreshSelectionVisuals() {
	for (const post of posts) {
		const view = postViews.get(post.id);
		const selected = post.id === selectedPostId;
		view.base.material = selected ? postMaterials.selectedBase : postMaterials.base;
		view.stem.material = selected ? postMaterials.selectedStem : postMaterials.stem;
		view.neutralHead.visible = !selected;
		view.selectedHead.visible = selected;
		view.ring.visible = selected;
		view.beacon.visible = selected;
		view.group.scale.setScalar(selected ? 1.12 : 1);
	}
}

function updateMarkers(time = controlledTime) {
	for (const post of posts) {
		const view = postViews.get(post.id);
		const height = sampleHeight(post.x, post.y, time);
		view.group.position.set(post.x, post.y, height + POST_BASE_OFFSET);
		view.group.userData.localX = post.x;
		view.group.userData.localY = post.y;
		view.group.userData.localHeight = height;
	}
	markerGroup.updateMatrixWorld(true);
	syncHeightLabel();
}

function updateTerrain(time = controlledTime) {
	const position = terrainGeometry.attributes.position;
	for (let index = 0; index < position.count; index++) {
		position.setZ(index, sampleHeight(position.getX(index), position.getY(index), time));
	}
	position.needsUpdate = true;
	terrainGeometry.computeVertexNormals();
	if (terrainGeometry.attributes.normal) terrainGeometry.attributes.normal.needsUpdate = true;
	terrainGeometry.computeBoundingSphere();
	updateMarkers(time);
}

function renderNow() {
	scene.updateMatrixWorld(true);
	renderer.render(scene, camera);
}

function updateProjection() {
	camera.aspect = window.innerWidth / window.innerHeight;
	camera.fov = camera.aspect < 0.8 ? 62 : 55;
	camera.updateProjectionMatrix();
}

function selectPost(postId) {
	if (!posts.some((post) => post.id === postId)) return false;
	selectedPostId = postId;
	refreshSelectionVisuals();
	syncPostUI(true);
	clearMessage();
	return true;
}

function setTime(value) {
	const raw = typeof value === 'string' ? value.trim() : value;
	const parsed = typeof raw === 'number' ? raw : (String(raw).trim() === '' ? NaN : Number(raw));
	if (!Number.isFinite(parsed) || parsed < 0) {
		showError('Time rejected: enter a non-negative numeric time.');
		return false;
	}
	controlledTime = parsed;
	clearMessage();
	updateTerrain(controlledTime);
	syncTimeUI(true);
	renderNow();
	return true;
}

function pause() {
	paused = true;
	syncRunUI();
	showSuccess('Animation paused. Apply Time still updates every vertex, normal, and marker.');
	return true;
}

function resume() {
	paused = false;
	syncRunUI();
	clearMessage();
	return true;
}

function parseCoordinate(value) {
	if (typeof value === 'number') return value;
	const raw = String(value ?? '').trim();
	return raw === '' ? NaN : Number(raw);
}

function moveSelectedPost(xValue, yValue) {
	const x = parseCoordinate(xValue === undefined ? dom.moveX.value : xValue);
	const y = parseCoordinate(yValue === undefined ? dom.moveY.value : yValue);
	const selected = getSelectedPost();

	if (!Number.isFinite(x) || !Number.isFinite(y)) {
		showError('Move rejected: enter numeric local x and y values.');
		return false;
	}

	if (x < -TERRAIN_HALF_SIZE - EPSILON || x > TERRAIN_HALF_SIZE + EPSILON ||
		y < -TERRAIN_HALF_SIZE - EPSILON || y > TERRAIN_HALF_SIZE + EPSILON) {
		showError(`Move rejected: x and y must be within terrain bounds (−${TERRAIN_HALF_SIZE} to ${TERRAIN_HALF_SIZE}).`);
		return false;
	}

	for (const other of posts) {
		if (other.id === selected.id) continue;
		const distance = Math.hypot(x - other.x, y - other.y);
		if (distance < MIN_POST_SEPARATION - EPSILON) {
			showError(`Move rejected: ${selected.id} must stay at least ${MIN_POST_SEPARATION.toFixed(1)} units from ${other.id} (distance ${distance.toFixed(2)}).`);
			return false;
		}
	}

	selected.x = x;
	selected.y = y;
	updateMarkers();
	syncPostUI(true);
	showSuccess(`Moved ${selected.id} to local (${tidy(x)}, ${tidy(y)}).`);
	renderNow();
	return true;
}

function resetSurvey() {
	posts.splice(0, posts.length, ...INITIAL_POSTS.map((post) => ({ ...post })));
	selectedPostId = INITIAL_POSTS[0].id;
	controlledTime = 0;
	paused = false;
	clearMessage();
	refreshSelectionVisuals();
	updateTerrain(controlledTime);
	syncRunUI();
	syncTimeUI(true);
	syncPostUI(true);
	renderNow();
	return true;
}

function getState() {
	return {
		controlledTime,
		time: controlledTime,
		paused,
		running: !paused,
		selectedPost: selectedPostId,
		selectedPostId,
		selectedPostName: selectedPostId,
		selected: selectedPostId,
		posts: posts.map((post) => {
			const view = postViews.get(post.id);
			return {
				id: post.id,
				x: post.x,
				y: post.y,
				z: view.group.position.z,
				height: view.group.position.z - POST_BASE_OFFSET,
				selected: post.id === selectedPostId
			};
		}),
		noiseSeed: NOISE_SEED,
		minSeparation: MIN_POST_SEPARATION,
		postOffset: POST_BASE_OFFSET,
		terrainHalfSize: TERRAIN_HALF_SIZE
	};
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;

function findPostId(object) {
	let current = object;
	while (current && current !== markerGroup) {
		if (current.userData && current.userData.postId) return current.userData.postId;
		current = current.parent;
	}
	return null;
}

function raycastPost(event) {
	const rect = renderer.domElement.getBoundingClientRect();
	pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
	pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
	scene.updateMatrixWorld(true);
	raycaster.setFromCamera(pointer, camera);

	const intersections = raycaster.intersectObjects(markerGroup.children, true);
	for (const intersection of intersections) {
		const postId = findPostId(intersection.object);
		if (postId && selectPost(postId)) {
			showSuccess(`${postId} selected in the scene.`);
			return true;
		}
	}
	return false;
}

renderer.domElement.addEventListener('pointerdown', (event) => {
	pointerDown = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
	if (!pointerDown) return;
	const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
	pointerDown = null;
	if (distance <= 6) raycastPost(event);
});

renderer.domElement.addEventListener('pointercancel', () => {
	pointerDown = null;
});

dom.applyTime.addEventListener('click', () => setTime(dom.timeInput.value));
dom.timeInput.addEventListener('keydown', (event) => {
	if (event.key === 'Enter') setTime(dom.timeInput.value);
});
dom.pause.addEventListener('click', pause);
dom.resume.addEventListener('click', resume);
dom.postList.addEventListener('change', () => selectPost(dom.postList.value));
dom.postList.addEventListener('click', () => selectPost(dom.postList.value));
dom.moveSelected.addEventListener('click', () => moveSelectedPost());
for (const input of [dom.moveX, dom.moveY]) {
	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') moveSelectedPost();
	});
}
dom.resetSurvey.addEventListener('click', resetSurvey);

window.addEventListener('resize', () => {
	updateProjection();
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	renderer.setSize(window.innerWidth, window.innerHeight);
	renderNow();
});

window.terrainSurvey = {
	scene,
	terrainMesh,
	markerGroup,
	camera,
	controls,
	renderer,
	getState,
	sampleHeight,
	selectPost,
	moveSelectedPost,
	setTime,
	pause,
	resume,
	resetSurvey,
	get controlledTime() { return controlledTime; },
	get paused() { return paused; },
	get selectedPost() { return selectedPostId; },
	constants: {
		noiseSeed: NOISE_SEED,
		noiseOctaves: NOISE_OCTAVES,
		timeNoiseScale: TIME_NOISE_SCALE,
		terrainHalfSize: TERRAIN_HALF_SIZE,
		postOffset: POST_BASE_OFFSET,
		minSeparation: MIN_POST_SEPARATION
	}
};

function animate(timestamp) {
	requestAnimationFrame(animate);
	if (lastFrameTimestamp === null) lastFrameTimestamp = timestamp;
	const delta = Math.max((timestamp - lastFrameTimestamp) / 1000, 0);
	lastFrameTimestamp = timestamp;

	if (!paused) {
		controlledTime += delta;
		updateTerrain(controlledTime);
		syncTimeUI();
	}

	controls.update();
	renderNow();
}

updateProjection();
refreshSelectionVisuals();
updateTerrain(controlledTime);
syncRunUI();
syncTimeUI(true);
syncPostUI(true);
renderNow();
requestAnimationFrame(animate);
