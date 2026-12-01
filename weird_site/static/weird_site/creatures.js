import * as THREE from "three";

const eyeMat = new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.4 });
const accMat = new THREE.MeshStandardMaterial({ color: "#ffd166", roughness: 0.35 });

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

export function createCreatureEntry({ name, body, color, accessory, x, z }) {
  const data = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    name: (name || "").trim() || "Machin",
    body: body || "capsule",
    color: color || "#ff9ebb",
    accessory: accessory || "none",
    score: 0,
    x,
    z,
  };

  const mesh = createCreatureMesh(data);

  return {
    data,
    mesh,
    needs: {
      energy: 65 + Math.random() * 35,
      fun: 70 + Math.random() * 30,
      social: 70 + Math.random() * 30,
    },
    sleepMode: "awake", // "awake" | "auto_sleep" | "manual_sleep"
    routine: "wander",
    targetX: x,
    targetZ: z,
    speed: 1.4,
    waitTimer: 0.2,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

export function pickNextRoutine(entry, { allEntries, randomPoint }) {
  if (entry.sleepMode !== "awake") {
    entry.routine = "sleeping";
    return;
  }

  const { needs } = entry;

  if (needs.energy < 25) {
    entry.sleepMode = "auto_sleep";
    entry.routine = "sleeping";
    return;
  }

  if (needs.social < 35 && allEntries.length > 1) {
    const others = allEntries.filter(
      (c) => c.data.id !== entry.data.id && c.sleepMode === "awake"
    );
    const buddy = others[Math.floor(Math.random() * others.length)];
    if (buddy) {
      entry.routine = "seek_social";
      entry.targetX = buddy.mesh.position.x;
      entry.targetZ = buddy.mesh.position.z;
      entry.speed = 1.6;
      return;
    }
  }

  if (Math.random() < 0.3) {
    entry.routine = "chill";
    entry.waitTimer = 1.2 + Math.random() * 2.0;
  } else {
    entry.routine = "wander";
    const pt = randomPoint();
    entry.targetX = pt.x;
    entry.targetZ = pt.z;
    entry.speed = 0.9 + Math.random() * 1.1;
  }
}

export function setCreatureSleepMode(entry, mode, routineCtx) {
  entry.sleepMode = mode;
  entry.waitTimer = 0;

  if (mode === "awake") {
    pickNextRoutine(entry, routineCtx);
  } else {
    entry.routine = "sleeping";
  }
}

export function updateCreature(entry, dt, routineCtx) {
  const prevX = entry.mesh.position.x;
  const prevZ = entry.mesh.position.z;

  if (entry.sleepMode !== "awake") {
    entry.needs.energy = Math.min(100, entry.needs.energy + dt * 8.0);
    entry.bobPhase += dt * 1.4;
    entry.mesh.position.y = -0.06 + Math.sin(entry.bobPhase) * 0.015;
    entry.mesh.scale.y = THREE.MathUtils.lerp(entry.mesh.scale.y, 0.88, dt * 6);

    if (entry.sleepMode === "auto_sleep" && entry.needs.energy >= 85) {
      setCreatureSleepMode(entry, "awake", routineCtx);
    }
  } else {
    entry.mesh.scale.y = THREE.MathUtils.lerp(entry.mesh.scale.y, 1.0, dt * 8);
    entry.needs.energy = Math.max(0, entry.needs.energy - dt * 1.4);
    entry.needs.fun = Math.max(0, entry.needs.fun - dt * 1.1);
    entry.needs.social = Math.max(0, entry.needs.social - dt * 1.2);

    if (entry.needs.energy < 25) {
      setCreatureSleepMode(entry, "auto_sleep", routineCtx);
    } else {
      entry.bobPhase += dt * (entry.routine === "chill" ? 2.2 : 6.0);
      entry.mesh.position.y = Math.max(0, Math.sin(entry.bobPhase) * 0.06);

      if (entry.waitTimer > 0) {
        entry.waitTimer -= dt;
        if (entry.routine === "seek_social") {
          entry.needs.social = Math.min(100, entry.needs.social + dt * 12);
        }
        if (entry.waitTimer <= 0) {
          pickNextRoutine(entry, routineCtx);
        }
      } else {
        const dx = entry.targetX - prevX;
        const dz = entry.targetZ - prevZ;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.25) {
          if (entry.routine === "seek_social") {
            entry.waitTimer = 1.6;
          } else {
            pickNextRoutine(entry, routineCtx);
          }
        } else {
          const step = Math.min(entry.speed * dt, dist);
          const nx = prevX + (dx / dist) * step;
          const nz = prevZ + (dz / dist) * step;
          entry.mesh.position.x = nx;
          entry.mesh.position.z = nz;
          entry.data.x = nx;
          entry.data.z = nz;
          entry.mesh.rotation.y = Math.atan2(dx, dz);
        }
      }
    }
  }

  return {
    dx: entry.mesh.position.x - prevX,
    dz: entry.mesh.position.z - prevZ,
  };
}