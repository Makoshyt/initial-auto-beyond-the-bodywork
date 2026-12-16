import { describe, expect, it } from "vitest";
import manifest from "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  CAMERA_TRANSITION_MS,
  type CameraPose,
  createCameraRigController,
  createCameraTransition,
  DEFAULT_CAMERA_PRESET,
  DEFAULT_FOV,
  distance,
  DISTANCE_RANGE,
  easeInOutCubic,
  FOV_RANGE,
  normalizeCameraPreset,
  normalizeCameraPresets,
  orbitLimits,
  pickCameraPreset,
  POLAR_ANGLE_LIMITS,
  presetPose,
  sampleCameraTransition,
} from "./camera";

const presets = normalizeCameraPresets(manifest.cameras);

function polarAngle(pose: CameraPose): number {
  const dy = pose.position[1] - pose.target[1];
  return Math.acos(dy / distance(pose.position, pose.target));
}

describe("camera presets from the IVF example", () => {
  it("keeps every declared camera, in manifest order, with its mode and limits", () => {
    expect(presets.map((p) => p.id)).toEqual(["exterior-three-quarter", "engine-bay", "exploded-engine"]);
    expect(presets.map((p) => p.mode)).toEqual(["exterior", "engine", "exploded"]);
    const exterior = presets[0]!;
    expect(exterior.position).toEqual([4.5, 1.8, 5]);
    expect(exterior.target).toEqual([0, 0.6, 0]);
    expect(exterior.fov).toBe(40);
    expect(exterior.minDistance).toBe(3);
    expect(exterior.maxDistance).toBe(12);
    expect(exterior.label.en).toBe("Three-quarter front");
  });

  it("every preset starts inside its own zoom and polar limits", () => {
    for (const preset of presets) {
      const d = distance(preset.position, preset.target);
      const limits = orbitLimits(preset);
      expect(d).toBeGreaterThanOrEqual(limits.minDistance);
      expect(d).toBeLessThanOrEqual(limits.maxDistance);
      const polar = polarAngle(presetPose(preset));
      expect(polar).toBeGreaterThanOrEqual(limits.minPolarAngle);
      expect(polar).toBeLessThanOrEqual(limits.maxPolarAngle);
    }
  });
});

describe("normalizeCameraPreset", () => {
  const base = { id: "cam", position: [3, 2, 3], target: [0, 0.5, 0] };

  it.each([
    ["missing id", { ...base, id: "" }],
    ["non-finite position", { ...base, position: [Number.NaN, 1, 1] }],
    ["short vector", { ...base, target: [0, 1] }],
    ["camera on the target", { ...base, position: [0, 0.5, 0] }],
    ["camera too far", { ...base, position: [0, 0, DISTANCE_RANGE[1] + 10] }],
  ])("drops a preset with %s", (_label, source) => {
    expect(normalizeCameraPreset(source as never)).toBeNull();
  });

  it("clamps the FOV and falls back to the default", () => {
    expect(normalizeCameraPreset({ ...base, fov: 170 })!.fov).toBe(FOV_RANGE[1]);
    expect(normalizeCameraPreset({ ...base, fov: 1 })!.fov).toBe(FOV_RANGE[0]);
    expect(normalizeCameraPreset(base)!.fov).toBe(DEFAULT_FOV);
  });

  it("derives zoom limits when missing or inconsistent and always includes the preset distance", () => {
    const d = distance(base.position, base.target);
    const derived = normalizeCameraPreset(base)!;
    expect(derived.minDistance).toBeCloseTo(d * 0.4);
    expect(derived.maxDistance).toBeCloseTo(d * 2.5);

    const inverted = normalizeCameraPreset({ ...base, minDistance: 9, maxDistance: 2 })!;
    expect(inverted.minDistance).toBeLessThan(inverted.maxDistance);

    const tooTight = normalizeCameraPreset({ ...base, minDistance: 10, maxDistance: 20 })!;
    expect(tooTight.minDistance).toBeLessThanOrEqual(d);

    const absurd = normalizeCameraPreset({ ...base, minDistance: 0.0001, maxDistance: 1e9 })!;
    expect(absurd.minDistance).toBeGreaterThanOrEqual(DISTANCE_RANGE[0]);
    expect(absurd.maxDistance).toBeLessThanOrEqual(DISTANCE_RANGE[1]);
  });

  it("ignores unknown modes and keeps only non-empty label strings", () => {
    const preset = normalizeCameraPreset({ ...base, mode: "cockpit", label: { en: "A", "pt-BR": "" } })!;
    expect(preset.mode).toBeNull();
    expect(preset.label).toEqual({ en: "A" });
  });

  it("normalizeCameraPresets tolerates garbage and duplicate ids", () => {
    expect(normalizeCameraPresets(undefined)).toEqual([]);
    expect(normalizeCameraPresets("x" as never)).toEqual([]);
    const list = normalizeCameraPresets([base, { ...base, fov: 20 }, null as never, { ...base, id: "b" }]);
    expect(list.map((p) => [p.id, p.fov])).toEqual([
      ["cam", DEFAULT_FOV],
      ["b", DEFAULT_FOV],
    ]);
  });
});

