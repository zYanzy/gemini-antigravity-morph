/**
 * Parametric 3D dual-shape generator & dual-regime soft-body physics
 * Morphs seamlessly between:
 *   m = 0: Video 1 plump 4-point Gemini cushion
 *   m = 1: Video 2 sculpted 4-legged vaulted canopy (top-down = Gemini, 45° side = Antigravity "A")
 *
 * Supports 3 switchable tactile physics regimes:
 *   - 'silicone' (V2): Cohesive high-density Q-bounce silicone (direct finger-coupled, 1-2 crisp bounces)
 *   - 'jelly'    (V1): Fluid bouncy translucent jelly (velocity-coupled ripples, fold waves, lively wobble)
 *   - 'clay'         : Dense sculpted satin clay (firm cohesive molding, fast settle)
 */
(function (global) {
  'use strict';

  const N_THETA = 160;
  const N_PHI = 56;

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function starWeight(theta, delta, alpha) {
    const s = Math.sin(2.0 * theta);
    const u = s * s;
    const d0 = Math.pow(delta, alpha);
    const d1 = Math.pow(1.0 + delta, alpha);
    return (Math.pow(u + delta, alpha) - d0) / (d1 - d0);
  }

  // Strictly monotonic vaulted 4-legged canopy mid-surface (zero center crease, zero inner-arch fold-back)
  function evalCanopySurface(r, theta) {
    const w = starWeight(theta, 0.052, 0.42);
    const indentBlend = Math.pow(r, 1.8);
    const rStarEdge = 1.0 - 0.62 * w;
    const rBase = 0.48;
    const rEff = rBase + (rStarEdge - rBase) * indentBlend;

    const rho = r * rEff;
    const rhoHoriz = rho * (1.06 - 0.04 * rho * rho);

    const yCrown = 0.76 - 0.50 * Math.pow(r, 1.85);
    const yLegs = -1.00 * Math.pow(rho, 1.65);
    const ySpine = yCrown + yLegs;

    return {
      x: rhoHoriz * Math.cos(theta),
      y: ySpine,
      z: rhoHoriz * Math.sin(theta),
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
    const targetDisp = new Float32Array(vertCount * 3);
    const vel = new Float32Array(vertCount * 3);
    const dispScratch = new Float32Array(vertCount * 3);

    // V2 cohesive silicone/clay grab state
    const grab = {
      active: false,
      gx: 0, gy: 0, gz: 0,
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 1, vz: 0,
      press: 0.0
    };

    function setVertex(idx, phi, theta) {
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const r = sinP;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // ---- 1. Gemini Plump Cushion (m = 0) ----
      const wGem = starWeight(theta, 0.056, 0.44);
      const rGemEdge = 1.0 - 0.52 * wGem;
      const gemBlend = Math.pow(r, 1.6);
      const rGemBase = 0.56;
      const rGemEff = rGemBase + (rGemEdge - rGemBase) * gemBlend;
      const radGem = r * rGemEff * 0.98;

      const pillowCurve = cosP * (1.0 + 0.22 * sinP * sinP);
      const thickGem = 0.31 * (1.0 - 0.16 * r * r);
      posGemini[idx * 3] = radGem * ct;
      posGemini[idx * 3 + 1] = pillowCurve * thickGem;
      posGemini[idx * 3 + 2] = radGem * st;

      // ---- 2. Antigravity 4-Legged Vaulted Canopy (m = 1) ----
      const c0 = evalCanopySurface(r, theta);

      let nx = 0.0, ny = 1.0, nz = 0.0;
      if (r > 0.002) {
        const epsR = 0.004;
        const epsT = 0.004;
        const cr1 = evalCanopySurface(Math.min(1.0, r + epsR), theta);
        const cr0 = evalCanopySurface(Math.max(0.0, r - epsR), theta);
        const drX = cr1.x - cr0.x, drY = cr1.y - cr0.y, drZ = cr1.z - cr0.z;

        const ct1 = evalCanopySurface(r, theta + epsT);
        const ct0 = evalCanopySurface(r, theta - epsT);
        const dtX = ct1.x - ct0.x, dtY = ct1.y - ct0.y, dtZ = ct1.z - ct0.z;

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

      const thickAnti = 0.195 * (1.0 - 0.22 * r * r);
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
        setVertex(1 + (i - 1) * N_THETA + j, phi, theta);
      }
    }
    setVertex(botPoleIdx, Math.PI, 0.0);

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
        const a = r0 + j, b = r0 + next, c = r1 + j, d = r1 + next;
        indices[ptr++] = a; indices[ptr++] = b; indices[ptr++] = d;
        indices[ptr++] = a; indices[ptr++] = d; indices[ptr++] = c;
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
        const i0 = indices[t] * 3, i1 = indices[t + 1] * 3, i2 = indices[t + 2] * 3;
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
          normals[k] *= inv; normals[k + 1] *= inv; normals[k + 2] *= inv;
        } else {
          normals[k] = 0; normals[k + 1] = 1; normals[k + 2] = 0;
        }
      }
    }

    // ---- V2 Silicone / Clay: Direct finger-coupled cohesive grab state ----
    function setGrabState(active, gx, gy, gz, px, py, pz, vx, vy, vz, pressAmount) {
      grab.active = !!active;
      if (active) {
        grab.gx = gx; grab.gy = gy; grab.gz = gz;
        const pMag = Math.hypot(px, py, pz);
        const maxPull = 0.56;
        if (pMag > 1e-5) {
          const clamped = maxPull * Math.tanh(pMag / maxPull);
          const s = clamped / pMag;
          grab.px = px * s;
          grab.py = py * s;
          grab.pz = pz * s;
        } else {
          grab.px = 0; grab.py = 0; grab.pz = 0;
        }
        grab.vx = vx; grab.vy = vy; grab.vz = vz;
        grab.press = Math.max(0, Math.min(1, pressAmount));
      } else {
        grab.press = 0;
      }
    }

    // ---- V1 Fluid Jelly: Lively localized stretch, dimple & ripple crease impulse ----
    function applyFluidKneadImpulse(grabX, grabY, grabZ, dragX, dragY, dragZ, viewX, viewY, viewZ, strength, radius) {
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

    function applyPopImpulse(amount, isFluidJelly) {
      if (isFluidJelly) {
        for (let i = 0; i < vertCount; i++) {
          const k = i * 3;
          const r = meta[i * 4];
          const wave = Math.sin(r * Math.PI * 1.5);
          vel[k] += restPos[k] * amount * (0.4 + 0.6 * wave);
          vel[k + 1] += (restPos[k + 1] * 0.8 + 0.32 * (1.0 - r)) * amount;
          vel[k + 2] += restPos[k + 2] * amount * (0.4 + 0.6 * wave);
        }
      } else {
        const s = amount * 0.85;
        for (let i = 0; i < vertCount; i++) {
          const k = i * 3;
          vel[k] += restPos[k] * s * 0.55;
          vel[k + 1] += (restPos[k + 1] * 0.65 + 0.14) * s;
          vel[k + 2] += restPos[k + 2] * s * 0.55;
        }
      }
    }

    function updateCohesiveTargets() {
      if (!grab.active) {
        targetDisp.fill(0);
        return;
      }

      const gx = grab.gx, gy = grab.gy, gz = grab.gz;
      const px = grab.px, py = grab.py, pz = grab.pz;
      const vx = grab.vx, vy = grab.vy, vz = grab.vz;
      const pMag = Math.hypot(px, py, pz);
      const hasPull = pMag > 1e-4;
      const ndx = hasPull ? px / pMag : 0;
      const ndy = hasPull ? py / pMag : 0;
      const ndz = hasPull ? pz / pMag : 0;

      const inv2SigBroad = 1.0 / (2.0 * 1.08 * 1.08);
      const inv2SigPress = 1.0 / (2.0 * 0.68 * 0.68);
      const pressStrength = 0.14 * grab.press + Math.min(pMag * 0.30, 0.16);

      for (let i = 0; i < vertCount; i++) {
        const k = i * 3;
        const rx = restPos[k], ry = restPos[k + 1], rz = restPos[k + 2];
        const dx = rx - gx, dy = ry - gy, dz = rz - gz;
        const d2 = dx * dx + dy * dy + dz * dz;

        const wBroad = Math.exp(-d2 * inv2SigBroad);
        const wPress = Math.exp(-d2 * inv2SigPress);

        const follow = 0.24 + 0.76 * wBroad;
        let tx = px * follow;
        let ty = py * follow;
        let tz = pz * follow;

        if (hasPull) {
          const along = rx * ndx + ry * ndy + rz * ndz;
          const foldLift = (along * along - 0.30) * Math.min(pMag * 0.58, 0.28);
          tx += vx * foldLift;
          ty += vy * foldLift;
          tz += vz * foldLift;

          const projX = rx - along * ndx;
          const projY = ry - along * ndy;
          const projZ = rz - along * ndz;
          const squash = -Math.min(pMag * 0.24, 0.14) * (0.4 + 0.6 * wBroad);
          tx += projX * squash;
          ty += projY * squash;
          tz += projZ * squash;
        }

        const dimple = wPress * pressStrength;
        tx -= vx * dimple;
        ty -= vy * dimple;
        tz -= vz * dimple;

        const vDot = rx * vx + ry * vy + rz * vz;
        const radX = rx - vDot * vx;
        const radY = ry - vDot * vy;
        const radZ = rz - vDot * vz;
        const bulge = (1.0 - wPress * 0.45) * pressStrength * 0.26;
        tx += radX * bulge;
        ty += radY * bulge;
        tz += radZ * bulge;

        targetDisp[k] = tx;
        targetDisp[k + 1] = ty;
        targetDisp[k + 2] = tz;
      }
    }

    function step(dt, morphFactor, timeSec, reducedMotion, materialMode) {
      const clampedDt = Math.min(dt, 0.033);
      const m = Math.max(0, Math.min(1, morphFactor));
      const ms = m * m * (3.0 - 2.0 * m);
      const invMs = 1.0 - ms;

      const isJelly = materialMode === 'jelly';
      const isClay = materialMode === 'clay';

      const breath = reducedMotion ? 0.0 : Math.sin(timeSec * (isJelly ? 2.0 : 1.8)) * (isJelly ? 0.014 : 0.008);
      const antiFloat = reducedMotion ? 0.0 : Math.sin(timeSec * (isJelly ? 1.65 : 1.4)) * (isJelly ? 0.022 : 0.012) * ms;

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

      if (isJelly) {
        targetDisp.fill(0);
      } else {
        updateCohesiveTargets();
      }

      let kSpring, kCouple, dampRate, subSteps, maxDisp;
      if (isJelly) {
        // V1 lively fluid jelly physics
        kSpring = 90.0;
        kCouple = 76.0;
        dampRate = 6.0;
        subSteps = 2;
        maxDisp = 0.90;
      } else if (isClay) {
        // Dense sculpted clay physics
        kSpring = grab.active ? 270.0 : 240.0;
        kCouple = 140.0;
        dampRate = grab.active ? 22.0 : 17.5;
        subSteps = 3;
        maxDisp = 0.56;
      } else {
        // V2 cohesive high-density Q-bounce silicone physics
        kSpring = grab.active ? 280.0 : 215.0;
        kCouple = 175.0;
        dampRate = grab.active ? 22.0 : 13.5;
        subSteps = 3;
        maxDisp = 0.62;
      }

      const h = clampedDt / subSteps;
      const stepDamp = Math.exp(-dampRate * h);

      for (let s = 0; s < subSteps; s++) {
        dispScratch.set(disp);

        // Top pole
        {
          let ax = 0, ay = 0, az = 0;
          for (let j = 0; j < N_THETA; j++) {
            const nk = (1 + j) * 3;
            ax += dispScratch[nk]; ay += dispScratch[nk + 1]; az += dispScratch[nk + 2];
          }
          const invN = 1.0 / N_THETA;
          const fx = kSpring * (targetDisp[0] - dispScratch[0]) + kCouple * (ax * invN - dispScratch[0]);
          const fy = kSpring * (targetDisp[1] - dispScratch[1]) + kCouple * (ay * invN - dispScratch[1]);
          const fz = kSpring * (targetDisp[2] - dispScratch[2]) + kCouple * (az * invN - dispScratch[2]);
          vel[0] = (vel[0] + fx * h) * stepDamp;
          vel[1] = (vel[1] + fy * h) * stepDamp;
          vel[2] = (vel[2] + fz * h) * stepDamp;
        }

        // Bottom pole
        {
          let ax = 0, ay = 0, az = 0;
          const base = 1 + (ringCount - 1) * N_THETA;
          for (let j = 0; j < N_THETA; j++) {
            const nk = (base + j) * 3;
            ax += dispScratch[nk]; ay += dispScratch[nk + 1]; az += dispScratch[nk + 2];
          }
          const invN = 1.0 / N_THETA;
          const bk = botPoleIdx * 3;
          const fx = kSpring * (targetDisp[bk] - dispScratch[bk]) + kCouple * (ax * invN - dispScratch[bk]);
          const fy = kSpring * (targetDisp[bk + 1] - dispScratch[bk + 1]) + kCouple * (ay * invN - dispScratch[bk + 1]);
          const fz = kSpring * (targetDisp[bk + 2] - dispScratch[bk + 2]) + kCouple * (az * invN - dispScratch[bk + 2]);
          vel[bk] = (vel[bk] + fx * h) * stepDamp;
          vel[bk + 1] = (vel[bk + 1] + fy * h) * stepDamp;
          vel[bk + 2] = (vel[bk + 2] + fz * h) * stepDamp;
        }

        // Interior rings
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
            const fx = kSpring * (targetDisp[k] - dx) + kCouple * (avgX - dx);
            const fy = kSpring * (targetDisp[k + 1] - dy) + kCouple * (avgY - dy);
            const fz = kSpring * (targetDisp[k + 2] - dz) + kCouple * (avgZ - dz);

            vel[k] = (vel[k] + fx * h) * stepDamp;
            vel[k + 1] = (vel[k + 1] + fy * h) * stepDamp;
            vel[k + 2] = (vel[k + 2] + fz * h) * stepDamp;
          }
        }

        const softStart = isJelly ? 0.35 : 0.30;
        for (let i = 0; i < vertCount; i++) {
          const k = i * 3;
          let dx = disp[k] + vel[k] * h;
          let dy = disp[k + 1] + vel[k + 1] * h;
          let dz = disp[k + 2] + vel[k + 2] * h;
          const mag = Math.hypot(dx, dy, dz);
          if (mag > softStart) {
            const softMag = softStart + (maxDisp - softStart) * Math.tanh((mag - softStart) / (maxDisp - softStart));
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

    step(0.016, 0.0, 0.0, false, 'silicone');

    return {
      vertCount,
      positions,
      normals,
      restPos,
      meta,
      indices,
      step,
      setGrabState,
      applyFluidKneadImpulse,
      applyPopImpulse
    };
  }

  global.MorphMesh = { createSoftLogoMesh };
})(window);
