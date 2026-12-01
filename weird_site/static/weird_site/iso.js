/* ============================================================================
 * iso.js - Three.js isometric scene, synchronization, and main loop
 *
 * Sections:
 * 1. Imports & constants           : Three.js / UI modules and disc settings
 * 2. Renderer, scene & camera      : transparent WebGL rendering, ortho view & controls
 * 3. Lights & ground               : lighting, gradient disc, and PNG overlay
 * 4. HUD controls & slider         : zoom buttons and movement status
 * 5. Clock & synchronized movement : server offset, deterministic seed, and start
 * 6. Creatures & Flask API         : scene addition, creation/POST, and loading/GET
 * 7. Initialization & loop         : UI/data startup, resize, and animate()
 * ============================================================================ */

// ============================================================================
// 1. Imports & constants
// ============================================================================
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCreatureEntry, pickNextTarget } from "./creatures.js";
import { initPopupUI } from "./ui.js";

const MAX_CREATURES = 40;
const radius = 10;
const sliceThickness = 0.45;
const SEGMENT_DURATION_MS = 5000;

// ============================================================================
// 2. Renderer, scene & & camera
// ============================================================================
const canvas = document.getElementById("iso-canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();

const frustumSize = 16;
function getCameraBounds() {
  const aspect = window.innerWidth / window.innerHeight;
  return {
    left: (-frustumSize * aspect) / 2,
    right: (frustumSize * aspect) / 2,
    top: frustumSize / 2,
    bottom: -frustumSize / 2,
  };
}

const bounds = getCameraBounds();
const camera = new THREE.OrthographicCamera(
  bounds.left,
  bounds.right,
  bounds.top,
  bounds.bottom,
  0.1,
  100
);

// Symmetric position for the classical isometric angle
const isoDistance = 15;
camera.position.set(isoDistance, isoDistance, isoDistance);
camera.lookAt(0, 0, 0);

// Pan and zoom only (rotation locked)
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enableRotate = false;
controls.enablePan = true;
controls.panSpeed = 1.0;
controls.minZoom = 0.5;
controls.maxZoom = 3.5;

controls.mouseButtons = {
  LEFT: THREE.MOUSE.PAN,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.PAN,
};

controls.touches = {
  ONE: THREE.TOUCH.PAN,
  TWO: THREE.TOUCH.DOLLY_PAN,
};

// ============================================================================
// 3. lights & floor
// ============================================================================
const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.55);
dirLight.position.set(10, 20, 10);
scene.add(dirLight);

// Generates the pastel gradient texture on top of the disc
function createRadialSliceTexture() {
  const size = 1024;
  const texCanvas = document.createElement("canvas");
  texCanvas.width = size;
  texCanvas.height = size;
  const ctx = texCanvas.getContext("2d");

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "#ffffff");
  grad.addColorStop(0.55, "#ffd4c6");
  grad.addColorStop(1.0, "#c8e4ff");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const sliceGeometry = new THREE.CylinderGeometry(radius, radius, sliceThickness, 96, 1, false);
const topMaterial = new THREE.MeshBasicMaterial({ map: createRadialSliceTexture() });
const sideMaterial = new THREE.MeshStandardMaterial({
  color: "#dcebfb",
  roughness: 0.7,
  metalness: 0.05,
});

// Upper surface of the disk aligned with y = 0
const sliceMesh = new THREE.Mesh(sliceGeometry, [sideMaterial, topMaterial, sideMaterial]);
sliceMesh.position.y = -sliceThickness / 2;
scene.add(sliceMesh);

// Transparent PNG pattern placed just above the disc
const textureLoader = new THREE.TextureLoader();
const overlayUrl = "/weird/static/overlay.png";

const overlayTexture = textureLoader.load(overlayUrl, (tex) => {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
});

const overlayGeometry = new THREE.CircleGeometry(radius - 0.02, 96);
overlayGeometry.rotateX(-Math.PI / 2);

const overlayMaterial = new THREE.MeshBasicMaterial({
  map: overlayTexture,
  transparent: true,
  opacity: 0.15,
  depthWrite: false,
});

const overlayMesh = new THREE.Mesh(overlayGeometry, overlayMaterial);
overlayMesh.position.y = 0.015;
scene.add(overlayMesh);

// ============================================================================
// 4. HUD controls & cursor
// ============================================================================
const zoomInBtn = document.getElementById("zoom-in-btn");
const zoomOutBtn = document.getElementById("zoom-out-btn");

function stepZoom(factor) {
  camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
  camera.updateProjectionMatrix();
}

zoomInBtn.addEventListener("click", () => stepZoom(1.2));
zoomOutBtn.addEventListener("click", () => stepZoom(1 / 1.2));

canvas.addEventListener("pointerdown", () => canvas.classList.add("is-panning"));
window.addEventListener("pointerup", () => canvas.classList.remove("is-panning"));

// ============================================================================
// 5. Clock & synchronized movement
// ============================================================================
let clockOffsetMs = 0;

