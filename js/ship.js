
import * as THREE from 'three';
import { createGoingMerryMesh } from './models.js';

function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if (((zi > z) !== (zj > z)) && x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-6) + xi) inside = !inside;
  }
  return inside;
}

function distanceToSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lengthSq, 0, 1) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

function signedShoreDistance(position, island) {
  // Keep the Foosha pier corridor open across both overlapping island shapes.
  if (Math.abs(position.x - 5) < 7.2 && position.z > 20 && position.z < 64) return Infinity;
  if (island.id === 'dawn-mainland' && Math.hypot(position.x, position.z) < 50) return Infinity;
  if (island.id === 'logue' && Math.abs(position.x + 92) < 9 && position.z > -578 && position.z < -515) return Infinity;
  if (island.polygon?.length) {
    const polygon = island.polygon;
    let edgeDistance = Infinity;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      edgeDistance = Math.min(edgeDistance, distanceToSegment(position.x, position.z, a[0], a[1], b[0], b[1]));
    }
    return pointInPolygon(position.x, position.z, polygon) ? -edgeDistance : edgeDistance;
  }
  return Math.hypot(position.x - island.center.x, position.z - island.center.z) - island.radius;
}

function signedDockDistance(position, dock) {
  const dx = Math.max(Math.abs(position.x - dock.x) - dock.halfX, 0);
  const dz = Math.max(Math.abs(position.z - dock.z) - dock.halfZ, 0);
  const outside = Math.hypot(dx, dz);
  const inside = Math.min(Math.max(Math.abs(position.x - dock.x) - dock.halfX, Math.abs(position.z - dock.z) - dock.halfZ), 0);
  return outside + inside;
}

export class PirateShip {
  constructor(scene) {
    this.mesh = createGoingMerryMesh();
    this.mesh.position.set(5, 0, 70);
    scene.add(this.mesh);

    this.speed = 0;
    this.maxSpeed = 42;
    this.reverseSpeed = 14;
    this.acceleration = 20;
    this.braking = 28;

    this.chartBonus = 0;
    this.isControlled = false;
    this.turnSpeed = 1.15;

    this.waterTime = 0;
    this.baseY = 0;
  }

  canBoard(position) {
    const dx = position.x - this.mesh.position.x;
    const dz = position.z - this.mesh.position.z;

    return Math.sqrt(dx * dx + dz * dz) < 15;
  }

  update(dt, keys = {}, world) {
    dt = Math.min(dt, 0.05);
    this.waterTime += dt;

    if (!this.isControlled) {
      this.speed *= Math.exp(-1.8 * dt);
    } else {
      if (keys['KeyW']) {
        this.speed = Math.min(
          this.maxSpeed + this.chartBonus,
          this.speed + this.acceleration * dt
        );
      } else if (keys['KeyS']) {
        this.speed = Math.max(
          -this.reverseSpeed,
          this.speed - this.braking * dt
        );
      } else {
        this.speed *= Math.exp(-0.65 * dt);
      }

      if (Math.abs(this.speed) > 0.05) {
        const direction = this.speed >= 0 ? 1 : -1;

        if (keys['KeyA']) {
          this.mesh.rotation.y += this.turnSpeed * dt * direction;
        }

        if (keys['KeyD']) {
          this.mesh.rotation.y -= this.turnSpeed * dt * direction;
        }
      }
    }

    const forward = new THREE.Vector3(
      Math.sin(this.mesh.rotation.y),
      0,
      Math.cos(this.mesh.rotation.y)
    );

    const travel = this.speed * dt;
    const start = this.mesh.position.clone();
    const proposed = start.clone().addScaledVector(forward, travel);
    let blocked = false;
    if (Math.abs(travel) > 0.001) {
      const samples = Math.max(1, Math.ceil(Math.abs(travel) / 1.5));
      for (const dock of world?.dockColliders || []) {
        const startDock = signedDockDistance(start, dock) - 4.0;
        const endDock = signedDockDistance(proposed, dock) - 4.0;
        if (startDock < 0 && endDock <= startDock + 0.02) { blocked = true; break; }
        if (startDock >= 0) {
          for (let i = 1; i <= samples; i++) {
            const sample = start.clone().lerp(proposed, i / samples);
            if (signedDockDistance(sample, dock) < 4.0) { blocked = true; break; }
          }
        }
        if (blocked) break;
      }
    }
    if (!blocked && world?.islands?.length && Math.abs(travel) > 0.001) {
      const samples = Math.max(1, Math.ceil(Math.abs(travel) / 1.5));
      for (const island of world.islands) {
        const startDistance = signedShoreDistance(start, island);
        const endDistance = signedShoreDistance(proposed, island);
        if (startDistance < 4.2) {
          // If a saved ship is already aground, allow it to move outward only.
          if (endDistance <= startDistance + 0.02) { blocked = true; break; }
        } else {
          for (let i = 1; i <= samples; i++) {
            const sample = start.clone().lerp(proposed, i / samples);
            if (signedShoreDistance(sample, island) < 4.2) { blocked = true; break; }
          }
          if (blocked) break;
        }
      }
    }
    if (blocked) {
      this.speed = 0;
      this.mesh.position.copy(start);
    } else {
      this.mesh.position.copy(proposed);
    }

    // gentle movement on the water
    this.mesh.position.y =
      this.baseY + Math.sin(this.waterTime * 1.5) * 0.12;

    this.mesh.rotation.z = Math.sin(this.waterTime * 0.9) * 0.018;
    this.mesh.rotation.x = Math.sin(this.waterTime * 1.2) * 0.012;
    this.mesh.userData.sails?.forEach((sail,i)=>{sail.rotation.z=Math.sin(this.waterTime*1.15+i*.9)*.018;});
    if(this.mesh.userData.flag)this.mesh.userData.flag.rotation.y=Math.sin(this.waterTime*3.1)*.18;
  }
}
