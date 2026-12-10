import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

const SEED = 0x5eed;
const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const NOISE_OCTAVES = 5;
const POST_BASE_OFFSET = 0.02;
const MIN_SEPARATION = 2;
const BOUNDS = 9.5;

const INITIAL_POSTS = [
	{ id: 'survey-1', label: 'Survey 1', x: -5.2, y: -3.8 },
	{ id: 'survey-2', label: 'Survey 2', x: 4.6, y: -1.4 },
	{ id: 'survey-3', label: 'Survey 3', x: 0.8, y: 5.6 }
];

function mulberry32(seed) {
	let value = seed >>> 0;

	return function random() {
		value |= 0;
		value = (value + 0x6d2b79f5) | 0;
		let temporary = Math.imul(value ^ (value >>> 15), 1 | value);
		temporary = (temporary + Math.imul(temporary ^ (temporary >>> 7), 61 | temporary)) ^ temporary;
		return ((temporary ^ (temporary >>> 14)) >>> 0) / 4294967296;
	};
}

const seededRandom = mulberry32(SEED);
const simplexNoise = new SimplexNoise({ random: seededRandom });

function terrainHeight(x, y, time) {
	let amplitude = 0;
	let scale = 2;
	let frequency = 0.05;
	const noiseTime = time * 0.2;

	for (let octave = 0; octave < NOISE_OCTAVES; octave++) {
		amplitude += Math.abs(scale * simplexNoise.noise3d(
			x * frequency + 2.4,
			y * frequency - 1.3,
			noiseTime
		));
		scale *= 0.5;
		frequency *= 2;
	}

	return 3.5 * Math.pow(Math.sin(amplitude * 4) + 1.5, 0.2);
}

const canvas = document.getElementById('scene');
const postList = document.getElementById('post-list');
const postXInput = document.getElementById('post-x');
const postYInput = document.getElementById('post-y');
const movePostButton = document.getElementById('move-post');
const moveFeedback = document.getElementById('move-feedback');
const selectedPostLabel = document.getElementById('selected-post-label');
const pauseButton = document.getElementById('pause-button');
const pauseLabel = document.getElementById('pause-label');
const runStatusText = document.getElementById('run-status-text');
const timeValue = document.getElementById('time-value');
const timeSub = document.getElementById('time-sub');
const timeInput = document.getElementById('time-input');
const applyTimeButton = document.getElementById('apply-time');
const timeFeedback = document.getElementById('time-feedback');
const resetSurveyButton = document.getElementById('reset-survey');

const renderer = new THREE.WebGLRenderer({
	canvas,
	antialias: true,
	powerPreference: 'high-performance'
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07130f);
scene.fog = new THREE.FogExp2(0x07130f, 0.0105);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 180);
camera.position.set(18, 16, 20);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 3.1, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.6;
controls.minDistance = 12;
controls.maxDistance = 75;
controls.minPolarAngle = Math.PI * 0.12;
controls.maxPolarAngle = Math.PI * 0.47;

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455, 1.25);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xfff1cf, 2.7);
keyLight.position.set(14, 26, 16);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 15;
keyLight.shadow.camera.bottom = -15;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 65;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);
scene.add(keyLight.target);
keyLight.target.position.set(0, 2, 0);

const fillLight = new THREE.DirectionalLight(0x7fd9c0, 0.6);
fillLight.position.set(-18, 12, -14);
scene.add(fillLight);

const pedestal = new THREE.Mesh(
	new THREE.CylinderGeometry(13.1, 13.9, 2.8, 96, 1),
	new THREE.MeshStandardMaterial({ color: 0x081711, roughness: 0.94, metalness: 0.05 })
);
pedestal.position.y = -1.4;
pedestal.receiveShadow = true;
scene.add(pedestal);

const basePlate = new THREE.Mesh(
	new THREE.CircleGeometry(13.05, 96),
	new THREE.MeshStandardMaterial({ color: 0x0a1b14, roughness: 0.92, metalness: 0.08 })
);
basePlate.rotation.x = -Math.PI / 2;
basePlate.position.y = 0.012;
basePlate.receiveShadow = true;
scene.add(basePlate);

