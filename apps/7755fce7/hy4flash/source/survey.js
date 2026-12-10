import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const noise = window.noise;
if (!noise) {
	throw new Error('The deterministic noise library failed to load.');
}

noise.seed(0x5eed);

const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const TERRAIN_HALF = TERRAIN_SIZE / 2;
const MIN_POST_SEPARATION = 2.5;
const POST_BASE_OFFSET = 0.06;
const NOISE_TIME_SCALE = 0.2;
const INITIAL_POSTS = [
	{ id: 'survey-1', x: -5.5, y: -4.0, color: '#2d7ff9' },
	{ id: 'survey-2', x: 5.0, y: -3.0, color: '#f28e2b' },
	{ id: 'survey-3', x: 0.5, y: 5.5, color: '#8e5bd0' }
];

const viewport = document.getElementById('viewport');
const postList = document.getElementById('post-list');
const postXInput = document.getElementById('post-x');
const postYInput = document.getElementById('post-y');
const timeInput = document.getElementById('time-input');
const togglePauseButton = document.getElementById('toggle-pause');
const applyTimeButton = document.getElementById('apply-time');
const moveSelectedButton = document.getElementById('move-selected');
const resetSurveyButton = document.getElementById('reset-survey');
const runStatus = document.getElementById('run-status');
const timeReadout = document.getElementById('time-readout');
const message = document.getElementById('message');

let controlledTime = 0;
let paused = false;
let selectedId = INITIAL_POSTS[0].id;
let timeInputDirty = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f8fb);