describe("pickCameraPreset", () => {
  it("prefers the explicit camera id, then the mode, then the first preset", () => {
    expect(pickCameraPreset(presets, { cameraId: "engine-bay", mode: "exterior" }).id).toBe("engine-bay");
    expect(pickCameraPreset(presets, { cameraId: null, mode: "exploded" }).id).toBe("exploded-engine");
    expect(pickCameraPreset(presets, { cameraId: "unknown", mode: "brakes" }).id).toBe("exterior-three-quarter");
    expect(pickCameraPreset(presets).id).toBe("exterior-three-quarter");
  });

  it("falls back to the built-in default when the package declares no camera", () => {
    const preset = pickCameraPreset([], { mode: "engine" });
    expect(preset.id).toBe(DEFAULT_CAMERA_PRESET.id);
    expect(distance(preset.position, preset.target)).toBeLessThanOrEqual(preset.maxDistance);
  });
});

describe("orbitLimits", () => {
  it("keeps the camera above the floor and away from the zenith", () => {
    const limits = orbitLimits(presets[1]!);
    expect(limits.minDistance).toBe(1);
    expect(limits.maxDistance).toBe(6);
    expect(limits.minPolarAngle).toBe(POLAR_ANGLE_LIMITS.min);
    expect(limits.maxPolarAngle).toBeLessThan(Math.PI / 2);
    expect(limits.minPolarAngle).toBeGreaterThan(0);
  });
});

describe("camera transitions", () => {
  const from = presetPose(presets[0]!);
  const to = presetPose(presets[1]!);

  it("easing goes from 0 to 1 smoothly and clamps its input", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    let previous = 0;
    for (let i = 1; i <= 20; i++) {
      const value = easeInOutCubic(i / 20);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("starts at the current pose and ends exactly at the preset", () => {
    const transition = createCameraTransition(from, to);
    expect(transition.durationMs).toBe(CAMERA_TRANSITION_MS);
    const start = sampleCameraTransition(transition, 0);
    expect(start.done).toBe(false);
    start.pose.position.forEach((v, i) => expect(v).toBeCloseTo(from.position[i]!));
    expect(start.pose.fov).toBeCloseTo(from.fov);

    const end = sampleCameraTransition(transition, CAMERA_TRANSITION_MS);
    expect(end.done).toBe(true);
    expect(end.pose).toEqual(to);
  });

  it("orbits around the target instead of cutting through the vehicle", () => {
    const transition = createCameraTransition(from, to);
    for (let ms = 0; ms < CAMERA_TRANSITION_MS; ms += 50) {
      const { pose } = sampleCameraTransition(transition, ms);
      const d = distance(pose.position, pose.target);
      const dFrom = distance(from.position, from.target);
      const dTo = distance(to.position, to.target);
      expect(d).toBeGreaterThanOrEqual(Math.min(dFrom, dTo) - 1e-9);
      expect(d).toBeLessThanOrEqual(Math.max(dFrom, dTo) + 1e-9);
      expect(pose.position[1]).toBeGreaterThan(0);
    }
  });

  it("takes the shortest azimuth arc", () => {
    const a: CameraPose = { position: [-0.1, 1, -5], target: [0, 0, 0], fov: 40 };
    const b: CameraPose = { position: [0.1, 1, -5], target: [0, 0, 0], fov: 40 };
    const mid = sampleCameraTransition(createCameraTransition(a, b), CAMERA_TRANSITION_MS / 2).pose;
    // Shortest arc passes behind (-Z), not through the front (+Z).
    expect(mid.position[2]).toBeLessThan(-4);
  });

  it("is instant under reduced motion or with a non-positive duration", () => {
    for (const transition of [
      createCameraTransition(from, to, { reducedMotion: true }),
      createCameraTransition(from, to, { durationMs: 0 }),
      createCameraTransition(from, to, { durationMs: Number.NaN }),
    ]) {
      expect(transition.durationMs).toBe(0);
      const sample = sampleCameraTransition(transition, 0);
      expect(sample.done).toBe(true);
      expect(sample.pose).toEqual(to);
    }
  });

  it("does not share arrays with its inputs", () => {
    const transition = createCameraTransition(from, to);
    to.position[0] = 999;
    expect(transition.to.position[0]).not.toBe(999);
    to.position[0] = presets[1]!.position[0];
  });
});

describe("camera rig controller", () => {
  const from = presetPose(presets[0]!);
  const to = presetPose(presets[2]!);

  it("is idle until started and stops after the transition", () => {
    const rig = createCameraRigController(400);
    expect(rig.active).toBe(false);
    expect(rig.step(0)).toBeNull();

    rig.start(from, to, 1000);
    expect(rig.active).toBe(true);
    const mid = rig.step(1200)!;
    expect(mid.done).toBe(false);
    const end = rig.step(1400)!;
    expect(end.done).toBe(true);
    expect(end.pose).toEqual(to);
    expect(rig.active).toBe(false);
    expect(rig.step(1500)).toBeNull();
  });

  it("applies the preset on the first step under reduced motion", () => {
    const rig = createCameraRigController();
    rig.start(from, to, 0, { reducedMotion: true });
    const result = rig.step(0)!;
    expect(result.done).toBe(true);
    expect(result.pose).toEqual(to);
  });

  it("can be cancelled", () => {
    const rig = createCameraRigController();
    rig.start(from, to, 0);
    rig.cancel();
    expect(rig.active).toBe(false);
    expect(rig.step(10)).toBeNull();
  });
});
