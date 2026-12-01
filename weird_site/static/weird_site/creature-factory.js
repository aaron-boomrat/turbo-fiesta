/* ============================================================================
 * creature-factory.js - Procedural construction of creatures and initial state
 *
 * Sections:
 * 1. Imports & shared assets  : Three.js, eye assets, and accessories
 * 2. Geometries & accessories : body shape and head variations
 * 3. Mesh assembly            : complete 3D group (body, eyes, accessory)
 * 4. Creature input factory   : normalized data object + runtime state
 * ============================================================================ */

// ============================================================================
// 1. Imports & Shared Materials
// ============================================================================
import * as THREE from "three";

const eyeMat = new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.4 });
const accMat = new THREE.MeshStandardMaterial({ color: "#ffd166", roughness: 0.35 });

// ============================================================================
// 2. Geometries & Accessories
// ============================================================================

// Selects the main geometry based on the type of solid requested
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

// Assembled the optional accessory mounted on top of the body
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
// 3. mesh assembly
// ============================================================================

// Combine the body, eyes (+Z), and accessories into a group ready for the stage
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

  // Eyes positioned toward +Z to match the orientation atan2(dx, dz)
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
// 4. Creature Entry Factory
// ============================================================================

// Creates the complete structure (normalized data + mesh + runtime parameters)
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