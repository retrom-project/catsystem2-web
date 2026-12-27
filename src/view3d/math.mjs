// SPDX-License-Identifier: MPL-2.0
// Right-handed 3D linear algebra, billboard transforms, and COLLADA animation curves.

const DEG_TO_RAD = Math.PI / 180;

export function degToRad(deg) {
  return deg * DEG_TO_RAD;
}

export function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function mat4Copy(out, src) {
  out.set(src);
  return out;
}

// Column-major matrix multiplication: out = a * b (applies b first, then a).
export function mat4Mul(out, a, b) {
  const a00 = a[0],
    a01 = a[1],
    a02 = a[2],
    a03 = a[3],
    a10 = a[4],
    a11 = a[5],
    a12 = a[6],
    a13 = a[7],
    a20 = a[8],
    a21 = a[9],
    a22 = a[10],
    a23 = a[11],
    a30 = a[12],
    a31 = a[13],
    a32 = a[14],
    a33 = a[15];

  for (let col = 0; col < 4; col++) {
    const i = col * 4;
    const b0 = b[i],
      b1 = b[i + 1],
      b2 = b[i + 2],
      b3 = b[i + 3];
    out[i] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[i + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[i + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[i + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

export function mat4Translation(out, x, y, z) {
  mat4Identity(out);
  out[12] = x;
  out[13] = y;
  out[14] = z;
  return out;
}

export function mat4Scaling(out, x, y, z) {
  out.fill(0);
  out[0] = x;
  out[5] = y;
  out[10] = z;
  out[15] = 1;
  return out;
}

export function mat4RotationY(out, angleRad) {
  const c = Math.cos(angleRad),
    s = Math.sin(angleRad);
  mat4Identity(out);
  out[0] = c;
  out[2] = -s;
  out[8] = s;
  out[10] = c;
  return out;
}

export function mat4RotationAxisAngle(out, ax, ay, az, angleRad) {
  const len = Math.hypot(ax, ay, az);
  if (len < 1e-8) return mat4Identity(out);
  const x = ax / len,
    y = ay / len,
    z = az / len,
    s = Math.sin(angleRad),
    c = Math.cos(angleRad),
    t = 1 - c;
  out[0] = x * x * t + c;
  out[1] = y * x * t + z * s;
  out[2] = z * x * t - y * s;
  out[3] = 0;
  out[4] = x * y * t - z * s;
  out[5] = y * y * t + c;
  out[6] = z * y * t + x * s;
  out[7] = 0;
  out[8] = x * z * t + y * s;
  out[9] = y * z * t - x * s;
  out[10] = z * z * t + c;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
  return out;
}

// Convert a row-major COLLADA <matrix> (translation in indices 3, 7, 11) to column-major.
export function mat4FromRowMajor(out, values) {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[c * 4 + r] = values[r * 4 + c];
    }
  }
  return out;
}

export function quatIdentity(out = new Float32Array([0, 0, 0, 1])) {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  out[3] = 1;
  return out;
}

export function quatNormalize(out, q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len < 1e-8) return quatIdentity(out);
  const inv = 1 / len;
  out[0] = q[0] * inv;
  out[1] = q[1] * inv;
  out[2] = q[2] * inv;
  out[3] = q[3] * inv;
  return out;
}

export function quatMul(out, a, b) {
  const ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3],
    bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

export function quatFromAxisAngle(out, ax, ay, az, angleRad) {
  const len = Math.hypot(ax, ay, az);
  if (len < 1e-8) return quatIdentity(out);
  const half = angleRad * 0.5,
    s = Math.sin(half) / len;
  out[0] = ax * s;
  out[1] = ay * s;
  out[2] = az * s;
  out[3] = Math.cos(half);
  return out;
}

export function quatFromYawPitchRoll(out, yaw, pitch, roll) {
  const cy = Math.cos(yaw * 0.5),
    sy = Math.sin(yaw * 0.5),
    cp = Math.cos(pitch * 0.5),
    sp = Math.sin(pitch * 0.5),
    cr = Math.cos(roll * 0.5),
    sr = Math.sin(roll * 0.5);
  out[0] = cy * sp * cr + sy * cp * sr;
  out[1] = sy * cp * cr - cy * sp * sr;
  out[2] = cy * cp * sr - sy * sp * cr;
  out[3] = cy * cp * cr + sy * sp * sr;
  return out;
}

// Convert a 4x4 row-major D3D rotation matrix (m[r*4 + c]) into a unit quaternion.
// Matches D3DXQuaternionRotationMatrix semantics.
export function quatFromD3DRotationMatrix(out, m) {
  const m00 = m[0],
    m01 = m[1],
    m02 = m[2],
    m10 = m[4],
    m11 = m[5],
    m12 = m[6],
    m20 = m[8],
    m21 = m[9],
    m22 = m[10];
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 0.5;
    const inv = 0.25 / s;
    out[0] = (m12 - m21) * inv;
    out[1] = (m20 - m02) * inv;
    out[2] = (m01 - m10) * inv;
    out[3] = s;
  } else if (m00 >= m11 && m00 >= m22) {
    const s = Math.sqrt(Math.max(0, 1 + m00 - m11 - m22)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = 0.25 * s;
    out[1] = (m01 + m10) * inv;
    out[2] = (m02 + m20) * inv;
    out[3] = (m12 - m21) * inv;
  } else if (m11 >= m22) {
    const s = Math.sqrt(Math.max(0, 1 + m11 - m00 - m22)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = (m01 + m10) * inv;
    out[1] = 0.25 * s;
    out[2] = (m12 + m21) * inv;
    out[3] = (m20 - m02) * inv;
  } else {
    const s = Math.sqrt(Math.max(0, 1 + m22 - m00 - m11)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = (m02 + m20) * inv;
    out[1] = (m12 + m21) * inv;
    out[2] = 0.25 * s;
    out[3] = (m01 - m10) * inv;
  }
  return quatNormalize(out, out);
}

// Convert upper-left 3x3 rotation of a column-major matrix to a unit quaternion.
export function quatFromColumnMajorMat4(out, m) {
  const m00 = m[0],
    m10 = m[1],
    m20 = m[2],
    m01 = m[4],
    m11 = m[5],
    m21 = m[6],
    m02 = m[8],
    m12 = m[9],
    m22 = m[10];
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    const inv = 1 / s;
    out[0] = (m21 - m12) * inv;
    out[1] = (m02 - m20) * inv;
    out[2] = (m10 - m01) * inv;
    out[3] = 0.25 * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(Math.max(0, 1 + m00 - m11 - m22)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = 0.25 * s;
    out[1] = (m01 + m10) * inv;
    out[2] = (m02 + m20) * inv;
    out[3] = (m21 - m12) * inv;
  } else if (m11 > m22) {
    const s = Math.sqrt(Math.max(0, 1 + m11 - m00 - m22)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = (m01 + m10) * inv;
    out[1] = 0.25 * s;
    out[2] = (m12 + m21) * inv;
    out[3] = (m02 - m20) * inv;
  } else {
    const s = Math.sqrt(Math.max(0, 1 + m22 - m00 - m11)) * 2;
    const inv = s > 1e-8 ? 1 / s : 0;
    out[0] = (m02 + m20) * inv;
    out[1] = (m12 + m21) * inv;
    out[2] = 0.25 * s;
    out[3] = (m10 - m01) * inv;
  }
  return quatNormalize(out, out);
}

export function mat4FromQuat(out, q) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3],
    x2 = x + x,
    y2 = y + y,
    z2 = z + z,
    xx = x * x2,
    xy = x * y2,
    xz = x * z2,
    yy = y * y2,
    yz = y * z2,
    zz = z * z2,
    wx = w * x2,
    wy = w * y2,
    wz = w * z2;

  out[0] = 1 - (yy + zz);
  out[1] = xy + wz;
  out[2] = xz - wy;
  out[3] = 0;
  out[4] = xy - wz;
  out[5] = 1 - (xx + zz);
  out[6] = yz + wx;
  out[7] = 0;
  out[8] = xz + wy;
  out[9] = yz - wx;
  out[10] = 1 - (xx + yy);
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
  return out;
}

// Column-major TRS: T * R * S.
export function mat4FromTRS(out, pos, quat, scale) {
  mat4FromQuat(out, quat);
  const sx = scale[0],
    sy = scale[1],
    sz = scale[2];
  out[0] *= sx;
  out[1] *= sx;
  out[2] *= sx;
  out[4] *= sy;
  out[5] *= sy;
  out[6] *= sy;
  out[8] *= sz;
  out[9] *= sz;
  out[10] *= sz;
  out[12] = pos[0];
  out[13] = pos[1];
  out[14] = pos[2];
  return out;
}

export function rotateVec3ByQuat(out, v, q) {
  const vx = v[0],
    vy = v[1],
    vz = v[2],
    qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out[0] = vx + qw * tx + (qy * tz - qz * ty);
  out[1] = vy + qw * ty + (qz * tx - qx * tz);
  out[2] = vz + qw * tz + (qx * ty - qy * tx);
  return out;
}

export function normalizeVec3(out, v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) {
    out[0] = 0;
    out[1] = 0;
    out[2] = -1;
    return out;
  }
  const inv = 1 / len;
  out[0] = v[0] * inv;
  out[1] = v[1] * inv;
  out[2] = v[2] * inv;
  return out;
}

// Decompose a column-major affine matrix into translation, scale, and rotation quaternion.
export function decomposeMat4(m, outPos, outScale, outQuat) {
  outPos[0] = m[12];
  outPos[1] = m[13];
  outPos[2] = m[14];

  let sx = Math.hypot(m[0], m[1], m[2]);
  let sy = Math.hypot(m[4], m[5], m[6]);
  let sz = Math.hypot(m[8], m[9], m[10]);

  const det3 =
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[4] * (m[1] * m[10] - m[2] * m[9]) +
    m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (det3 < 0) sx = -sx;

  outScale[0] = sx;
  outScale[1] = sy;
  outScale[2] = sz;

  const rot = new Float32Array(16);
  mat4Identity(rot);
  if (Math.abs(sx) > 1e-8) {
    rot[0] = m[0] / sx;
    rot[1] = m[1] / sx;
    rot[2] = m[2] / sx;
  }
  if (Math.abs(sy) > 1e-8) {
    rot[4] = m[4] / sy;
    rot[5] = m[5] / sy;
    rot[6] = m[6] / sy;
  }
  if (Math.abs(sz) > 1e-8) {
    rot[8] = m[8] / sz;
    rot[9] = m[9] / sz;
    rot[10] = m[10] / sz;
  }
  quatFromColumnMajorMat4(outQuat, rot);
}

// Right-handed LookAt matrix (column-major). Objects in front have view.z < 0.
export function lookAtRH(out, eye, at, up) {
  let zx = eye[0] - at[0],
    zy = eye[1] - at[1],
    zz = eye[2] - at[2];
  let zlen = Math.hypot(zx, zy, zz);
  if (zlen < 1e-8) {
    zx = 0;
    zy = 0;
    zz = 1;
  } else {
    zx /= zlen;
    zy /= zlen;
    zz /= zlen;
  }

  let xx = up[1] * zz - up[2] * zy,
    xy = up[2] * zx - up[0] * zz,
    xz = up[0] * zy - up[1] * zx;
  let xlen = Math.hypot(xx, xy, xz);
  if (xlen < 1e-8) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= xlen;
    xy /= xlen;
    xz /= xlen;
  }

  const yx = zy * xz - zz * xy,
    yy = zz * xx - zx * xz,
    yz = zx * xy - zy * xx;

  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

// Right-handed D3D9 perspective matrix mapping view.z in [-zfar, -znear] to z_ndc in [0, 1].
export function perspectiveFovRH(out, fovyRad, aspect, znear, zfar) {
  const half = Math.max(1e-4, Math.min(Math.PI - 1e-4, fovyRad)) * 0.5;
  const yScale = 1 / Math.tan(half);
  const xScale = yScale / (aspect > 0 ? aspect : 1);
  const denom = znear - zfar;
  out.fill(0);
  out[0] = xScale;
  out[5] = yScale;
  out[10] = denom !== 0 ? zfar / denom : -1;
  out[11] = -1;
  out[14] = denom !== 0 ? (znear * zfar) / denom : -znear;
  return out;
}

// Right-handed D3D9 perspective matrix with independent horizontal & vertical FOVs (for spotlight).
export function perspectiveFovXYRH(out, fovxRad, fovyRad, znear, zfar) {
  const hx = Math.max(1e-4, Math.min(Math.PI - 1e-4, fovxRad)) * 0.5;
  const hy = Math.max(1e-4, Math.min(Math.PI - 1e-4, fovyRad)) * 0.5;
  const xScale = 1 / Math.tan(hx);
  const yScale = 1 / Math.tan(hy);
  const denom = znear - zfar;
  out.fill(0);
  out[0] = xScale;
  out[5] = yScale;
  out[10] = denom !== 0 ? zfar / denom : -1;
  out[11] = -1;
  out[14] = denom !== 0 ? (znear * zfar) / denom : -znear;
  return out;
}

// Right-handed D3D9 orthographic projection mapping z_ndc to [0, 1].
export function orthoRH(out, width, height, znear, zfar) {
  const denom = znear - zfar;
  out.fill(0);
  out[0] = width > 0 ? 2 / width : 1;
  out[5] = height > 0 ? 2 / height : 1;
  out[10] = denom !== 0 ? 1 / denom : -1;
  out[14] = denom !== 0 ? znear / denom : 0;
  out[15] = 1;
  return out;
}

// Y-axis cylindrical billboard WVP (M_WVP_BILL_Y): rotates around Y to match camera horizontal aim,
// preserves worldScale and worldPos, then applies view and projection.
export function buildBillboardY(out, worldPos, worldScale, camEye, camAt, view, proj) {
  const dx = camEye[0] - camAt[0];
  const dz = camEye[2] - camAt[2];
  const rot = new Float32Array(16);
  if (dx > 0) mat4RotationY(rot, Math.PI * 0.5 - Math.atan(dz / dx));
  else if (dx < 0) mat4RotationY(rot, -Math.atan(dz / dx) - Math.PI * 0.5);
  else mat4Identity(rot);

  const scale = new Float32Array(16);
  mat4Scaling(scale, worldScale[0], worldScale[1], worldScale[2]);

  // Column-major equivalent of D3D row-vector (R_d3d * S_d3d) with translation worldPos.
  const world = new Float32Array(16);
  mat4Mul(world, scale, rot);
  world[12] = worldPos[0];
  world[13] = worldPos[1];
  world[14] = worldPos[2];

  const vp = new Float32Array(16);
  mat4Mul(vp, proj, view);
  return mat4Mul(out, vp, world);
}

// Spherical billboard WVP (M_WVP_BILL_XYZ): replaces upper-left 3x3 with transpose(mat3(view)),
// preserves worldPos, discards node scale, then applies view and projection.
export function buildBillboardXYZ(out, worldPos, view, proj) {
  const world = mat4Identity(new Float32Array(16));
  // Transpose of upper-left 3x3 of column-major view matrix:
  world[0] = view[0];
  world[1] = view[4];
  world[2] = view[8];
  world[4] = view[1];
  world[5] = view[5];
  world[6] = view[9];
  world[8] = view[2];
  world[9] = view[6];
  world[10] = view[10];
  world[12] = worldPos[0];
  world[13] = worldPos[1];
  world[14] = worldPos[2];

  const vp = new Float32Array(16);
  mat4Mul(vp, proj, view);
  return mat4Mul(out, vp, world);
}

// Evaluate a COLLADA animation curve at normalized time tNorm in [0, +inf).
// Multiplies tNorm by maxKeyTime = input[count - 1] to match the native sampler.
// Supports STEP, LINEAR, 1D Y-only cubic BEZIER, and HERMITE.
export function evalAnimCurve(sampler, tNorm, out) {
  const input = sampler.input;
  const output = sampler.output;
  const stride = sampler.stride || 1;
  const count = input.length;
  if (!count) {
    for (let c = 0; c < stride; c++) out[c] = 0;
    return { finished: true };
  }

  const minT = input[0];
  const maxT = input[count - 1];
  const t = maxT * tNorm;

  if (t <= minT || count === 1) {
    for (let c = 0; c < stride; c++) out[c] = output[c] ?? 0;
    return { finished: count === 1 || t >= maxT };
  }
  if (t >= maxT) {
    const base = (count - 1) * stride;
    for (let c = 0; c < stride; c++) out[c] = output[base + c] ?? 0;
    return { finished: true };
  }

  // Locate segment [k, k + 1] where input[k] <= t < input[k + 1].
  let lo = 0,
    hi = count - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (input[mid] <= t) lo = mid;
    else hi = mid;
  }
  const k = lo;
  const t0 = input[k];
  const t1 = input[k + 1];
  const dt = t1 - t0;
  const u = dt > 0 ? Math.max(0, Math.min(1, (t - t0) / dt)) : 0;
  const interp = sampler.interpolation?.[k] ?? 'LINEAR';

  const base0 = k * stride;
  const base1 = (k + 1) * stride;
  const outTan = sampler.outTangent;
  const inTan = sampler.inTangent;

  for (let c = 0; c < stride; c++) {
    const p0 = output[base0 + c] ?? 0;
    const p1 = output[base1 + c] ?? 0;
    if (interp === 'STEP') {
      out[c] = p0;
    } else if (interp === 'BEZIER' && outTan && inTan) {
      // 1D Y-only cubic Bezier using normalized segment parameter u directly.
      const c0 = outTan[(base0 + c) * 2 + 1] ?? p0;
      const c1 = inTan[(base1 + c) * 2 + 1] ?? p1;
      const inv = 1 - u;
      out[c] =
        inv * inv * inv * p0 + 3 * inv * inv * u * c0 + 3 * inv * u * u * c1 + u * u * u * p1;
    } else if (interp === 'HERMITE' && outTan && inTan) {
      const m0 = outTan[(base0 + c) * 2 + 1] ?? 0;
      const m1 = inTan[(base1 + c) * 2 + 1] ?? 0;
      const u2 = u * u;
      const u3 = u2 * u;
      out[c] =
        (2 * u3 - 3 * u2 + 1) * p0 +
        (u3 - 2 * u2 + u) * m0 +
        (-2 * u3 + 3 * u2) * p1 +
        (u3 - u2) * m1;
    } else {
      out[c] = p0 + (p1 - p0) * u;
    }
  }
  return { finished: false };
}
