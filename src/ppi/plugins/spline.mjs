// SPDX-License-Identifier: MPL-2.0
import { f, integer } from './common.mjs';
export function normalize(out, x, y, z, guard = false) {
  const length = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
  for (let k = 0; k < 3; k++) out[k] = guard && !length ? 0 : f([x, y, z][k] / length);
  return out;
}
export function spline(capacity = 20) {
  return {
    count: 0,
    total: 0,
    duration: 0,
    positions: new Float32Array(capacity * 3),
    tangents: new Float32Array(capacity * 3),
    lengths: new Float32Array(capacity),
    output: new Float32Array(3),
  };
}
export function clearSpline(s) {
  s.count = 0;
  s.total = 0;
  s.duration = 0;
  s.positions.fill(0);
  s.tangents.fill(0);
  s.lengths.fill(0);
}
export function addPoint(s, point) {
  const n = s.count++,
    at = n * 3;
  s.positions.set(point, at);
  if (n) {
    const x = f(point[0] - s.positions[at - 3]),
      y = f(point[1] - s.positions[at - 2]),
      z = f(point[2] - s.positions[at - 1]);
    s.lengths[n] = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
    s.total = f(s.total + s.lengths[n]);
  }
}
export function prepareSpline(s, duration, magnitude) {
  if (!duration || s.count < 2) return;
  s.duration = f(duration);
  const p = s.positions,
    t = s.tangents,
    out = s.output;
  for (let n = 0; n < s.count; n++) {
    let x, y, z;
    const a = n === 0 ? 0 : n - 1,
      b = n === s.count - 1 ? n : n + 1;
    if (n > 0 && n < s.count - 1) {
      x = f(f(p[b * 3] - p[n * 3]) - f(p[a * 3] - p[n * 3]));
      y = f(f(p[b * 3 + 1] - p[n * 3 + 1]) - f(p[a * 3 + 1] - p[n * 3 + 1]));
      z = f(f(p[b * 3 + 2] - p[n * 3 + 2]) - f(p[a * 3 + 2] - p[n * 3 + 2]));
    } else {
      x = f(p[b * 3] - p[a * 3]);
      y = f(p[b * 3 + 1] - p[a * 3 + 1]);
      z = f(p[b * 3 + 2] - p[a * 3 + 2]);
    }
    normalize(out, x, y, z);
    for (let k = 0; k < 3; k++) t[n * 3 + k] = f(out[k] * magnitude);
  }
}
export function prepareSplineAuto(s, duration) {
  if (!duration || s.count < 2) return;
  let sum = 0;
  for (let n = 1; n < s.count; n++) {
    const dx = f(s.positions[n * 3] - s.positions[(n - 1) * 3]),
      dy = f(s.positions[n * 3 + 1] - s.positions[(n - 1) * 3 + 1]),
      dz = f(s.positions[n * 3 + 2] - s.positions[(n - 1) * 3 + 2]);
    sum = f(f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(dz * dz)))) + sum);
  }
  prepareSpline(s, duration, f(sum / f(s.count - 1)));
}
export function makeArcSpline(host, start, end, angleDeg, radius, duration) {
  const s = spline();
  addPoint(s, start);
  const mid = [
      f(f(start[0] + end[0]) * 0.5),
      f(f(end[1] + start[1]) * 0.5),
      f(f(start[2] + end[2]) * 0.5),
    ],
    dx = f(start[0] - end[0]),
    dy = f(start[1] - end[1]),
    dz = f(start[2] - end[2]),
    dx2 = f(dx * dx),
    dy2 = f(dy * dy),
    dz2 = f(dz * dz),
    len1 = f(Math.sqrt(f(f(dy2 + dx2) + dz2))),
    nx = len1 > 0 ? f(dx / len1) : dx,
    ny = len1 > 0 ? f(dy / len1) : dy,
    nz = len1 > 0 ? f(dz / len1) : dz,
    len2 = f(Math.sqrt(f(f(dz2 + dy2) + dx2))),
    sx = len2 > 0 ? f(dz / len2) : dz,
    sy = len2 > 0 ? f(dy / len2) : dy,
    sz = len2 > 0 ? f(dx / len2) : dx;
  let cx = f(f(sy * nz) - f(sz * ny)),
    cy = f(f(sz * nx) - f(nz * sx)),
    cz = f(f(sx * ny) - f(sy * nx));
  const clen = f(Math.sqrt(f(f(f(cy * cy) + f(cx * cx)) + f(cz * cz))));
  if (clen > 0) {
    cx = f(cx / clen);
    cy = f(cy / clen);
    cz = f(cz / clen);
  }
  const rad = f(integer(f(host.Deg2Rad(angleDeg) * 1000)) / 1000),
    c = f(Math.cos(rad)),
    sn = f(Math.sin(rad)),
    rx = f(f(f(f(-sn * cy) + f(c * cx)) + f(0 * cz)) + 0),
    ry = f(f(f(f(c * cy) + f(sn * cx)) + f(0 * cz)) + 0),
    rz = f(f(f(f(0 * cy) + f(0 * cx)) + f(1 * cz)) + 0);
  addPoint(s, [f(mid[0] + f(rx * radius)), f(mid[1] + f(ry * radius)), f(mid[2] + f(rz * radius))]);
  addPoint(s, end);
  prepareSplineAuto(s, duration);
  return s;
}
export function sampleSpline(s, time, out = s.output) {
  const p = s.positions,
    t = s.tangents;
  if (s.count < 2 || time <= 0) {
    for (let k = 0; k < 3; k++) out[k] = p[k];
    return out;
  }
  time = Math.min(time, s.duration);
  const target = f(f(time / s.duration) * s.total);
  let before = 0,
    n = 1;
  for (; n < s.count; n++) {
    const end = f(before + s.lengths[n]);
    if (end > target) break;
    before = end;
  }
  if (n === s.count) {
    for (let k = 0; k < 3; k++) out[k] = p[(n - 1) * 3 + k];
    return out;
  }
  const u = f(f(target - before) / s.lengths[n]),
    u2 = f(u * u),
    u3 = f(u2 * u);
  for (let k = 0; k < 3; k++) {
    const a = p[(n - 1) * 3 + k],
      b = p[n * 3 + k],
      m = t[(n - 1) * 3 + k],
      v = t[n * 3 + k];
    const c0 = f(f(f(f(a * 2) + f(b * -2)) + m) + v);
    const c1 = f(f(f(f(a * -3) + f(b * 3)) + f(m * -2)) - v);
    const c2 = f(f(f(f(a * 0) + f(b * 0)) + m) + f(v * 0));
    const c3 = f(f(f(a + f(b * 0)) + f(m * 0)) + f(v * 0));
    out[k] = f(f(f(f(u3 * c0) + f(u2 * c1)) + f(u * c2)) + c3);
  }
  return out;
}
