/* ============================================================================
 * creature-factory.js — Construction procédurale des machins et état initial
 *
 * Sections :
 * 1. Imports & matériaux partagés : Three.js, matériaux yeux et accessoires
 * 2. Géométries & accessoires     : forme du corps et variantes sur la tête
 * 3. Assemblage du mesh           : groupe 3D complet (corps, yeux, accessoire)
 * 4. Fabrique d'entrée créature   : objet data normalisé + état runtime
 * ============================================================================ */

// ============================================================================
// 1. Imports & matériaux partagés
// ============================================================================
import * as THREE from "three";

const eyeMat = new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.4 });
const accMat = new THREE.MeshStandardMaterial({ color: "#ffd166", roughness: 0.35 });

// ============================================================================
// 2. Géométries & accessoires
// ============================================================================

// Choisit la géométrie principale selon le type de corps demandé
function buildBodyGeometry(bodyType) {
  switch (bodyType) {
    case "cube":
      return new THREE.BoxGeometry(0.9, 1.0, 0.9);
    case "cone":
      return new THREE.ConeGeometry(0.58, 1.25, 24);
    case "capsule":
    default:
      return new THREE.CapsuleGeometry(0.45, 0.45, 8, 16);
  }
}

// Construit l'accessoire optionnel placé au-dessus du corps
function buildAccessory(accessoryType) {
  const group = new THREE.Group();
  if (!accessoryType || accessoryType === "none") return group;

  if (accessoryType === "hat") {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 20), accMat);
    brim.position.y = 1.15;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.35, 20), accMat);
    crown.position.y = 1.35;
    group.add(brim, crown);
  } else if (accessoryType === "antenna") {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 10), accMat);
    stem.position.y = 1.3;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), accMat);
    tip.position.y = 1.55;
    group.add(stem, tip);
  } else if (accessoryType === "halo") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 12, 28), accMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.42;
    group.add(ring);
  }

  return group;
}

// ============================================================================
// 3. Assemblage du mesh
// ============================================================================

// Assemble corps, yeux (+Z) et accessoires dans un groupe prêt pour la scène
export function createCreatureMesh(data) {
  const root = new THREE.Group();
  root.userData.creatureId = data.id;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: data.color || "#ff9ebb",
    roughness: 0.55,
  });

  const bodyMesh = new THREE.Mesh(buildBodyGeometry(data.body), bodyMat);
  bodyMesh.position.y = 0.72;
  bodyMesh.userData.creatureId = data.id;
  root.add(bodyMesh);

  // Yeux placés vers +Z pour correspondre à l'orientation atan2(dx, dz)
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), eyeMat);
  leftEye.position.set(-0.16, 0.85, 0.42);
  leftEye.userData.creatureId = data.id;

  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), eyeMat);
  rightEye.position.set(0.16, 0.85, 0.42);
  rightEye.userData.creatureId = data.id;

  root.add(leftEye, rightEye);

  const accessoriesGroup = buildAccessory(data.accessory);
  accessoriesGroup.traverse((child) => {
    child.userData.creatureId = data.id;
  });
  root.add(accessoriesGroup);

  root.position.set(data.x ?? 0, 0, data.z ?? 0);
  return root;
}

// ============================================================================
// 4. Fabrique d'entrée créature
// ============================================================================

// Crée la structure complète (données normalisées + mesh + paramètres runtime)
export function createCreatureEntry({ id, name, body, color, accessory, x, z, createdAt }) {
  const data = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())),
    name: (name || "").trim() || "Machin",
    body: body || "capsule",
    color: color || "#ff9ebb",
    accessory: accessory || "none",
    x,
    z,
    createdAt: createdAt || new Date().toISOString(),
  };

  const mesh = createCreatureMesh(data);

  return {
    data,
    mesh,
    targetX: x,
    targetZ: z,
    speed: 1.2,
    waitTimer: 0.4,
    bobPhase: Math.random() * Math.PI * 2,
  };
}