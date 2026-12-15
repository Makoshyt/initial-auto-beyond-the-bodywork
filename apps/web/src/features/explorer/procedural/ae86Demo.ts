/**
 * Procedural demonstration geometry for the `ae86-demo` IVF package
 * (asset path `procedural:ae86-demo`).
 *
 * A stylised low-poly representation — NOT an exact replica of any real vehicle:
 * chamfered body blocks, hinged hood and doors, four wheels and an inline-4
 * twin-cam engine (block, head, valve cover, pistons, rods, crankshaft, camshafts,
 * intake and exhaust manifolds).
 *
 * Conventions (same as glTF, documented in docs/ivf/SPEC.md):
 * - right-handed, +Y up, +Z = vehicle front, +X = vehicle left; 1 scene unit ≈ 1 m
 *   (presentation proportions, not technical measurements);
 * - every IVF component is ONE node, a direct child of the root, whose `name` is the
 *   component `nodeName`. The root has no transform, so a node's local position is
 *   also its scene position and IVF `explodeOffset`/hinge pivots apply directly;
 * - hinged nodes (hood, doors) have their origin ON the hinge pivot declared in the
 *   manifest: opening = rotating the node about the declared local axis;
 * - crankshaft and camshafts have their origin on their rotation axis (local Z);
 *   pistons have their origin on the wrist pin; rods on the big end (crankpin), with
 *   the rod body along local +Y. See `crankSliderPose`.
 *
 * Draw calls are kept low: geometries are shared between identical parts (4 pistons,
 * 4 rods, 4 wheels, 2 doors, 2 camshafts), static body pieces are merged per material,
 * and there is a single material per surface role. Because materials are shared, the
 * viewer must not mutate them to highlight one part (override per mesh instead).
 *
 * Nothing here touches the DOM or a WebGL context: it runs in Node/jsdom tests.
 */
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Shape,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { palette } from "../../../design/tokens";

/** Id used in the IVF asset path `procedural:ae86-demo`. */
export const AE86_DEMO_PROCEDURAL_ID = "ae86-demo";
export const AE86_DEMO_ROOT_NAME = "AE86_Demo";

export type Vec3 = readonly [number, number, number];

/** Node names, identical to the `nodeName` of the components of the IVF example. */
export const AE86_DEMO_NODE_NAMES = [
  "Body_Shell",
  "Body_Hood",
  "Body_Door_Left",
  "Body_Door_Right",
  "Wheel_Front_Left",
  "Wheel_Front_Right",
  "Wheel_Rear_Left",
  "Wheel_Rear_Right",
  "Engine_Block",
  "Engine_Head",
  "Engine_ValveCover",
  "Engine_Piston_1",
  "Engine_Piston_2",
  "Engine_Piston_3",
  "Engine_Piston_4",
  "Engine_Rod_1",
  "Engine_Rod_2",
  "Engine_Rod_3",
  "Engine_Rod_4",
  "Engine_Crankshaft",
  "Engine_Camshaft_Intake",
  "Engine_Camshaft_Exhaust",
  "Engine_IntakeManifold",
  "Exhaust_Manifold",
] as const;

export type Ae86DemoNodeName = (typeof AE86_DEMO_NODE_NAMES)[number];

/** Hinge pivots (scene units) — must match the `open` hinges of the IVF manifest. */
export const AE86_DEMO_HINGE_PIVOTS = {
  Body_Hood: [0, 1.0, 0.75],
  Body_Door_Left: [0.82, 0.6, 0.55],
  Body_Door_Right: [-0.82, 0.6, 0.55],
} as const satisfies Partial<Record<Ae86DemoNodeName, Vec3>>;

const WHEEL_RADIUS = 0.3;
const WHEEL_WIDTH = 0.19;
const WHEEL_TRACK_X = 0.7;
const WHEEL_BASE_Z = 1.2;
const BODY_HALF_WIDTH = 0.82;

/**
 * Engine layout (scene units). `crankRadius`/`rodLength` match the `four-stroke-cycle`
 * animation params of the manifest; they are proportions, not technical specs.
 */