const baseGlow = new THREE.Mesh(
	new THREE.CircleGeometry(10.6, 72),
	new THREE.MeshBasicMaterial({
		color: 0x1d4433,
		transparent: true,
		opacity: 0.22,
		depthWrite: false
	})
);
baseGlow.rotation.x = -Math.PI / 2;
baseGlow.position.y = 0.028;
scene.add(baseGlow);

const polarGrid = new THREE.PolarGridHelper(12.55, 16, 8, 96, 0x2b5341, 0x12271e);
polarGrid.position.y = 0.042;
scene.add(polarGrid);

const rim = new THREE.Mesh(
	new THREE.RingGeometry(12.72, 12.86, 128),
	new THREE.MeshBasicMaterial({
		color: 0x4a8168,
		transparent: true,
		opacity: 0.5,
		side: THREE.DoubleSide
	})
);
rim.rotation.x = -Math.PI / 2;
rim.position.y = 0.05;
scene.add(rim);

const pedestalEdge = new THREE.Mesh(
	new THREE.TorusGeometry(13.08, 0.035, 6, 128),
	new THREE.MeshBasicMaterial({ color: 0x3a6752, transparent: true, opacity: 0.7 })
);
pedestalEdge.rotation.x = Math.PI / 2;
pedestalEdge.position.y = 0.01;
scene.add(pedestalEdge);

const terrainGeometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
terrainGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 3.7), 16);

const terrainMaterial = new THREE.MeshStandardMaterial({
	color: 0x77aa33,
	side: THREE.DoubleSide,
	wireframe: false,
	roughness: 0.9,
	metalness: 0.02,
	polygonOffset: true,
	polygonOffsetFactor: 1,
	polygonOffsetUnits: 1
});

const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
terrainMesh.name = 'terrain';
terrainMesh.rotation.x = -Math.PI / 2;
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-markers';
terrainMesh.add(markerGroup);

const postDefinitions = INITIAL_POSTS.map((definition) => ({ ...definition }));
const posts = [];
const postHitMeshes = [];
let selectedPostId = 'survey-1';
let controlledTime = 0;
let paused = false;
let beaconPhase = 0;
let timeInputDirty = false;
let lastTerrainUpdate = -Infinity;
let frameCounter = 0;

const vertexX = new Float32Array(terrainGeometry.attributes.position.count);
const vertexY = new Float32Array(terrainGeometry.attributes.position.count);

for (let index = 0; index < terrainGeometry.attributes.position.count; index++) {
	vertexX[index] = terrainGeometry.attributes.position.getX(index);
	vertexY[index] = terrainGeometry.attributes.position.getY(index);
}

function createFlagGeometry() {
	const shape = new THREE.Shape();
	shape.moveTo(0, 0);
	shape.lineTo(0.36, 0.09);
	shape.lineTo(0, 0.22);
	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.025,
		bevelEnabled: false
	});
	geometry.rotateX(Math.PI / 2);
	return geometry;
}

