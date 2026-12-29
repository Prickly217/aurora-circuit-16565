// Track coordinates are metres. The spine joins the centres of the two bends.
export const HALF = 26,
  BEND = 26,
  PERIMETER = 4 * HALF + 2 * Math.PI * BEND;
export const spineX = (x) => Math.min(HALF, Math.max(-HALF, x));
export const trackDistance = (x, z) => Math.hypot(x - spineX(x), z);
// s is clockwise arc length measured along the centreline. Lateral offsets
// share the same normal, so all four gates cover the exact width of the road.
export function course(s, r = BEND) {
  let u = (((s + HALF) % PERIMETER) + PERIMETER) % PERIMETER;
  const opposite = u >= PERIMETER / 2;
  if (opposite) u -= PERIMETER / 2;
  const bend = u > 2 * HALF,
    a = bend ? (u - 2 * HALF) / BEND - Math.PI / 2 : -Math.PI / 2;
  const dir = opposite ? -1 : 1;
  const x = dir * (bend ? HALF + r * Math.cos(a) : u - HALF),
    z = dir * (bend ? r * Math.sin(a) : -r);
  return { x, z, normal: a + (opposite ? Math.PI : 0) };
}
export const gateNormals = Object.freeze(
  [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ].map((a) => Object.freeze(a))
);