export const AE86_DEMO_ENGINE = {
  /** Centre of the crankshaft axis (longitudinal engine: crank axis along Z). */
  origin: [0, 0.55, 1.4] as Vec3,
  crankRadius: 0.04,
  rodLength: 0.13,
  cylinderPitch: 0.095,
  pistonRadius: 0.039,
  /** Piston crown height above the wrist pin. */
  crownHeight: 0.035,
  /** Crankpin phase (rad) per cylinder 1..4 (cylinder 1 at the front): flat-plane 0-180-180-0. */
  crankPhases: [0, Math.PI, Math.PI, 0] as readonly number[],
  /** Camshaft axes relative to the origin: intake on the right (-X), exhaust on the left (+X). */
  camshaftOffsetX: 0.05,
  camshaftHeight: 0.285,
} as const;

const ENGINE = AE86_DEMO_ENGINE;
/** Block deck height above the crank axis (piston crown at TDC). */
const DECK = ENGINE.crankRadius + ENGINE.rodLength + ENGINE.crownHeight;

export interface CrankSliderPose {
  /** Wrist-pin height above the crank axis. */
  pinY: number;
  /** Crankpin position (x, y) relative to the crank axis. */
  crankpin: readonly [number, number];
  /** Rod rotation about Z (rad) so its local +Y points from crankpin to wrist pin. */
  rodAngle: number;
  /** Crankshaft node rotation about Z (rad) for this crank angle. */
  crankRotationZ: number;
}

/**
 * Slider-crank kinematics (pure). `theta` is the crankpin angle measured from top dead
 * centre (+Y); the crankpin sits at (r·sinθ, r·cosθ). Educational, not a physical model.
 */
export function crankSliderPose(theta: number, crankRadius: number, rodLength: number): CrankSliderPose {
  if (![theta, crankRadius, rodLength].every(Number.isFinite) || crankRadius <= 0 || rodLength <= crankRadius) {
    throw new RangeError("crankSliderPose requires finite theta and 0 < crankRadius < rodLength");
  }
  const sx = crankRadius * Math.sin(theta);
  const cy = crankRadius * Math.cos(theta);
  return {
    pinY: cy + Math.sqrt(rodLength * rodLength - sx * sx),
    crankpin: [sx, cy],
    rodAngle: Math.asin(sx / rodLength),
    crankRotationZ: -theta,
  };
}

export type Ae86DemoMaterialKey =
  | "paint"
  | "glass"
  | "trim"
  | "lamp"
  | "tailLamp"
  | "rubber"
  | "rim"
  | "engineAlloy"
  | "engineSteel"
  | "engineAccent"
  | "exhaust";

export interface Ae86DemoModel {
  /** Root group (`AE86_Demo`); add it to the scene as is. */
  root: Group;
  /** Every IVF node by `nodeName`. */
  nodes: ReadonlyMap<Ae86DemoNodeName, Object3D>;
  /** One shared material per surface role. */
  materials: Readonly<Record<Ae86DemoMaterialKey, MeshStandardMaterial>>;
  /** Every geometry owned by the model (each one listed once, even when shared). */
  geometries: readonly BufferGeometry[];
  /** Releases geometries and materials (idempotent). Call when unmounting the viewer. */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Geometry helpers (all pure, no shared module state)
// ---------------------------------------------------------------------------

/** Box of exact outer size w×h×d centred at the origin, with chamfered edges. */
function chamferBox(w: number, h: number, d: number, bevel: number): BufferGeometry {
  const b = Math.min(bevel, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  if (b <= 0) return new BoxGeometry(w, h, d);
  const shape = new Shape();
  shape.moveTo(-w / 2 + b, -h / 2 + b);
  shape.lineTo(w / 2 - b, -h / 2 + b);
  shape.lineTo(w / 2 - b, h / 2 - b);
  shape.lineTo(-w / 2 + b, h / 2 - b);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: d - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: 0,
    bevelSegments: 1,
    curveSegments: 1,
    steps: 1,
  });
  // Extrusion spans [-b, d - b] along Z: centre it.
  geometry.translate(0, 0, -(d / 2 - b));
  return geometry;
}

/**
 * Side profile drawn in the (z, y) plane, extruded symmetrically along X with a
 * chamfer. `width` is the extrusion width before the chamfer.
 */