function createPost(definition, index) {
	const group = new THREE.Group();
	group.name = definition.id;
	group.userData.postId = definition.id;
	group.position.set(definition.x, definition.y, terrainHeight(definition.x, definition.y, 0) + POST_BASE_OFFSET);

	const poleMaterial = new THREE.MeshStandardMaterial({
		color: 0xd7e8dc,
		roughness: 0.42,
		metalness: 0.3,
		emissive: 0x1b2b23,
		emissiveIntensity: 0.18
	});

	const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 1.65, 10), poleMaterial);
	pole.rotation.x = Math.PI / 2;
	pole.position.z = 0.825;
	pole.castShadow = true;
	group.add(pole);

	const baseMaterial = new THREE.MeshStandardMaterial({
		color: 0x183027,
		roughness: 0.65,
		metalness: 0.35
	});

	const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.06, 20), baseMaterial);
	base.rotation.x = Math.PI / 2;
	base.position.z = 0.03;
	base.castShadow = true;
	group.add(base);

	const flagMaterial = new THREE.MeshStandardMaterial({
		color: 0x69e0b4,
		roughness: 0.5,
		metalness: 0.15,
		emissive: 0x143a2c,
		emissiveIntensity: 0.3,
		side: THREE.DoubleSide
	});

	const flag = new THREE.Mesh(createFlagGeometry(), flagMaterial);
	flag.position.set(0.025, 0, 1.3);
	flag.castShadow = true;
	group.add(flag);

	const topMaterial = new THREE.MeshStandardMaterial({
		color: 0xeff8f1,
		roughness: 0.35,
		metalness: 0.4,
		emissive: 0x1b2b23,
		emissiveIntensity: 0.25
	});

	const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), topMaterial);
	top.position.z = 1.68;
	top.castShadow = true;
	group.add(top);

	const selectionMaterial = new THREE.MeshBasicMaterial({
		color: 0xd8ff63,
		transparent: true,
		opacity: 0.95
	});

	const selectionRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 8, 48), selectionMaterial);
	selectionRing.position.z = 0.13;
	selectionRing.visible = false;
	group.add(selectionRing);

	const selectionTicks = [];

	for (let tickIndex = 0; tickIndex < 4; tickIndex++) {
		const angle = tickIndex * Math.PI / 2;
		const tick = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.018), selectionMaterial);
		tick.position.set(Math.cos(angle) * 0.37, Math.sin(angle) * 0.37, 0.14);
		tick.rotation.z = angle;
		tick.visible = false;
		group.add(tick);
		selectionTicks.push(tick);
	}

	const beaconGroup = new THREE.Group();
	beaconGroup.position.z = 1.94;
	beaconGroup.visible = false;
	group.add(beaconGroup);

	const beaconMaterial = new THREE.MeshStandardMaterial({
		color: 0xd8ff63,
		roughness: 0.3,
		metalness: 0.25,
		emissive: 0x6f8f1a,
		emissiveIntensity: 0.55
	});

	const beaconStem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 6), beaconMaterial);
	beaconStem.rotation.x = Math.PI / 2;
	beaconStem.position.z = -0.13;
	beaconGroup.add(beaconStem);

	const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), beaconMaterial);
	beacon.castShadow = true;
	beaconGroup.add(beacon);

	const hitMaterial = new THREE.MeshBasicMaterial({
		transparent: true,
		opacity: 0,
		depthWrite: false,
		colorWrite: false
	});

	const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 2.35, 8), hitMaterial);
	hitMesh.rotation.x = Math.PI / 2;
	hitMesh.position.z = 1.1;
	hitMesh.userData.postId = definition.id;
	group.add(hitMesh);
	postHitMeshes.push(hitMesh);

	markerGroup.add(group);

	const element = postList.querySelector(`[data-post-id="${definition.id}"]`);
	const post = {
		id: definition.id,
		label: definition.label,
		x: definition.x,
		y: definition.y,
		height: terrainHeight(definition.x, definition.y, 0),
		group,
		poleMaterial,
		flagMaterial,
		topMaterial,
		selectionRing,
		selectionTicks,
		beaconGroup,
		hitMesh,
		element,
		initial: { ...definition }
	};

	posts.push(post);

	if (element) {
		element.addEventListener('click', () => selectPost(post.id));
	}

	if (index === 0) {
		applySelectionVisuals();
	}

	return post;
}

postDefinitions.forEach(createPost);

