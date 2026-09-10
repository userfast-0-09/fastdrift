// Pure camera targets: deterministic and testable without a WebGL context.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dampFactor = (rate, dt) => 1 - Math.exp(-rate * Math.max(0, dt));
export const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function chaseTarget(v, mode = 'chase', aspect = 16 / 9) {
  const speed = Math.hypot(v.vx, v.vz);
  const motion = Math.atan2(v.vx, v.vz);
  const forward = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
  const speedBlend = clamp((speed - 2) / 8, 0, 1);
  const blend = speedBlend * speedBlend * (3 - 2 * speedBlend);
  // Limit the look into a slide; reversing must not fling the camera around.
  const lead = forward > 0 ? clamp(angleDelta(v.yaw, motion), -1.15, 1.15) * blend * 0.48 : 0;
  const heading = v.yaw + lead;
  const far = mode === 'far';
  const narrow = Math.max(0, 1.25 - aspect);
  const distance = ((far ? 10.5 : 6.8) + v.spec.body.length * 0.16 + Math.min(1.6, speed * 0.025)) * (1 + narrow * 0.5);
  const height = (far ? 4.8 : 2.65) + Math.min(0.45, speed * 0.008) + narrow * 0.7;
  const ahead = far ? 2.5 : 2.1;
  const dx = Math.sin(heading), dz = Math.cos(heading);
  return {
    x: v.x - dx * distance, y: v.y + height, z: v.z - dz * distance,
    lookX: v.x + dx * ahead, lookY: v.y + 0.85, lookZ: v.z + dz * ahead,
    fov: (far ? 54 : 58) + Math.min(10, speed * 0.16)
  };
}