function profileExtrusion(shape: Shape, width: number, bevel: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(width - 2 * bevel, 1e-3),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 1,
    curveSegments: 6,
    steps: 1,
  });
  geometry.translate(0, 0, -(width / 2 - bevel));
  // Shape x → scene Z, extrusion depth → scene X.
  geometry.rotateY(-Math.PI / 2);
  return geometry;
}

/** Cylinder whose axis is scene X (wheels). */
function cylinderX(radius: number, length: number, segments: number): BufferGeometry {
  return new CylinderGeometry(radius, radius, length, segments, 1).rotateZ(Math.PI / 2);
}

/** Cylinder whose axis is scene Z (shafts, pins). */
function cylinderZ(radius: number, length: number, segments: number): BufferGeometry {
  return new CylinderGeometry(radius, radius, length, segments, 1).rotateX(Math.PI / 2);
}

function at(geometry: BufferGeometry, x: number, y: number, z: number): BufferGeometry {
  return geometry.translate(x, y, z);
}

/** Merges parts into a single geometry (one draw call) and frees the parts. */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const prepared = parts.map((part) => {
    const flat = part.index ? part.toNonIndexed() : part;
    flat.clearGroups();
    return flat;
  });
  const merged = mergeGeometries(prepared, false);
  for (const geometry of new Set([...parts, ...prepared])) geometry.dispose();
  if (!merged) throw new Error("ae86Demo: incompatible geometries cannot be merged");
  return merged;
}

/** Side profile with a wheel arch cut into the bottom edge. */
function archedProfile(
  startZ: number,
  endZ: number,
  archZ: number,
  archRadius: number,
  bottomY: number,
  topStartY: number,
  topEndY: number,
): Shape {
  const dir = Math.sign(endZ - startZ);
  const shape = new Shape();
  shape.moveTo(startZ, bottomY);
  shape.lineTo(archZ - dir * archRadius, bottomY);
  // Over the top of the arch: from the side nearer `startZ` to the far side.
  if (dir > 0) shape.absarc(archZ, bottomY, archRadius, Math.PI, 0, true);
  else shape.absarc(archZ, bottomY, archRadius, 0, Math.PI, false);
  shape.lineTo(endZ, bottomY);
  shape.lineTo(endZ, topEndY);
  shape.lineTo(startZ, topStartY);
  shape.closePath();
  return shape;
}