function applySelectionVisuals() {
	posts.forEach((post) => {
		const isSelected = post.id === selectedPostId;

		post.selectionRing.visible = isSelected;
		post.selectionTicks.forEach((tick) => {
			tick.visible = isSelected;
		});
		post.beaconGroup.visible = isSelected;
		post.group.scale.set(isSelected ? 1.05 : 1, isSelected ? 1.05 : 1, isSelected ? 1.12 : 1);

		post.poleMaterial.color.setHex(isSelected ? 0xd8ff63 : 0xd7e8dc);
		post.poleMaterial.emissive.setHex(isSelected ? 0x4d6412 : 0x1b2b23);
		post.poleMaterial.emissiveIntensity = isSelected ? 0.38 : 0.18;

		post.flagMaterial.color.setHex(isSelected ? 0xd8ff63 : 0x69e0b4);
		post.flagMaterial.emissive.setHex(isSelected ? 0x4d6412 : 0x143a2c);
		post.flagMaterial.emissiveIntensity = isSelected ? 0.45 : 0.3;

		post.topMaterial.color.setHex(isSelected ? 0xd8ff63 : 0xeff8f1);
		post.topMaterial.emissive.setHex(isSelected ? 0x4d6412 : 0x1b2b23);
		post.topMaterial.emissiveIntensity = isSelected ? 0.45 : 0.25;
	});
}

function updatePostCoordinates(post) {
	if (!post.element) return;

	const coordinates = post.element.querySelector('[data-coords]');
	const elevation = post.element.querySelector('[data-elevation]');

	if (coordinates) {
		coordinates.textContent = `X ${post.x.toFixed(2)} · Y ${post.y.toFixed(2)}`;
	}

	if (elevation) {
		elevation.textContent = `${post.height.toFixed(2)} m`;
	}
}

function updateMarkers(time = controlledTime) {
	posts.forEach((post) => {
		post.height = terrainHeight(post.x, post.y, time);
		post.group.position.z = post.height + POST_BASE_OFFSET;
		updatePostCoordinates(post);
	});
}

function updateTerrain(time) {
	const positions = terrainGeometry.attributes.position;

	for (let index = 0; index < positions.count; index++) {
		positions.setZ(index, terrainHeight(vertexX[index], vertexY[index], time));
	}

	positions.needsUpdate = true;
	terrainGeometry.computeVertexNormals();
	terrainGeometry.attributes.normal.needsUpdate = true;

	updateMarkers(time);
	lastTerrainUpdate = time;
}

function selectPost(postId) {
	if (!posts.some((post) => post.id === postId)) return;

	selectedPostId = postId;
	const selectedPost = posts.find((post) => post.id === postId);

	document.querySelectorAll('.post-item').forEach((element) => {
		const isSelected = element.dataset.postId === postId;
		element.classList.toggle('is-selected', isSelected);
		element.setAttribute('aria-pressed', String(isSelected));
	});

	selectedPostLabel.textContent = selectedPost.label;
	postXInput.value = selectedPost.x.toFixed(2);
	postYInput.value = selectedPost.y.toFixed(2);

	clearInvalidInputs();
	hideMoveFeedback();
	applySelectionVisuals();
	forceFullRender = 2;
}

function showMoveFeedback(message, type) {
	moveFeedback.textContent = message;
	moveFeedback.className = `feedback is-visible is-${type}`;
}

function hideMoveFeedback() {
	moveFeedback.textContent = '';
	moveFeedback.className = 'feedback';
}

function clearInvalidInputs() {
	postXInput.classList.remove('is-invalid');
	postYInput.classList.remove('is-invalid');
}

function parseCoordinate(rawValue, label) {
	if (rawValue.trim() === '') {
		return { error: `Enter a value for ${label}.` };
	}

	const value = Number(rawValue);

	if (!Number.isFinite(value)) {
		return { error: `${label} must be a number.` };
	}

	if (value < -BOUNDS || value > BOUNDS) {
		return { error: `${label} must stay between -9.50 and 9.50 m.` };
	}

	return { value };
}

