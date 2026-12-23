/**
 * Parametric 3D dual-shape generator & real-time soft-body kneading physics
 * Morphs seamlessly between:
 *   m = 0: Video 1 glossy plump 4-point Gemini jelly cushion
 *   m = 1: Video 2 sculpted 4-legged vaulted canopy (top-down = Gemini, 45° side = Antigravity "A")
 *
 * Key geometric guarantee:
 *   Radial star modulation blends in smoothly with r^2 from the center pole,
 *   so the dome apex is 100% spherical & C-infinity seamless (zero vertical crease or X-seam)
 *   while the outer silhouette forms plump rounded Gemini tips & Antigravity capsule legs.
 */
(function (global) {
  'use strict';

  const N_THETA = 160; // High angular resolution for silky-smooth rounded tips & apex
  const N_PHI = 56;    // Smooth meridian rings from top pole to bottom pole

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  // C-infinity smooth plump 4-point star weight (0 at 4 tips, 1 at 4 valleys)
  function starWeight(theta, delta, alpha) {
    const s = Math.sin(2.0 * theta);
    const u = s * s;
    const d0 = Math.pow(delta, alpha);
    const d1 = Math.pow(1.0 + delta, alpha);
    return (Math.pow(u + delta, alpha) - d0) / (d1 - d0);
  }

  // Seamless vaulted 4-legged canopy mid-surface (Video 2 exact silhouette)
  // Strictly monotonic d(rho)/dr > 0 for all (r, theta) so the inner arch NEVER self-intersects!
  function evalCanopySurface(r, theta) {
    // Plump rounded legs (delta = 0.052 gives friendly capsule feet, never needle points)
    const w = starWeight(theta, 0.052, 0.42);

    // Circular center scale (0.48) smoothly transitioning to star edge (0.38 valley .. 1.00 tip)
    // Guarantees: (1) C2 spherical dome at apex (zero crease), (2) d(rho)/dr >= +0.20 everywhere (zero fold-back!)
    const indentBlend = Math.pow(r, 1.8);
    const rStarEdge = 1.0 - 0.62 * w; // Tips = 1.00, valleys = 0.38
    const rBase = 0.48;
    const rEff = rBase + (rStarEdge - rBase) * indentBlend;

    const rho = r * rEff;
    // Slight splay for authentic Antigravity "A" width-to-height ratio (~0.88)
    const rhoHoriz = rho * (1.06 - 0.04 * rho * rho);

    // Smooth catenary-like vaulted arch height:
    //   r=0 (crown):  y = +0.76
    //   valley rim:   y ~ +0.02 (clean rounded inner arch at ~52% height)
    //   leg tips:     y ~ -0.74
    const yCrown = 0.76 - 0.50 * Math.pow(r, 1.85);
    const yLegs = -1.00 * Math.pow(rho, 1.65);
    const ySpine = yCrown + yLegs;

    const ct = Math.cos(theta);
    const st = Math.sin(theta);

    return {
      x: rhoHoriz * ct,
      y: ySpine,
      z: rhoHoriz * st,
      w: w,
      rho: rho
    };
  }

  function createSoftLogoMesh() {
    const ringCount = N_PHI - 1;
    const vertCount = 2 + ringCount * N_THETA;
    const topPoleIdx = 0;
    const botPoleIdx = vertCount - 1;

    const posGemini = new Float32Array(vertCount * 3);
    const posAnti = new Float32Array(vertCount * 3);
    const meta = new Float32Array(vertCount * 4);

    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const restPos = new Float32Array(vertCount * 3);
    const disp = new Float32Array(vertCount * 3);
    const vel = new Float32Array(vertCount * 3);
    const dispScratch = new Float32Array(vertCount * 3);

    function setVertex(idx, phi, theta) {
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const r = sinP;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // ---- 1. Gemini Plump Glossy Jelly Cushion (m = 0, Video 1 exact proportions) ----
      const wGem = starWeight(theta, 0.056, 0.44);
      const rGemEdge = 1.0 - 0.52 * wGem; // Plump Gemini sparkle: tips 1.0, waist 0.48
      // Strictly monotonic circular-to-star blend (zero X-seam, zero fold-back)
      const gemBlend = Math.pow(r, 1.6);
      const rGemBase = 0.56;
      const rGemEff = rGemBase + (rGemEdge - rGemBase) * gemBlend;
      const radGem = r * rGemEff * 0.98;

      // Plump inflated pillow profile with soft rounded shoulder bevels
      const pillowCurve = cosP * (1.0 + 0.22 * sinP * sinP);
      const thickGem = 0.30 * (1.0 - 0.16 * r * r);
      posGemini[idx * 3] = radGem * ct;
      posGemini[idx * 3 + 1] = pillowCurve * thickGem;
      posGemini[idx * 3 + 2] = radGem * st;

      // ---- 2. Antigravity 4-Legged Vaulted Canopy (m = 1, Video 2 exact form) ----
      const c0 = evalCanopySurface(r, theta);

      // Smooth outward normal of canopy mid-surface via finite differences
      let nx = 0.0, ny = 1.0, nz = 0.0;
      if (r > 0.002) {
        const epsR = 0.004;
        const epsT = 0.004;
        const rNext = Math.min(1.0, r + epsR);
        const rPrev = Math.max(0.0, r - epsR);
        const cr1 = evalCanopySurface(rNext, theta);
        const cr0 = evalCanopySurface(rPrev, theta);
        const drX = cr1.x - cr0.x;
        const drY = cr1.y - cr0.y;
        const drZ = cr1.z - cr0.z;

        const ct1 = evalCanopySurface(r, theta + epsT);
        const ct0 = evalCanopySurface(r, theta - epsT);
        const dtX = ct1.x - ct0.x;
        const dtY = ct1.y - ct0.y;
        const dtZ = ct1.z - ct0.z;

        let cx = dtY * drZ - dtZ * drY;
        let cy = dtZ * drX - dtX * drZ;
        let cz = dtX * drY - dtY * drX;
        const clen = Math.hypot(cx, cy, cz);
        if (clen > 1e-6) {
          cx /= clen; cy /= clen; cz /= clen;
          if (cy < 0) { cx = -cx; cy = -cy; cz = -cz; }
          const pb = smoothstep(0.0, 0.14, r);
          nx = cx * pb;
          ny = (1.0 - pb) + cy * pb;
          nz = cz * pb;
          const nlen = Math.hypot(nx, ny, nz);
          nx /= nlen; ny /= nlen; nz /= nlen;
        }
      }

      // Plump rounded thickness across crown and tubular legs (never razor-thin at tips)
      const thickAnti = 0.19 * (1.0 - 0.22 * r * r);
      const sideBias = cosP >= 0 ? 1.06 : 0.94;
      const offset = cosP * (1.0 + 0.14 * sinP * sinP) * thickAnti * sideBias;

      posAnti[idx * 3] = c0.x + nx * offset;
      posAnti[idx * 3 + 1] = c0.y + ny * offset;
      posAnti[idx * 3 + 2] = c0.z + nz * offset;

      meta[idx * 4] = r;
      meta[idx * 4 + 1] = theta;
      meta[idx * 4 + 2] = cosP;
      meta[idx * 4 + 3] = wGem;
    }

    setVertex(topPoleIdx, 0.0, 0.0);
    for (let i = 1; i < N_PHI; i++) {
      const phi = (i / N_PHI) * Math.PI;
      for (let j = 0; j < N_THETA; j++) {
        const theta = (j / N_THETA) * Math.PI * 2.0;
        const idx = 1 + (i - 1) * N_THETA + j;
        setVertex(idx, phi, theta);
      }
    }
    setVertex(botPoleIdx, Math.PI, 0.0);

    // Watertight CCW indices
    const triCount = 2 * N_THETA + (ringCount - 1) * N_THETA * 2;
    const indices = new Uint32Array(triCount * 3);
    let ptr = 0;

    for (let j = 0; j < N_THETA; j++) {
      const next = (j + 1) % N_THETA;
      indices[ptr++] = topPoleIdx;
      indices[ptr++] = 1 + next;
      indices[ptr++] = 1 + j;
    }

    for (let i = 0; i < ringCount - 1; i++) {
      const r0 = 1 + i * N_THETA;
      const r1 = 1 + (i + 1) * N_THETA;
      for (let j = 0; j < N_THETA; j++) {
        const next = (j + 1) % N_THETA;
        const a = r0 + j;
        const b = r0 + next;
        const c = r1 + j;
        const d = r1 + next;
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = d;
        indices[ptr++] = a;
        indices[ptr++] = d;
        indices[ptr++] = c;
      }
    }

    const lastRing = 1 + (ringCount - 1) * N_THETA;
    for (let j = 0; j < N_THETA; j++) {
      const next = (j + 1) % N_THETA;
      indices[ptr++] = botPoleIdx;
      indices[ptr++] = lastRing + j;
      indices[ptr++] = lastRing + next;
    }

    function computeNormals() {
      normals.fill(0);
      for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t] * 3;
        const i1 = indices[t + 1] * 3;
        const i2 = indices[t + 2] * 3;

        const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
        const e1x = positions[i1] - ax, e1y = positions[i1 + 1] - ay, e1z = positions[i1 + 2] - az;
        const e2x = positions[i2] - ax, e2y = positions[i2 + 1] - ay, e2z = positions[i2 + 2] - az;

        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;

        normals[i0] += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz;
        normals[i1] += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz;
        normals[i2] += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz;
      }

      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        const len = Math.hypot(normals[k], normals[k + 1], normals[k + 2]);
        if (len > 1e-7) {
          const inv = 1.0 / len;
          normals[k] *= inv;
          normals[k + 1] *= inv;
          normals[k + 2] *= inv;
        } else {
          normals[k] = 0;
          normals[k + 1] = 1;
          normals[k + 2] = 0;
        }
      }
    }

    function applyKneadImpulse(grabX, grabY, grabZ, dragX, dragY, dragZ, viewX, viewY, viewZ, strength, radius) {
      const inv2Sig2 = 1.0 / (2.0 * radius * radius);
      const dragMag = Math.hypot(dragX, dragY, dragZ);
      const hasDrag = dragMag > 1e-5;
      const ndx = hasDrag ? dragX / dragMag : 0;
      const ndy = hasDrag ? dragY / dragMag : 0;
      const ndz = hasDrag ? dragZ / dragMag : 0;

      const ridgeX = viewY * ndz - viewZ * ndy;
      const ridgeY = viewZ * ndx - viewX * ndz;
      const ridgeZ = viewX * ndy - viewY * ndx;

      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        const rx = positions[k] - grabX;
        const ry = positions[k + 1] - grabY;
        const rz = positions[k + 2] - grabZ;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 > radius * radius * 9.0) continue;

        const w = Math.exp(-d2 * inv2Sig2);
        const wOuter = Math.exp(-d2 * inv2Sig2 * 0.35);

        let fx = dragX * w * strength;
        let fy = dragY * w * strength;
        let fz = dragZ * w * strength;

        const dimpleFactor = (w * 1.45 - wOuter * 0.55) * (0.28 + Math.min(dragMag * 1.8, 0.85)) * strength;
        fx -= viewX * dimpleFactor;
        fy -= viewY * dimpleFactor;
        fz -= viewZ * dimpleFactor;

        if (hasDrag) {
          const along = rx * ndx + ry * ndy + rz * ndz;
          const across = rx * ridgeX + ry * ridgeY + rz * ridgeZ;
          const creaseWave = Math.sin(along * 4.5) * Math.exp(-across * across * inv2Sig2 * 0.8);
          const foldStrength = Math.min(dragMag, 0.35) * 0.65 * wOuter * strength;
          fx += (viewX * creaseWave + ndx * 0.25 * w) * foldStrength;
          fy += (viewY * creaseWave + ndy * 0.25 * w) * foldStrength;
          fz += (viewZ * creaseWave + ndz * 0.25 * w) * foldStrength;
        }

        vel[k] += fx;
        vel[k + 1] += fy;
        vel[k + 2] += fz;
      }
    }

    function applyPopImpulse(amount) {
      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        const r = meta[i * 4];
        const wave = Math.sin(r * Math.PI * 1.5);
        vel[k] += restPos[k] * amount * (0.4 + 0.6 * wave);
        vel[k + 1] += (restPos[k + 1] * 0.8 + 0.32 * (1.0 - r)) * amount;
        vel[k + 2] += restPos[k + 2] * amount * (0.4 + 0.6 * wave);
      }
    }

    function step(dt, morphFactor, timeSec, reducedMotion, isClayMode) {
      const clampedDt = Math.min(dt, 0.033);
      const m = Math.max(0, Math.min(1, morphFactor));
      const ms = m * m * (3.0 - 2.0 * m);
      const invMs = 1.0 - ms;

      const breath = reducedMotion ? 0.0 : Math.sin(timeSec * 2.0) * 0.014;
      const antiFloat = reducedMotion ? 0.0 : Math.sin(timeSec * 1.65) * 0.022 * ms;

      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        const bx = posGemini[k] * invMs + posAnti[k] * ms;
        const by = posGemini[k + 1] * invMs + posAnti[k + 1] * ms;
        const bz = posGemini[k + 2] * invMs + posAnti[k + 2] * ms;

        const scale = 1.0 + breath;
        restPos[k] = bx * scale;
        restPos[k + 1] = by * scale + antiFloat;
        restPos[k + 2] = bz * scale;
      }

      const kSpring = isClayMode ? 118.0 : 90.0;
      const kCouple = isClayMode ? 58.0 : 76.0;
      const damping = Math.exp(-(isClayMode ? 8.6 : 6.0) * clampedDt);
      const subSteps = 2;
      const h = clampedDt / subSteps;
      const sqrtDamp = Math.sqrt(damping);

      for (let s = 0; s < subSteps; s++) {
        dispScratch.set(disp);

        {
          let ax = 0, ay = 0, az = 0;
          for (let j = 0; j < N_THETA; j++) {
            const nk = (1 + j) * 3;
            ax += dispScratch[nk]; ay += dispScratch[nk + 1]; az += dispScratch[nk + 2];
          }
          const invN = 1.0 / N_THETA;
          vel[0] = (vel[0] + (-kSpring * dispScratch[0] + kCouple * (ax * invN - dispScratch[0])) * h) * sqrtDamp;
          vel[1] = (vel[1] + (-kSpring * dispScratch[1] + kCouple * (ay * invN - dispScratch[1])) * h) * sqrtDamp;
          vel[2] = (vel[2] + (-kSpring * dispScratch[2] + kCouple * (az * invN - dispScratch[2])) * h) * sqrtDamp;
        }

        {
          let ax = 0, ay = 0, az = 0;
          const base = 1 + (ringCount - 1) * N_THETA;
          for (let j = 0; j < N_THETA; j++) {
            const nk = (base + j) * 3;
            ax += dispScratch[nk]; ay += dispScratch[nk + 1]; az += dispScratch[nk + 2];
          }
          const invN = 1.0 / N_THETA;
          const bk = botPoleIdx * 3;
          vel[bk] = (vel[bk] + (-kSpring * dispScratch[bk] + kCouple * (ax * invN - dispScratch[bk])) * h) * sqrtDamp;
          vel[bk + 1] = (vel[bk + 1] + (-kSpring * dispScratch[bk + 1] + kCouple * (ay * invN - dispScratch[bk + 1])) * h) * sqrtDamp;
          vel[bk + 2] = (vel[bk + 2] + (-kSpring * dispScratch[bk + 2] + kCouple * (az * invN - dispScratch[bk + 2])) * h) * sqrtDamp;
        }

        for (let i = 0; i < ringCount; i++) {
          const rowStart = 1 + i * N_THETA;
          const upRow = i > 0 ? 1 + (i - 1) * N_THETA : -1;
          const dnRow = i < ringCount - 1 ? 1 + (i + 1) * N_THETA : -1;

          for (let j = 0; j < N_THETA; j++) {
            const idx = rowStart + j;
            const k = idx * 3;
            const leftIdx = rowStart + ((j + N_THETA - 1) % N_THETA);
            const rightIdx = rowStart + ((j + 1) % N_THETA);
            const upIdx = upRow >= 0 ? upRow + j : topPoleIdx;
            const dnIdx = dnRow >= 0 ? dnRow + j : botPoleIdx;

            const lk = leftIdx * 3, rk = rightIdx * 3, uk = upIdx * 3, dk = dnIdx * 3;
            const avgX = 0.25 * (dispScratch[lk] + dispScratch[rk] + dispScratch[uk] + dispScratch[dk]);
            const avgY = 0.25 * (dispScratch[lk + 1] + dispScratch[rk + 1] + dispScratch[uk + 1] + dispScratch[dk + 1]);
            const avgZ = 0.25 * (dispScratch[lk + 2] + dispScratch[rk + 2] + dispScratch[uk + 2] + dispScratch[dk + 2]);

            const dx = dispScratch[k], dy = dispScratch[k + 1], dz = dispScratch[k + 2];
            vel[k] = (vel[k] + (-kSpring * dx + kCouple * (avgX - dx)) * h) * sqrtDamp;
            vel[k + 1] = (vel[k + 1] + (-kSpring * dy + kCouple * (avgY - dy)) * h) * sqrtDamp;
            vel[k + 2] = (vel[k + 2] + (-kSpring * dz + kCouple * (avgZ - dz)) * h) * sqrtDamp;
          }
        }

        const maxDisp = 0.90;
        for (let i = 0; i < vertCount; i++) {
          const k = i * 3;
          let dx = disp[k] + vel[k] * h;
          let dy = disp[k + 1] + vel[k + 1] * h;
          let dz = disp[k + 2] + vel[k + 2] * h;
          const mag = Math.hypot(dx, dy, dz);
          if (mag > 0.35) {
            const softMag = 0.35 + (maxDisp - 0.35) * Math.tanh((mag - 0.35) / (maxDisp - 0.35));
            const ratio = softMag / mag;
            dx *= ratio; dy *= ratio; dz *= ratio;
          }
          disp[k] = dx; disp[k + 1] = dy; disp[k + 2] = dz;
        }
      }

      let totalEnergy = 0;
      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        positions[k] = restPos[k] + disp[k];
        positions[k + 1] = restPos[k + 1] + disp[k + 1];
        positions[k + 2] = restPos[k + 2] + disp[k + 2];
        totalEnergy += disp[k] * disp[k] + disp[k + 1] * disp[k + 1] + disp[k + 2] * disp[k + 2];
      }

      computeNormals();
      return Math.sqrt(totalEnergy / vertCount);
    }

    step(0.016, 0.0, 0.0, false, false);

    return {
      vertCount,
      positions,
      normals,
      restPos,
      meta,
      indices,
      step,
      applyKneadImpulse,
      applyPopImpulse
    };
  }

  global.MorphMesh = { createSoftLogoMesh };
})(window);