const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 10000);
camera.position.set(0, 12, 26);
camera.lookAt(0, -2, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setClearColor(0xffffff);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.update();

const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
const material = new THREE.MeshStandardMaterial({
	color: 0x77aa33,
	side: THREE.DoubleSide,
	wireframe: false,
	roughness: 0.88,
	metalness: 0.02
});
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.rotation.x = Math.PI / 2 + 0.3;
scene.add(terrainMesh);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

const markerGroup = new THREE.Group();
markerGroup.name = 'markerGroup';
terrainMesh.add(markerGroup);

function sampleHeight(x, y) {
	let noiseOctaves = 5;
	let amplitude = 0.0;
	let scale = 2.0;
	let frequency = 0.05;

	for (let octave = 0; octave < noiseOctaves; octave++) {
		amplitude += Math.abs(scale * noise.simplex3(
			x * frequency + 2.4,
			y * frequency - 1.3,
			controlledTime * NOISE_TIME_SCALE
		));
		scale *= 0.5;
		frequency *= 2.0;
	}

	return 3.5 * Math.pow(Math.sin(amplitude * 4) + 1.5, 0.2);
}

function markPickable(object, id) {
	object.userData.postId = id;
	return object;
}

function createPostObject(post) {
	const group = new THREE.Group();
	group.name = post.id;
	group.userData.postId = post.id;

	const postColor = new THREE.Color(post.color);
	const postMaterial = new THREE.MeshStandardMaterial({
		color: postColor,
		roughness: 0.5,
		metalness: 0.12,
		emissive: postColor.clone().multiplyScalar(0.1)
	});
	const baseMaterial = new THREE.MeshStandardMaterial({
		color: 0x273744,
		roughness: 0.65,
		metalness: 0.18
	});
	const selectionMaterial = new THREE.MeshStandardMaterial({
		color: 0xffd166,
		roughness: 0.35,
		metalness: 0.2,
		emissive: 0x6b4a00
	});

	const shaft = markPickable(new THREE.Mesh(
		new THREE.CylinderGeometry(0.105, 0.145, 1.4, 12),
		postMaterial
	), post.id);
	shaft.rotation.x = Math.PI / 2;
	shaft.position.z = -0.7;
	group.add(shaft);

	const base = markPickable(new THREE.Mesh(
		new THREE.CylinderGeometry(0.3, 0.32, 0.14, 18),
		baseMaterial
	), post.id);
	base.rotation.x = Math.PI / 2;
	base.position.z = -0.07;
	group.add(base);

	const cap = markPickable(new THREE.Mesh(
		new THREE.SphereGeometry(0.19, 16, 12),
		postMaterial
	), post.id);
	cap.position.z = -1.45;
	group.add(cap);

	const selectionRing = markPickable(new THREE.Mesh(
		new THREE.TorusGeometry(0.46, 0.055, 10, 32),
		selectionMaterial
	), post.id);
	selectionRing.position.z = -0.05;
	group.add(selectionRing);

	const beacon = markPickable(new THREE.Mesh(
		new THREE.ConeGeometry(0.25, 0.58, 4),
		selectionMaterial
	), post.id);
	beacon.rotation.x = -Math.PI / 2;
	beacon.rotation.z = Math.PI / 4;
	beacon.position.z = -1.75;
	group.add(beacon);

	selectionRing.visible = false;
	beacon.visible = false;
	group.userData.selectionParts = [selectionRing, beacon];

	return group;
}

const posts = INITIAL_POSTS.map((initial) => {
	const post = { ...initial, group: createPostObject(initial), surfaceZ: 0 };
	markerGroup.add(post.group);
	return post;
});

function updatePostTransform(post) {
	post.surfaceZ = sampleHeight(post.x, post.y);
	post.group.position.set(post.x, post.y, post.surfaceZ + POST_BASE_OFFSET);
}

function updateMarkers() {
	for (const post of posts) {
		updatePostTransform(post);
	}
}

function updateTerrain() {
	const position = geometry.attributes.position;
	for (let index = 0; index < position.count; index++) {
		position.setZ(index, sampleHeight(position.getX(index), position.getY(index)));
	}
	position.needsUpdate = true;
	geometry.computeVertexNormals();
	geometry.computeBoundingSphere();
	updateMarkers();
}

function setMessage(text, kind = 'info') {
	message.textContent = text;
	message.dataset.kind = kind;
}

function updateRunStatus() {
	runStatus.textContent = paused ? 'Paused' : 'Running';
	togglePauseButton.textContent = paused ? 'Resume' : 'Pause';
	togglePauseButton.setAttribute('aria-pressed', String(paused));
}

function renderPostList() {
	postList.replaceChildren();
	for (const post of posts) {
		const button = document.createElement('button');
		button.type = 'button';
		button.id = `post-option-${post.id}`;
		button.className = 'post-option';
		button.dataset.postId = post.id;
		button.setAttribute('role', 'option');
		button.setAttribute('aria-selected', String(post.id === selectedId));

		const swatch = document.createElement('span');
		swatch.className = 'post-swatch';
		swatch.style.backgroundColor = post.color;

		const text = document.createElement('span');
		const name = document.createElement('strong');
		name.textContent = post.id;
		const coordinates = document.createElement('small');
		coordinates.textContent = `(${post.x.toFixed(1)}, ${post.y.toFixed(1)})`;
		text.append(name, coordinates);

		button.append(swatch, text);
		button.addEventListener('click', () => selectPost(post.id));
		postList.appendChild(button);
	}
}

function syncSelectedInputs() {
	const post = posts.find((candidate) => candidate.id === selectedId);
	if (!post) {
		return;
	}
	postXInput.value = post.x.toFixed(2);
	postYInput.value = post.y.toFixed(2);
}

function selectPost(id, announce = true) {
	const post = posts.find((candidate) => candidate.id === id);
	if (!post) {
		return;
	}

	selectedId = id;
	for (const candidate of posts) {
		const isSelected = candidate.id === id;
		for (const part of candidate.group.userData.selectionParts) {
			part.visible = isSelected;
		}
	}

	renderPostList();
	syncSelectedInputs();
	if (announce) {
		setMessage(`${id} selected.`);
	}
}

function moveSelected() {
	const rawX = postXInput.value.trim();
	const rawY = postYInput.value.trim();
	if (rawX === '' || rawY === '') {
		setMessage('Move rejected: enter both an X and a Y coordinate.', 'error');
		return;
	}

	const x = Number(rawX);
	const y = Number(rawY);
	if (!Number.isFinite(x) || !Number.isFinite(y)) {
		setMessage('Move rejected: coordinates must be numeric.', 'error');
		return;
	}

	if (x < -TERRAIN_HALF || x > TERRAIN_HALF || y < -TERRAIN_HALF || y > TERRAIN_HALF) {
		setMessage(`Move rejected: coordinates must remain within -${TERRAIN_HALF} to ${TERRAIN_HALF}.`, 'error');
		return;
	}

	for (const post of posts) {
		if (post.id === selectedId) {
			continue;
		}
		const distance = Math.hypot(x - post.x, y - post.y);
		if (distance < MIN_POST_SEPARATION) {
			setMessage(`Move rejected: too close to ${post.id} (minimum separation ${MIN_POST_SEPARATION}).`, 'error');
			return;
		}
	}

	const selected = posts.find((post) => post.id === selectedId);
	selected.x = x;
	selected.y = y;
	updatePostTransform(selected);
	renderPostList();
	syncSelectedInputs();
	setMessage(`Moved ${selectedId} to (${x.toFixed(2)}, ${y.toFixed(2)}).`, 'success');
}

function applyTime() {
	const rawTime = timeInput.value.trim();
	const nextTime = Number(rawTime);
	if (rawTime === '' || !Number.isFinite(nextTime)) {
		setMessage('Time rejected: enter a numeric time.', 'error');
		return;
	}

	controlledTime = nextTime;
	timeInputDirty = false;
	updateTerrain();
	timeInput.value = controlledTime.toFixed(2);
	timeReadout.textContent = `${controlledTime.toFixed(2)}s`;
	setMessage(`Applied time ${controlledTime.toFixed(2)}s; terrain and posts updated.`, 'success');
}

function togglePause() {
	paused = !paused;
	updateRunStatus();
	setMessage(paused ? 'Simulation paused. Time can be edited manually.' : 'Simulation resumed.');
}

function resetSurvey() {
	for (const post of posts) {
		const initial = INITIAL_POSTS.find((candidate) => candidate.id === post.id);
		post.x = initial.x;
		post.y = initial.y;
	}

	controlledTime = 0;
	paused = false;
	timeInputDirty = false;
	updateTerrain();
	selectPost(INITIAL_POSTS[0].id, false);
	timeInput.value = '0.00';
	timeReadout.textContent = '0.00s';
	updateRunStatus();
	setMessage('Survey reset: posts restored, time at 0.00s, simulation running.', 'success');
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPosition = null;

function postIdFromObject(object) {
	let current = object;
	while (current) {
		if (current.userData && current.userData.postId) {
			return current.userData.postId;
		}
		current = current.parent;
	}
	return null;
}

renderer.domElement.addEventListener('pointerdown', (event) => {
	if (event.button !== 0) {
		return;
	}
	pointerDownPosition = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
	if (!pointerDownPosition || event.button !== 0) {
		pointerDownPosition = null;
		return;
	}

	const dragDistance = Math.hypot(event.clientX - pointerDownPosition.x, event.clientY - pointerDownPosition.y);
	pointerDownPosition = null;
	if (dragDistance > 6) {
		return;
	}

	const rect = renderer.domElement.getBoundingClientRect();
	pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
	pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
	terrainMesh.updateMatrixWorld(true);
	raycaster.setFromCamera(pointer, camera);
	const intersections = raycaster.intersectObjects(markerGroup.children, true);
	if (intersections.length > 0) {
		const id = postIdFromObject(intersections[0].object);
		if (id) {
			selectPost(id);
		}
	}
});

timeInput.addEventListener('input', () => {
	timeInputDirty = true;
});

moveSelectedButton.addEventListener('click', moveSelected);
applyTimeButton.addEventListener('click', applyTime);
togglePauseButton.addEventListener('click', togglePause);
resetSurveyButton.addEventListener('click', resetSurvey);

function resize() {
	const width = viewport.clientWidth || window.innerWidth;
	const height = viewport.clientHeight || window.innerHeight;
	camera.aspect = width / height;
	camera.updateProjectionMatrix();
	renderer.setSize(width, height, false);
}

function getState() {
	return {
		controlledTime,
		time: controlledTime,
		paused,
		selectedId,
		selectedPostId: selectedId,
		posts: posts.map((post) => ({
			id: post.id,
			x: post.x,
			y: post.y,
			surfaceZ: sampleHeight(post.x, post.y),
			localZ: sampleHeight(post.x, post.y) + POST_BASE_OFFSET
		})),
		terrainBounds: {
			minX: -TERRAIN_HALF,
			maxX: TERRAIN_HALF,
			minY: -TERRAIN_HALF,
			maxY: TERRAIN_HALF
		},
		minimumSeparation: MIN_POST_SEPARATION
	};
}

window.terrainSurvey = {
	scene,
	terrainMesh,
	markerGroup,
	getState,
	sampleHeight
};

resize();
window.addEventListener('resize', resize);
updateTerrain();
selectPost(selectedId, false);
updateRunStatus();

const clock = new THREE.Clock();

function animate() {
	requestAnimationFrame(animate);
	const elapsed = Math.min(clock.getDelta(), 0.1);
	if (!paused && elapsed > 0) {
		controlledTime += elapsed;
		updateTerrain();
	}
	if (!timeInputDirty) {
		timeInput.value = controlledTime.toFixed(2);
	}
	timeReadout.textContent = `${controlledTime.toFixed(2)}s`;
	controls.update();
	renderer.render(scene, camera);
}

animate();