function moveSelectedPost() {
	const selectedPost = posts.find((post) => post.id === selectedPostId);
	clearInvalidInputs();

	const parsedX = parseCoordinate(postXInput.value, 'X');
	const parsedY = parseCoordinate(postYInput.value, 'Y');
	const messages = [];

	if (parsedX.error || parsedY.error) {
		if (parsedX.error) {
			postXInput.classList.add('is-invalid');
			messages.push(parsedX.error);
		}

		if (parsedY.error) {
			postYInput.classList.add('is-invalid');
			messages.push(parsedY.error);
		}

		showMoveFeedback(messages.join(' '), 'error');
		return;
	}

	const nextX = Math.round(parsedX.value * 1000) / 1000;
	const nextY = Math.round(parsedY.value * 1000) / 1000;
	let closestPost = null;
	let closestDistance = Infinity;

	for (const otherPost of posts) {
		if (otherPost.id === selectedPost.id) continue;

		const distance = Math.hypot(nextX - otherPost.x, nextY - otherPost.y);

		if (distance < closestDistance) {
			closestDistance = distance;
			closestPost = otherPost;
		}
	}

	if (closestDistance < MIN_SEPARATION) {
		showMoveFeedback(
			`Too close to ${closestPost.label}: ${closestDistance.toFixed(2)} m apart. Move at least ${MIN_SEPARATION.toFixed(2)} m from every post.`,
			'error'
		);
		postXInput.classList.add('is-invalid');
		postYInput.classList.add('is-invalid');
		return;
		}

	selectedPost.x = nextX;
	selectedPost.y = nextY;
	forceFullRender = 2;
	selectedPost.group.position.x = nextX;
	selectedPost.group.position.y = nextY;
	selectedPost.height = terrainHeight(nextX, nextY, controlledTime);
	selectedPost.group.position.z = selectedPost.height + POST_BASE_OFFSET;

	postXInput.value = nextX.toFixed(2);
	postYInput.value = nextY.toFixed(2);
	updatePostCoordinates(selectedPost);
	applySelectionVisuals();

	showMoveFeedback(`${selectedPost.label} moved to X ${nextX.toFixed(2)}, Y ${nextY.toFixed(2)}.`, 'success');
}

function formatTime(seconds) {
	const totalTenths = Math.floor(seconds * 10);
	const minutes = Math.floor(totalTenths / 600);
	const remainingSeconds = (totalTenths % 600) / 10;

	return `${String(minutes).padStart(2, '0')}:${remainingSeconds.toFixed(1).padStart(4, '0')}`;
}

function updateReadouts() {
	timeValue.textContent = formatTime(controlledTime);
	timeSub.textContent = `T+ ${controlledTime.toFixed(1)} s · ${paused ? 'paused' : 'running'}`;

	if (!paused && !timeInputDirty && document.activeElement !== timeInput) {
		timeInput.value = controlledTime.toFixed(1);
	}
}

function showTimeError(message) {
	timeFeedback.textContent = message;
	timeFeedback.className = 'time-feedback is-visible';
	syncDockOffset();
}

function hideTimeError() {
	timeFeedback.textContent = '';
	timeFeedback.className = 'time-feedback';
	syncDockOffset();
}

function setPaused(nextPaused) {
	paused = nextPaused;
	document.body.classList.toggle('is-paused', paused);
	pauseLabel.textContent = paused ? 'Resume' : 'Pause';
	pauseButton.setAttribute('aria-label', paused ? 'Resume terrain animation' : 'Pause terrain animation');
	pauseButton.setAttribute('aria-pressed', String(paused));
	runStatusText.textContent = paused ? 'Simulation paused' : 'Simulation running';
	updateReadouts();
}

function updateTimeControlState() {
	timeInputDirty = false;
	hideTimeError();
	timeInput.value = controlledTime.toFixed(1);
	applyTimeButton.disabled = false;
	applyTimeButton.textContent = 'Apply Time';
}

function applyTimeValue(seconds) {
	if (!Number.isFinite(seconds) || seconds < 0) {
		showTimeError('Enter a time of zero or more seconds.');
		return false;
	}

	controlledTime = seconds;
	updateTimeControlState();
	updateTerrain(controlledTime);
	forceFullRender = 2;
	updateReadouts();

	return true;
}

function applyTimeFromInput() {
	const rawValue = timeInput.value.trim();

	if (rawValue === '') {
		showTimeError('Enter a time in seconds.');
		return;
	}

	if (!Number.isFinite(Number(rawValue))) {
		showTimeError('Time must be a number.');
		return;
	}

	if (Number(rawValue) < 0) {
		showTimeError('Time cannot be negative.');
		return;
	}

	applyTimeValue(Number(rawValue));
}

