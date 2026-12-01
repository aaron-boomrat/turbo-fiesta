/* ============================================================================
 * creatures.js — Utilitaires d'état et logique de déplacement des machins
 *
 * Sections :
 * 1. Imports & ré-exports : fabriques importées depuis creature-factory.js
 * 2. Cibles & déplacement : choix d'un point cible et mise à jour par frame
 * ============================================================================ */

// ============================================================================
// 1. Imports & ré-exports
// ============================================================================
import { createCreatureEntry, createCreatureMesh } from "./creature-factory.js";

export { createCreatureEntry, createCreatureMesh };

// ============================================================================
// 2. Cibles & déplacement
// ============================================================================

// Choisit un nouveau point sur le disque, une vitesse et une courte pause
export function pickNextTarget(entry, randomPoint) {
  const pt = randomPoint();
  entry.targetX = pt.x;
  entry.targetZ = pt.z;
  entry.speed = 0.9 + Math.random() * 1.1;
  entry.waitTimer = 0.4 + Math.random() * 1.2;
}

// Avance le déplacement local et l'oscillation verticale sur un pas de temps dt
// (non appelé quand le mouvement est piloté par syncCreatureToClock dans iso.js)
export function updateCreature(entry, dt, randomPoint) {
  const prevX = entry.mesh.position.x;
  const prevZ = entry.mesh.position.z;

  entry.bobPhase += dt * 5.0;
  entry.mesh.position.y = Math.max(0, Math.sin(entry.bobPhase) * 0.05);

  if (entry.waitTimer > 0) {
    entry.waitTimer -= dt;
  } else {
    const dx = entry.targetX - prevX;
    const dz = entry.targetZ - prevZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.2) {
      pickNextTarget(entry, randomPoint);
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