function createMaterials(): Record<Ae86DemoMaterialKey, MeshStandardMaterial> {
  const m = (name: string, color: string, roughness: number, metalness: number, emissive?: string) => {
    const material = new MeshStandardMaterial({ name, color, roughness, metalness });
    if (emissive) {
      material.emissive.set(emissive);
      material.emissiveIntensity = 0.6;
    }
    return material;
  };
  return {
    paint: m("ae86Demo.paint", palette.editorial, 0.35, 0.1),
    glass: m("ae86Demo.glass", "#1c2228", 0.08, 0.6),
    trim: m("ae86Demo.trim", palette.graphite, 0.75, 0.05),
    lamp: m("ae86Demo.lamp", "#e8e6dc", 0.2, 0.1, "#3a3a32"),
    tailLamp: m("ae86Demo.tailLamp", palette.signal, 0.3, 0.05, "#3a0a0e"),
    rubber: m("ae86Demo.rubber", "#161616", 0.95, 0),
    rim: m("ae86Demo.rim", palette.metal, 0.35, 0.8),
    engineAlloy: m("ae86Demo.engineAlloy", "#9a9ea5", 0.5, 0.6),
    engineSteel: m("ae86Demo.engineSteel", "#5d636b", 0.4, 0.85),
    engineAccent: m("ae86Demo.engineAccent", palette.signal, 0.45, 0.2),
    exhaust: m("ae86Demo.exhaust", "#6b5a4c", 0.6, 0.7),
  };
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/**
 * Builds a fresh, independent instance of the demonstration model (its own geometries
 * and materials). Call `dispose()` when the viewer unmounts.
 */
export function buildAe86Demo(): Ae86DemoModel {
  const geometries: BufferGeometry[] = [];
  const own = (geometry: BufferGeometry): BufferGeometry => {
    geometries.push(geometry);
    return geometry;
  };
  const materials = createMaterials();

  const root = new Group();
  root.name = AE86_DEMO_ROOT_NAME;
  root.userData = { procedural: AE86_DEMO_PROCEDURAL_ID, demonstration: true };

  const nodes = new Map<Ae86DemoNodeName, Object3D>();
  const addNode = (name: Ae86DemoNodeName, position: Vec3, rotationZ = 0): Group => {
    const node = new Group();
    node.name = name;
    node.position.set(position[0], position[1], position[2]);
    node.rotation.z = rotationZ;
    node.userData = {
      ivfNodeName: name,
      demonstration: true,
      restPosition: [position[0], position[1], position[2]],
      restRotation: [0, 0, rotationZ],
    };
    root.add(node);
    nodes.set(name, node);
    return node;
  };
  const addMesh = (
    node: Group,
    part: string,
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    offset: Vec3 = [0, 0, 0],
  ): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `${node.name}.${part}`;
    mesh.position.set(offset[0], offset[1], offset[2]);
    mesh.userData = { ivfNodeName: node.name };
    node.add(mesh);
    return mesh;
  };

  // --- Body shell: static pieces merged per material ---------------------------
  const shell = addNode("Body_Shell", [0, 0, 0]);

  const frontFender = archedProfile(0.55, 2.0, WHEEL_BASE_Z, 0.36, 0.28, 0.95, 0.93);
  const rearBody = archedProfile(-0.55, -2.1, -WHEEL_BASE_Z, 0.36, 0.28, 0.97, 0.95);
  const paintParts = [
    at(profileExtrusion(frontFender, 0.12, 0.015), BODY_HALF_WIDTH - 0.06, 0, 0),
    at(profileExtrusion(frontFender, 0.12, 0.015), -(BODY_HALF_WIDTH - 0.06), 0, 0),
    profileExtrusion(rearBody, BODY_HALF_WIDTH * 2, 0.015),
    at(chamferBox(BODY_HALF_WIDTH * 2, 0.6, 0.12, 0.02), 0, 0.62, 2.04),
    at(chamferBox(0.12, 0.1, 1.1, 0.015), BODY_HALF_WIDTH - 0.06, 0.23, 0),
    at(chamferBox(0.12, 0.1, 1.1, 0.015), -(BODY_HALF_WIDTH - 0.06), 0.23, 0),
    at(chamferBox(1.4, 0.035, 0.92, 0.012), 0, 1.31, -0.4),
  ];
  addMesh(shell, "paint", own(merge(paintParts)), materials.paint);

  const greenhouse = new Shape();
  greenhouse.moveTo(0.75, 0.95);
  greenhouse.lineTo(0.05, 1.3);
  greenhouse.lineTo(-0.85, 1.3);
  greenhouse.lineTo(-1.95, 0.96);
  greenhouse.closePath();
  addMesh(shell, "glass", own(profileExtrusion(greenhouse, 1.52, 0.02)), materials.glass);

  const seatBase = (x: number) => at(chamferBox(0.46, 0.1, 0.5, 0.02), x, 0.38, -0.05);
  const seatBack = (x: number) => at(chamferBox(0.46, 0.6, 0.1, 0.02), x, 0.68, -0.33);
  const trimParts = [
    at(chamferBox(1.7, 0.14, 0.14, 0.03), 0, 0.36, 2.14),
    at(chamferBox(1.7, 0.14, 0.14, 0.03), 0, 0.36, -2.14),
    at(new BoxGeometry(0.6, 0.1, 0.02), 0, 0.6, 2.105),
    at(chamferBox(1.5, 0.05, 1.3, 0.01), 0, 0.24, 0.06),
    at(new BoxGeometry(1.4, 0.7, 0.04), 0, 0.6, 0.73),
    seatBase(0.36),
    seatBase(-0.36),
    seatBack(0.36),
    seatBack(-0.36),
  ];
  addMesh(shell, "trim", own(merge(trimParts)), materials.trim);

  const lampParts = [0.52, -0.52].map((x) => at(chamferBox(0.34, 0.09, 0.03, 0.008), x, 0.78, 2.105));
  addMesh(shell, "lamps", own(merge(lampParts)), materials.lamp);
  const tailParts = [0.56, -0.56].map((x) => at(chamferBox(0.36, 0.12, 0.03, 0.008), x, 0.78, -2.12));
  addMesh(shell, "tailLamps", own(merge(tailParts)), materials.tailLamp);

  // --- Hood: origin on the hinge (rear edge, near the windshield) --------------
  const hoodPivot = AE86_DEMO_HINGE_PIVOTS.Body_Hood;
  const hood = addNode("Body_Hood", hoodPivot);
  const hoodLength = 1.24;
  addMesh(hood, "panel", own(chamferBox(1.44, 0.05, hoodLength, 0.02)), materials.paint, [
    0,
    -0.025,
    0.01 + hoodLength / 2,
  ]);

  // --- Doors: origin on the front-edge hinge, panel extends rearwards (-Z) -----
  const doorGeometry = own(chamferBox(0.06, 0.66, 1.08, 0.015));
  const doorLeftPivot = AE86_DEMO_HINGE_PIVOTS.Body_Door_Left;
  const doorRightPivot = AE86_DEMO_HINGE_PIVOTS.Body_Door_Right;
  // Door panel spans y 0.29..0.95 in the scene.
  addMesh(addNode("Body_Door_Left", doorLeftPivot), "panel", doorGeometry, materials.paint, [
    -0.03,
    0.62 - doorLeftPivot[1],
    -0.54,
  ]);
  addMesh(addNode("Body_Door_Right", doorRightPivot), "panel", doorGeometry, materials.paint, [
    0.03,
    0.62 - doorRightPivot[1],
    -0.54,
  ]);

  // --- Wheels: shared tyre and rim geometries ----------------------------------
  const tyre = own(cylinderX(WHEEL_RADIUS, WHEEL_WIDTH, 18));
  const rim = own(cylinderX(0.19, WHEEL_WIDTH + 0.006, 8));
  const wheels: ReadonlyArray<[Ae86DemoNodeName, number, number]> = [
    ["Wheel_Front_Left", WHEEL_TRACK_X, WHEEL_BASE_Z],
    ["Wheel_Front_Right", -WHEEL_TRACK_X, WHEEL_BASE_Z],
    ["Wheel_Rear_Left", WHEEL_TRACK_X, -WHEEL_BASE_Z],
    ["Wheel_Rear_Right", -WHEEL_TRACK_X, -WHEEL_BASE_Z],
  ];
  for (const [name, x, z] of wheels) {
    const wheel = addNode(name, [x, WHEEL_RADIUS, z]);
    addMesh(wheel, "tyre", tyre, materials.rubber);
    addMesh(wheel, "rim", rim, materials.rim);
  }

  // --- Engine (inline-4, longitudinal, crank axis along Z) ---------------------
  const [ex, ey, ez] = ENGINE.origin;
  const r = ENGINE.crankRadius;
  const L = ENGINE.rodLength;
  /** Z offset (relative to the engine origin) of cylinder index 0..3 — cylinder 1 at the front. */
  const cylZ = (i: number) => (1.5 - i) * ENGINE.cylinderPitch;
  const blockLength = 0.44;

  const blockBottom = -0.09;
  addMesh(
    addNode("Engine_Block", [ex, ey + (blockBottom + DECK) / 2, ez]),
    "block",
    own(chamferBox(0.3, DECK - blockBottom, blockLength, 0.015)),
    materials.engineAlloy,
  );
  const headHeight = 0.1;
  addMesh(
    addNode("Engine_Head", [ex, ey + DECK + headHeight / 2, ez]),
    "head",
    own(chamferBox(0.3, headHeight, blockLength, 0.012)),
    materials.engineAlloy,
  );
  const coverHeight = 0.05;
  addMesh(
    addNode("Engine_ValveCover", [ex, ey + DECK + headHeight + coverHeight / 2, ez]),
    "cover",
    own(chamferBox(0.26, coverHeight, blockLength - 0.04, 0.015)),
    materials.engineAccent,
  );

  // Crankshaft: main journal + per-cylinder webs and crankpin at the cylinder phase.
  const crankParts: BufferGeometry[] = [cylinderZ(0.022, blockLength + 0.02, 12)];
  ENGINE.crankPhases.forEach((phase, i) => {
    const sx = Math.sin(phase);
    const cy = Math.cos(phase);
    for (const side of [-1, 1]) {
      crankParts.push(
        at(new BoxGeometry(0.045, r + 0.045, 0.012).rotateZ(-phase), (r / 2) * sx, (r / 2) * cy, cylZ(i) + side * 0.024),
      );
    }
    crankParts.push(at(cylinderZ(0.018, 0.04, 10), r * sx, r * cy, cylZ(i)));
  });
  addMesh(addNode("Engine_Crankshaft", [ex, ey, ez]), "shaft", own(merge(crankParts)), materials.engineSteel);

  // Pistons and rods share one geometry each; placed at crank angle 0.
  const pistonGeometry = own(
    at(new CylinderGeometry(ENGINE.pistonRadius, ENGINE.pistonRadius, 0.05, 16, 1), 0, ENGINE.crownHeight - 0.025, 0),
  );
  const rodGeometry = own(
    merge([
      at(new BoxGeometry(0.016, L - 0.03, 0.014), 0, L / 2, 0),
      cylinderZ(0.024, 0.02, 12),
      at(cylinderZ(0.012, 0.018, 10), 0, L, 0),
    ]),
  );
  const pistonNames = ["Engine_Piston_1", "Engine_Piston_2", "Engine_Piston_3", "Engine_Piston_4"] as const;
  const rodNames = ["Engine_Rod_1", "Engine_Rod_2", "Engine_Rod_3", "Engine_Rod_4"] as const;
  ENGINE.crankPhases.forEach((phase, i) => {
    const pose = crankSliderPose(phase, r, L);
    const z = ez + cylZ(i);
    addMesh(addNode(pistonNames[i]!, [ex, ey + pose.pinY, z]), "piston", pistonGeometry, materials.engineSteel);
    addMesh(
      addNode(rodNames[i]!, [ex + pose.crankpin[0], ey + pose.crankpin[1], z], pose.rodAngle),
      "rod",
      rodGeometry,
      materials.engineSteel,
    );
  });

  // Camshafts: shaft + two lobes per cylinder (4 valves/cylinder, 2 per camshaft).
  const camParts: BufferGeometry[] = [cylinderZ(0.011, blockLength - 0.02, 10)];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    for (const side of [-1, 1]) {
      camParts.push(
        at(cylinderZ(0.017, 0.012, 10), 0.006 * Math.sin(angle), 0.006 * Math.cos(angle), cylZ(i) + side * 0.02),
      );
    }
  }
  const camGeometry = own(merge(camParts));
  const camY = ey + ENGINE.camshaftHeight;
  addMesh(addNode("Engine_Camshaft_Intake", [ex - ENGINE.camshaftOffsetX, camY, ez]), "cam", camGeometry, materials.engineSteel);
  addMesh(addNode("Engine_Camshaft_Exhaust", [ex + ENGINE.camshaftOffsetX, camY, ez]), "cam", camGeometry, materials.engineSteel);

  // Intake manifold (right side, -X): four runners into a plenum. Origin at the head face.
  const intakeParts: BufferGeometry[] = [at(chamferBox(0.07, 0.09, 0.4, 0.015), -0.15, 0.03, 0)];
  for (let i = 0; i < 4; i++) {
    intakeParts.push(at(cylinderX(0.017, 0.13, 8), -0.065, 0, cylZ(i)));
  }
  addMesh(
    addNode("Engine_IntakeManifold", [ex - 0.15, ey + DECK + 0.045, ez]),
    "runners",
    own(merge(intakeParts)),
    materials.engineAlloy,
  );

  // Exhaust manifold (left side, +X): four primaries into a collector. Origin at the head face.
  const exhaustParts: BufferGeometry[] = [at(cylinderZ(0.028, 0.36, 10), 0.13, -0.09, 0)];
  for (let i = 0; i < 4; i++) {
    exhaustParts.push(at(cylinderX(0.016, 0.12, 8), 0.06, 0, cylZ(i)));
    exhaustParts.push(at(new CylinderGeometry(0.016, 0.016, 0.1, 8, 1), 0.12, -0.045, cylZ(i)));
  }
  addMesh(
    addNode("Exhaust_Manifold", [ex + 0.15, ey + DECK + 0.04, ez]),
    "primaries",
    own(merge(exhaustParts)),
    materials.exhaust,
  );

  let disposed = false;
  return {
    root,
    nodes,
    materials,
    geometries,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const geometry of geometries) geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
      root.removeFromParent();
    },
  };
}