function resetSurvey() {
	controlledTime = 0;
	setPaused(false);
	updateTimeControlState();
	hideMoveFeedback();
	clearInvalidInputs();

	posts.forEach((post) => {
		post.x = post.initial.x;
		post.y = post.initial.y;
		post.group.position.x = post.x;
		post.group.position.y = post.y;
		post.height = terrainHeight(post.x, post.y, 0);
		post.group.position.z = post.height + POST_BASE_OFFSET;
		updatePostCoordinates(post);
	});

	selectedPostId = 'survey-1';
	selectPost('survey-1');
	forceFullRender = 2;
	updateTerrain(0);
	updateReadouts();
}

function getState() {
	return {
		time: controlledTime,
		controlledTime,
		paused,
		selectedPostId,
		posts: posts.map((post) => ({
			id: post.id,
			label: post.label,
			x: post.x,
			y: post.y,
			height: post.height,
			z: post.group.position.z
		})),
		terrain: {
			width: TERRAIN_SIZE,
			height: TERRAIN_SIZE,
			segments: TERRAIN_SEGMENTS,
			octaves: NOISE_OCTAVES,
			seed: SEED
		},
		bounds: {
			minX: -BOUNDS,
			maxX: BOUNDS,
			minY: -BOUNDS,
			maxY: BOUNDS
		},
		minSeparation: MIN_SEPARATION
	};
}

