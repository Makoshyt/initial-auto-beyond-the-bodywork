/**
 * Applies the exploded view and the openings (features/explorer/articulation.ts) to a
 * Three.js model. The rest transform of every moving node is captured once when the
 * controller is created; every pose is computed from that rest transform (never
 * accumulated), so factor 0 restores the original transform exactly, and `dispose()`
 * puts every node back at rest.
 *
 * No WebGL needed: works on plain Three.js objects (tested in jsdom).
 */
import { type Object3D, Quaternion, Vector3 } from "three";
import { type ArticulatedPart, computePartPose, type PartMotion, type Vec3 } from "../articulation";

export interface ArticulationController {
  /** Parts actually found in the model (by nodeName). */
  readonly partIds: readonly string[];
  /** Applies the explode factor and the opening factors (by component id). */
  /**
   * `motions` (by component id) moves parts from rest first — the engine animation — so
   * it combines with the exploded view. Parts without a motion start from rest.
   */
  apply(
    explode: number,
    openings: Readonly<Record<string, number>>,
    motions?: ReadonlyMap<string, PartMotion> | undefined,
  ): void;
  /** Puts every node back at its rest transform (idempotent). */
  dispose(): void;
}

const AXIS_VECTORS = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
} as const;

function nodeNameOf(object: Object3D): string | null {
  const tagged = object.userData?.ivfNodeName;
  if (typeof tagged === "string") return tagged;
  return object.name || null;
}

/** First (top-most, pre-order) object of the hierarchy carrying each nodeName. */
function findNodes(root: Object3D, names: ReadonlySet<string>): Map<string, Object3D> {
  const found = new Map<string, Object3D>();
  root.traverse((object) => {
    if (object === root) return;
    const name = nodeNameOf(object);
    if (name !== null && names.has(name) && !found.has(name)) found.set(name, object);
  });
  return found;
}

interface Entry {
  part: ArticulatedPart;
  node: Object3D;
  restPosition: Vec3;
  restQuaternion: Quaternion;
}

export function createArticulationController(root: Object3D, parts: readonly ArticulatedPart[]): ArticulationController {
  const nodes = findNodes(root, new Set(parts.map((p) => p.nodeName)));
  const entries: Entry[] = [];
  const usedNodes = new Set<Object3D>();
  for (const part of parts) {
    const node = nodes.get(part.nodeName);
    if (!node || usedNodes.has(node)) continue;
    usedNodes.add(node);
    entries.push({
      part,
      node,
      restPosition: [node.position.x, node.position.y, node.position.z],
      restQuaternion: node.quaternion.clone(),
    });
  }

  const turn = new Quaternion();
  let disposed = false;

  const apply: ArticulationController["apply"] = (explode, openings, motions) => {
    if (disposed) return;
    for (const { part, node, restPosition, restQuaternion } of entries) {
      const motion = motions?.get(part.id);
      const base: Vec3 = motion
        ? [
            restPosition[0] + motion.translation[0],
            restPosition[1] + motion.translation[1],
            restPosition[2] + motion.translation[2],
          ]
        : restPosition;
      const pose = computePartPose(part, base, explode, openings[part.id] ?? 0);
      node.position.set(pose.position[0], pose.position[1], pose.position[2]);
      node.quaternion.copy(restQuaternion);
      // Rotations in parent space, on top of the rest orientation: motion, then hinge.
      for (const rotation of [motion, pose.rotation]) {
        if (!rotation || rotation.angle === 0) continue;
        node.quaternion.premultiply(turn.setFromAxisAngle(AXIS_VECTORS[rotation.axis], rotation.angle));
      }
    }
  };

  const dispose = () => {
    if (disposed) return;
    for (const { node, restPosition, restQuaternion } of entries) {
      node.position.set(restPosition[0], restPosition[1], restPosition[2]);
      node.quaternion.copy(restQuaternion);
    }
    disposed = true;
  };

  return { partIds: entries.map((e) => e.part.id), apply, dispose };
}
