import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  createCreatureEntry,
  pickNextRoutine,
  setCreatureSleepMode,
  updateCreature,
} from "./creatures.js";

const MAX_CREATURES = 40;
const radius = 10;
const sliceThickness = 0.45;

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

const isoDistance = 15;
camera.position.set(isoDistance, isoDistance, isoDistance);
camera.lookAt(0, 0, 0);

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

const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.55);
dirLight.position.set(10, 20, 10);
scene.add(dirLight);

function createRadialSliceTexture() {
  const size = 1024;
  const texCanvas = document.createElement("canvas");
  texCanvas.width = size;
  texCanvas.height = size;
  const ctx = texCanvas.getContext("2d");

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "#ffffff");
  grad.addColorStop(0.45, "#fff3ee");
  grad.addColorStop(0.75, "#ffd4c6");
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

const sliceMesh = new THREE.Mesh(sliceGeometry, [sideMaterial, topMaterial, sideMaterial]);
sliceMesh.position.y = -sliceThickness / 2;
scene.add(sliceMesh);

// zoomer
const zoomInBtn = document.getElementById("zoom-in-btn");
const zoomOutBtn = document.getElementById("zoom-out-btn");

function stepZoom(factor) {
  camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
  camera.updateProjectionMatrix();
}

zoomInBtn.addEventListener("click", () => stepZoom(1.2));
zoomOutBtn.addEventListener("click", () => stepZoom(1 / 1.2));

// etats cene
const creatures = new Map();
let followedCreatureId = null;
let selectedCreatureId = null;

function randomPointOnDisc() {
  const r = Math.sqrt(Math.random()) * (radius - 1.2);
  const theta = Math.random() * Math.PI * 2;
  return {
    x: Math.cos(theta) * r,
    z: Math.sin(theta) * r,
  };
}

function getRoutineContext() {
  return {
    allEntries: Array.from(creatures.values()),
    randomPoint: randomPointOnDisc,
  };
}

function spawnCreature({ name, body, color, accessory }) {
  if (creatures.size >= MAX_CREATURES) {
    alert(`Limite de ${MAX_CREATURES} créatures atteinte sur la map !`);
    return null;
  }

  const pos = randomPointOnDisc();
  const entry = createCreatureEntry({
    name,
    body,
    color,
    accessory,
    x: pos.x,
    z: pos.z,
  });

  scene.add(entry.mesh);
  creatures.set(entry.data.id, entry);
  pickNextRoutine(entry, getRoutineContext());
  return entry;
}

// Pop-up
const popupBackdrop = document.getElementById("popup-backdrop");
const openPopupBtn = document.getElementById("open-popup-btn");
const closePopupBtn = document.getElementById("close-popup-btn");
const form = document.getElementById("create-creature-form");
const inspector = document.getElementById("creature-inspector");

function setPopupOpen(isOpen) {
  popupBackdrop.classList.toggle("is-open", isOpen);
  popupBackdrop.setAttribute("aria-hidden", String(!isOpen));
}