function sampleHeight(x, y) {
	return terrainHeight(x, y, controlledTime);
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerStart = null;

function pickPost(event) {
	const rect = canvas.getBoundingClientRect();
	pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
	pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

	raycaster.setFromCamera(pointer, camera);
	scene.updateMatrixWorld(true);

	const intersections = raycaster.intersectObjects(postHitMeshes, false);

	if (intersections.length > 0) {
		selectPost(intersections[0].object.userData.postId);
	}
}

canvas.addEventListener('pointerdown', (event) => {
	if (event.button !== 0) return;
	pointerStart = {
		x: event.clientX,
		y: event.clientY,
		time: event.timeStamp
	};
});

canvas.addEventListener('pointerup', (event) => {
	if (!pointerStart) return;

	const deltaX = event.clientX - pointerStart.x;
	const deltaY = event.clientY - pointerStart.y;
	const elapsed = event.timeStamp - pointerStart.time;
	pointerStart = null;

	if (deltaX * deltaX + deltaY * deltaY <= 36 && elapsed < 650) {
		pickPost(event);
	}
});

canvas.addEventListener('pointercancel', () => {
	pointerStart = null;
});

movePostButton.addEventListener('click', moveSelectedPost);

postXInput.addEventListener('keydown', (event) => {
	if (event.key === 'Enter') {
		event.preventDefault();
		moveSelectedPost();
	}
});

postYInput.addEventListener('keydown', (event) => {
	if (event.key === 'Enter') {
		event.preventDefault();
		moveSelectedPost();
	}
});

[postXInput, postYInput].forEach((input) => {
	input.addEventListener('input', () => {
		input.classList.remove('is-invalid');
		hideMoveFeedback();
	});
});

[postXInput, postYInput].forEach((input) => {
	input.addEventListener('blur', () => {
		if (document.activeElement === movePostButton && input.value.trim() === '') {
			moveSelectedPost();
		}
	});
});

pauseButton.addEventListener('click', () => {
	setPaused(!paused);
});

applyTimeButton.addEventListener('click', applyTimeFromInput);

timeInput.addEventListener('input', () => {
	timeInputDirty = true;
	hideTimeError();
});

timeInput.addEventListener('blur', () => {
	if (timeInput.value.trim() === '') {
		showTimeError('Enter a time in seconds.');
	}
});

timeInput.addEventListener('keydown', (event) => {
	if (event.key === 'Enter') {
		event.preventDefault();
		applyTimeFromInput();
	}
});

resetSurveyButton.addEventListener('click', resetSurvey);

let viewportMode = '';

function syncDockOffset() {
	const dock = document.querySelector('.playback-dock');

	if (!dock || window.innerWidth > 900) {
		document.documentElement.style.removeProperty('--dock-offset');
		return;
	}

	const dockHeight = dock.getBoundingClientRect().height;
	document.documentElement.style.setProperty('--dock-offset', `${Math.ceil(dockHeight + 24)}px`);
}

function updateViewport() {
	const width = window.innerWidth;
	const height = window.innerHeight;
	const aspect = width / height;
	const nextMode = aspect < 0.8 ? 'mobile' : aspect < 1.2 ? 'tablet' : 'desktop';

	if (nextMode !== viewportMode) {
		viewportMode = nextMode;

		if (nextMode === 'mobile') {
			camera.fov = 50;
			camera.position.set(27, 25, 31);
			controls.target.set(0, 0.8, 0);
		} else if (nextMode === 'tablet') {
			camera.fov = 44;
			camera.position.set(22, 19, 25);
			controls.target.set(0, 2.6, 0);
		} else {
			camera.fov = 40;
			camera.position.set(18, 16, 20);
			controls.target.set(0, 3.1, 0);
		}
	}

	camera.aspect = aspect;
	camera.updateProjectionMatrix();
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	renderer.setSize(width, height);

	if (viewportMode === 'mobile' || viewportMode === 'tablet') {
		syncDockOffset();
	}
}

window.addEventListener('resize', updateViewport);

const clock = new THREE.Clock();
let qualityCheckFrames = 0;
let qualityCheckElapsed = 0;
let qualityAdjusted = false;
let terrainFrameSkip = 0;
let forceFullRender = 0;

function animateMarkers(delta) {
	beaconPhase += delta;
	const selectedPost = posts.find((post) => post.id === selectedPostId);

	if (!selectedPost) return;

	selectedPost.beaconGroup.rotation.z += delta * 1.5;
	selectedPost.beaconGroup.position.z = 1.94 + Math.sin(beaconPhase * 2.2) * 0.045;

	const pulse = 1 + Math.sin(beaconPhase * 2.6) * 0.045;
	selectedPost.selectionRing.scale.setScalar(pulse);
}

function updateEditorReadouts() {
	if (frameCounter % 6 === 0) {
		updateReadouts();
	}
}

function animate() {
	requestAnimationFrame(animate);

	const delta = Math.min(clock.getDelta(), 0.25);
	const frameStart = performance.now();

	if (!paused) {
		controlledTime += delta;

		terrainFrameSkip++;

		if (controlledTime - lastTerrainUpdate >= 1 / 20 || terrainFrameSkip >= 3) {
			terrainFrameSkip = 0;
			updateTerrain(controlledTime);
		}
	}

	frameCounter++;
	updateEditorReadouts();

	if (frameCounter % 2 === 0) {
		animateMarkers(delta * 2);
	}

	controls.update();

	const shouldRender = paused || forceFullRender > 0 || frameCounter % 2 === 0;

	if (shouldRender) {
		forceFullRender = Math.max(0, forceFullRender - 1);
		renderer.render(scene, camera);
	}

	if (!qualityAdjusted && !paused) {
		qualityCheckFrames++;
		qualityCheckElapsed += performance.now() - frameStart;

		if (qualityCheckElapsed > 3500) {
			const averageFrameMs = qualityCheckElapsed / qualityCheckFrames;

			if (averageFrameMs > 30) {
				const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
				renderer.setPixelRatio(Math.max(0.75, pixelRatio * 0.65));
				qualityAdjusted = true;
			}

			qualityCheckFrames = 0;
			qualityCheckElapsed = 0;
		}
	}
}

updateViewport();
selectPost('survey-1');
updateTerrain(0);
updateReadouts();
animate();

window.terrainSurvey = {
	scene,
	terrainMesh,
	markerGroup,
	camera,
	controls,
	renderer,
	getState,
	sampleHeight,
	setTime: applyTimeValue,
	selectPost,
	moveSelectedPost
};