// resets the local clock to the date header on the server
function updateClockOffsetFromResponse(response) {
  const dateHeader = response.headers.get("Date");
  if (!dateHeader) return;
  const serverMs = Date.parse(dateHeader);
  if (!Number.isNaN(serverMs)) {
    clockOffsetMs = serverMs - Date.now();
  }
}

// deterministic hash -> [0, 1) to ensure the same targets across all clients
function seededRandom(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

// deterministic point within the disc for a given ID and time segment
function deterministicPointOnDisc(creatureId, segmentIndex) {
  const r1 = seededRandom(`${creatureId}:${segmentIndex}:r`);
  const r2 = seededRandom(`${creatureId}:${segmentIndex}:theta`);
  const r = Math.sqrt(r1) * (radius - 1.2);
  const theta = r2 * Math.PI * 2;
  return {
    x: Math.cos(theta) * r,
    z: Math.sin(theta) * r,
  };
}

// Updates the position, orientation, and a small bounce on the current segment
function syncCreatureToClock(entry, nowMs, dt) {
  const id = entry.data.id ?? entry.data.name;
  const segIndex = Math.floor(nowMs / SEGMENT_DURATION_MS);
  const progress = (nowMs % SEGMENT_DURATION_MS) / SEGMENT_DURATION_MS;

  const from = deterministicPointOnDisc(id, segIndex - 1);
  const to = deterministicPointOnDisc(id, segIndex);

  const ease = progress * progress * (3 - 2 * progress);
  const x = from.x + (to.x - from.x) * ease;
  const z = from.z + (to.z - from.z) * ease;

  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distSq = dx * dx + dz * dz;

  if (distSq > 0.0001) {
    const targetYaw = Math.atan2(dx, dz);
    const diff = Math.atan2(
      Math.sin(targetYaw - entry.mesh.rotation.y),
      Math.cos(targetYaw - entry.mesh.rotation.y)
    );
    entry.mesh.rotation.y += diff * Math.min(1, dt * 10);
  }

  const isMoving = distSq > 0.0001 && progress > 0.02 && progress < 0.98;
  entry.mesh.position.y = isMoving ? Math.abs(Math.sin(progress * Math.PI * 6)) * 0.12 : 0;

  entry.data.x = x;
  entry.data.z = z;
  entry.mesh.position.x = x;
  entry.mesh.position.z = z;
}

// ============================================================================
// 6. Creatures & flask API
// ============================================================================
const creatures = new Map();

function randomPointOnDisc() {
  const r = Math.sqrt(Math.random()) * (radius - 1.2);
  const theta = Math.random() * Math.PI * 2;
  return {
    x: Math.cos(theta) * r,
    z: Math.sin(theta) * r,
  };
}

function addCreatureToScene({ id, name, body, color, accessory, x, z, createdAt }) {
  if (creatures.size >= MAX_CREATURES) {
    alert('${MAX_CREATURES} creatures limit !');
    return null;
  }

  const entry = createCreatureEntry({
    id,
    name,
    body,
    color,
    accessory,
    x,
    z,
    createdAt,
  });

  scene.add(entry.mesh);
  creatures.set(entry.data.id, entry);
  pickNextTarget(entry, randomPointOnDisc);
  return entry;
}

async function createAndSaveCreature({ name, body, color, accessory }) {
  if (creatures.size >= MAX_CREATURES) {
    alert('${MAX_CREATURES} creatures limit !');
    return null;
  }

  const pos = randomPointOnDisc();
  const response = await fetch("/weird/api/creatures", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      body,
      color,
      accessory,
      x: pos.x,
      z: pos.z,
    }),
  });

  if (!response.ok) {
    throw new Error("Failed to save creature");
  }

  const saved = await response.json();
  return addCreatureToScene({
    id: saved.id,
    name: saved.name,
    body: saved.body,
    color: saved.color,
    accessory: saved.accessory,
    x: saved.x,
    z: saved.z,
    createdAt: saved.created_at,
  });
}

async function loadSavedCreatures() {
  const response = await fetch("/weird/api/creatures");
  if (!response.ok) return;
  updateClockOffsetFromResponse(response);
  const { creatures: savedList = [] } = await response.json();

  for (const item of savedList) {
    if (creatures.size >= MAX_CREATURES) break;
    addCreatureToScene({
      id: item.id,
      name: item.name,
      body: item.body,
      color: item.color,
      accessory: item.accessory,
      x: item.x,
      z: item.z,
      createdAt: item.created_at,
    });
  }
}

// ============================================================================
// 7. Initialization & loop
// ============================================================================
initPopupUI({ createCreature: createAndSaveCreature });
loadSavedCreatures();

window.addEventListener("resize", () => {
  const next = getCameraBounds();
  camera.left = next.left;
  camera.right = next.right;
  camera.top = next.top;
  camera.bottom = next.bottom;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const clockNow = Date.now() + clockOffsetMs;
  for (const entry of creatures.values()) {
    syncCreatureToClock(entry, clockNow, dt);
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);