function renderInspector(creatureId) {
  selectedCreatureId = creatureId;
  const entry = creatures.get(creatureId);
  if (!entry) {
    inspector.innerHTML = `<p class="text-secondary mb-0">Clique sur un petit machin sur la map (ou crée-en un) pour voir ses infos.</p>`;
    return;
  }

  const { data, needs, routine, sleepMode } = entry;
  const isFollowing = followedCreatureId === data.id;
  const isSleeping = sleepMode !== "awake";

  const statusLabel =
    sleepMode === "manual_sleep"
      ? "En sommeil (manuel)"
      : sleepMode === "auto_sleep"
      ? "Endormi (recharge)"
      : `Éveillé · ${routine}`;

  inspector.innerHTML = `
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
      <div>
        <strong class="fs-6">${data.name}</strong>
        <span class="badge rounded-pill ${isSleeping ? "text-bg-secondary" : "text-bg-light border"} ms-1">${statusLabel}</span>
      </div>
      <div class="fw-semibold">Score : ${data.score}</div>
    </div>
    <div class="text-secondary mt-1">
      Énergie : ${Math.round(needs.energy)}% · Fun : ${Math.round(needs.fun)}% · Social : ${Math.round(needs.social)}%
    </div>
    <div class="d-flex flex-wrap gap-2 mt-3">
      <button id="btn-plus" class="btn btn-sm btn-outline-dark rounded-pill px-3" type="button">++</button>
      <button id="btn-minus" class="btn btn-sm btn-outline-dark rounded-pill px-3" type="button">--</button>
      <button id="btn-sleep" class="btn btn-sm ${isSleeping ? "btn-primary" : "btn-outline-primary"} rounded-pill px-3" type="button">
        ${isSleeping ? "Réveiller" : "Mettre en sommeil"}
      </button>
      <button id="btn-follow" class="btn btn-sm ${isFollowing ? "btn-dark" : "btn-outline-secondary"} rounded-pill px-3" type="button">
        ${isFollowing ? "Arrêter le suivi" : "Suivre"}
      </button>
    </div>
  `;

  document.getElementById("btn-plus").addEventListener("click", () => {
    data.score += 1;
    needs.fun = Math.min(100, needs.fun + 15);
    renderInspector(data.id);
  });

  document.getElementById("btn-minus").addEventListener("click", () => {
    data.score -= 1;
    needs.fun = Math.max(0, needs.fun - 10);
    renderInspector(data.id);
  });

  document.getElementById("btn-sleep").addEventListener("click", () => {
    const nextMode = entry.sleepMode === "awake" ? "manual_sleep" : "awake";
    setCreatureSleepMode(entry, nextMode, getRoutineContext());
    renderInspector(data.id);
  });

  document.getElementById("btn-follow").addEventListener("click", () => {
    followedCreatureId = followedCreatureId === data.id ? null : data.id;
    renderInspector(data.id);
    if (followedCreatureId) setPopupOpen(false);
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const nameInput = document.getElementById("creature-name");
  const entry = spawnCreature({
    name: nameInput ? nameInput.value : "Machin",
    body: document.getElementById("creature-body").value,
    color: document.getElementById("creature-color").value,
    accessory: document.getElementById("creature-accessory").value,
  });
  if (entry) {
    form.reset();
    document.getElementById("creature-color").value = "#ff9ebb";
    renderInspector(entry.data.id);
    setPopupOpen(false);
  }
});

// Clic sur une créature + curseur pan
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

canvas.addEventListener("pointerdown", (event) => {
  pointerDownPos = { x: event.clientX, y: event.clientY };
  canvas.classList.add("is-panning");
});

window.addEventListener("pointerup", (event) => {
  canvas.classList.remove("is-panning");

  const dist = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
  if (dist > 5 || event.target !== canvas) return;

  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const creatureMeshes = Array.from(creatures.values()).map((c) => c.mesh);
  const hits = raycaster.intersectObjects(creatureMeshes, true);

  if (hits.length > 0) {
    const id = hits[0].object.userData.creatureId;
    if (id) {
      renderInspector(id);
      setPopupOpen(true);
    }
  }
});

controls.addEventListener("start", () => {
  if (followedCreatureId !== null) {
    followedCreatureId = null;
    if (selectedCreatureId) renderInspector(selectedCreatureId);
  }
});

openPopupBtn.addEventListener("click", () => setPopupOpen(true));
closePopupBtn.addEventListener("click", () => setPopupOpen(false));

popupBackdrop.addEventListener("click", (event) => {
  if (event.target === popupBackdrop) setPopupOpen(false);
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setPopupOpen(false);
});

window.addEventListener("resize", () => {
  const next = getCameraBounds();
  camera.left = next.left;
  camera.right = next.right;
  camera.top = next.top;
  camera.bottom = next.bottom;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const first = spawnCreature({ name: "Pip", body: "cube", color: "#9ef8fd", accessory: "antenna" });
if (first) renderInspector(first.data.id);

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const routineCtx = getRoutineContext();

  for (const entry of creatures.values()) {
    const { dx, dz } = updateCreature(entry, dt, routineCtx);

    if (entry.data.id === followedCreatureId) {
      camera.position.x += dx;
      camera.position.z += dz;
      controls.target.x += dx;
      controls.target.z += dz;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);