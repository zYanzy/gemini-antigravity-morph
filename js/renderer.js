/**
 * Pure WebGL2 Renderer with custom GLSL shaders for:
 *  1. Ambient colored glow aura & shockwave ripple
 *  2. Glossy translucent silicone/jelly (Video 1) & Satin sculpted clay (Video 2)
 */
(function (global) {
  'use strict';

  // ---- Minimal 4x4 Matrix Math ----
  function mat4Identity() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  }

  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy * 0.5);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }

  function mat4LookAt(out, eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz);
    if (len < 1e-6) {
      xx = 1; xy = 0; xz = 0;
    } else {
      xx /= len; xy /= len; xz /= len;
    }

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Multiply(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4FromEulerXYZ(out, rx, ry, rz) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);

    // Rz * Ry * Rx
    out[0] = cy * cz;
    out[1] = cy * sz;
    out[2] = -sy;
    out[3] = 0;

    out[4] = sx * sy * cz - cx * sz;
    out[5] = sx * sy * sz + cx * cz;
    out[6] = sx * cy;
    out[7] = 0;

    out[8] = cx * sy * cz + sx * sz;
    out[9] = cx * sy * sz - sx * cz;
    out[10] = cx * cy;
    out[11] = 0;

    out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
    return out;
  }

  // ---- Background Ambient Aura & Shockwave Shader ----
  const BG_VS = `#version 300 es
  precision highp float;
  const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  out vec2 vUv;
  void main() {
    vec2 p = POS[gl_VertexID];
    vUv = p * 0.5 + 0.5;
    gl_Position = vec4(p, 0.999, 1.0);
  }`;

  const BG_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;

  uniform vec2 uResolution;
  uniform float uMorph;
  uniform float uClay;
  uniform float uEnergy;
  uniform float uPulse;
  uniform float uTime;

  void main() {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    vec2 p = (vUv - vec2(0.5, 0.58)) * aspect;
    float d = length(p);

    // Video 1: pure OLED pitch black (#000000); Video 2: soft charcoal studio vignette (#1d2026 -> #111216)
    vec3 blackBg = vec3(0.0);
    vec3 clayBg = mix(vec3(0.145, 0.155, 0.18), vec3(0.065, 0.070, 0.085), smoothstep(0.05, 0.88, d));
    vec3 col = mix(blackBg, clayBg, uClay);

    // Soft colored ambient halo behind logo (reacts to kneading energy & morph state)
    float angle = atan(p.y, p.x);
    vec3 auraBlue = vec3(0.14, 0.48, 1.0);
    vec3 auraGreen = vec3(0.05, 0.78, 0.45);
    vec3 auraRed = vec3(0.98, 0.26, 0.32);
    vec3 auraYellow = vec3(1.0, 0.80, 0.18);

    float wTop = smoothstep(-0.2, 1.0, sin(angle));
    float wLeft = smoothstep(-0.2, 1.0, -cos(angle));
    vec3 haloCol = mix(mix(auraBlue, auraGreen, smoothstep(-0.5, 0.8, -sin(angle))),
                       mix(auraRed, auraYellow, wLeft), wTop);

    float haloStrength = (0.11 + uEnergy * 0.24) * (1.0 - 0.55 * uClay);
    col += haloCol * exp(-d * d * 8.5) * haloStrength;

    // Transformation completion shockwave ring
    if (uPulse > 0.001) {
      float radius = (1.0 - uPulse) * 0.72 + 0.08;
      float ring = exp(-pow((d - radius) * 26.0, 2.0)) * uPulse * uPulse;
      vec3 ringCol = mix(vec3(0.25, 0.62, 1.0), vec3(1.0, 0.42, 0.45), 0.5 + 0.5 * sin(angle * 2.0 + uTime * 3.0));
      col += ringCol * ring * 0.68;
    }

    fragColor = vec4(col, 1.0);
  }`;

  // ---- Main 3D Logo Shader (Glossy Jelly + Satin Clay) ----
  const LOGO_VS = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPosition;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec3 aRestPos;
  layout(location = 3) in vec4 aMeta; // (r, theta, cosPhi, starWeight)

  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform mat3 uNormalMat;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out vec3 vLocalPos;
  out vec3 vRestPos;
  out vec4 vMeta;
  out float vStrain;

  void main() {
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(uNormalMat * aNormal);
    vLocalPos = aPosition;
    vRestPos = aRestPos;
    vMeta = aMeta;
    // Measure local kneading strain to intensify specular crease sheen
    vStrain = length(aPosition - aRestPos);
    gl_Position = uViewProj * worldPos;
  }`;

  const LOGO_FS = `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  in vec3 vLocalPos;
  in vec3 vRestPos;
  in vec4 vMeta;
  in float vStrain;

  uniform vec3 uCamPos;
  uniform float uMorph;
  uniform float uJelly;
  uniform float uClay;
  uniform float uEnergy;
  uniform float uTime;

  out vec4 fragColor;

  // Smooth Google 4-spectrum pigment for Video 1 (Gemini 4-point star)
  // Looking top-down: +X = Right (Blue), -Z = Top (Red), -X = Left (Yellow), +Z = Bottom (Green)
  vec3 evalGeminiPigment(vec3 p) {
    vec2 q = p.xz;
    float dist = length(q);
    vec2 dir = dist > 1e-4 ? q / dist : vec2(0.0);

    // Corner weights tuned to match Video 1 screenshot (step_36_shot_6.png):
    // Top (-Z) = Coral Red/Pink, Left (-X) = Golden Yellow, Bottom (+Z) = Emerald Green, Right (+X) & core = Sky/Royal Blue
    vec3 colRed    = vec3(1.00, 0.21, 0.30);
    vec3 colYellow = vec3(1.00, 0.85, 0.14);
    vec3 colGreen  = vec3(0.02, 0.85, 0.45);
    vec3 colBlue   = vec3(0.11, 0.48, 1.00);
    vec3 colCyan   = vec3(0.06, 0.72, 0.96);

    float wTop    = smoothstep(-0.18, 0.95, -q.y);
    float wLeft   = smoothstep(-0.12, 0.92, -q.x);
    float wBottom = smoothstep(-0.18, 0.95,  q.y);
    float wRight  = smoothstep(-0.28, 0.88,  q.x);

    // Rich central blue-cyan base (Video 1 has a luminous royal-blue right & heart)
    vec3 c = mix(colBlue, colCyan, smoothstep(0.15, 0.85, -q.x * 0.4 + q.y * 0.5) * 0.45);
    // Blend green toward bottom tip
    c = mix(c, colGreen, pow(wBottom, 1.15) * 0.96);
    // Blend warm yellow toward left tip
    c = mix(c, colYellow, pow(wLeft, 1.12) * 0.98);
    // Blend coral-red toward top tip
    c = mix(c, colRed, pow(wTop, 1.08) * 0.98);
    // Re-assert saturated royal blue on right tip
    c = mix(c, colBlue, pow(wRight, 1.25) * 0.75);

    // Subtle luminous peach/pink bridge between red and yellow on upper-left shoulder
    float ul = smoothstep(0.0, 0.8, -q.x) * smoothstep(0.0, 0.8, -q.y);
    c = mix(c, vec3(1.0, 0.48, 0.28), ul * 0.32);

    return c;
  }

  // Smooth elevation + diagonal spectrum for Video 2 (Antigravity 4-legged canopy)
  // Matches step_46_shot_1.png & step_46_shot_2.png:
  // Apex = vibrant Red/Orange, Left flank = Yellow -> Lime/Emerald Green, Right flank = Pink/Violet -> Blue, All legs = Vivid Royal Blue
  vec3 evalAntigravityPigment(vec3 p) {
    // Height normalized from leg tips (-0.82) to dome apex (+0.92)
    float h = clamp((p.y + 0.82) / 1.74, 0.0, 1.0);
    // Screen-horizontal coordinate when viewed at 45 deg azimuth (camera at +X, +Z looking at origin):
    // Right on screen = (x - z) / sqrt(2); Left on screen = -(x - z) / sqrt(2)
    float side = (p.x - p.z) * 0.7071;

    vec3 colBlue   = vec3(0.17, 0.45, 1.00);
    vec3 colSky    = vec3(0.16, 0.68, 0.98);
    vec3 colGreen  = vec3(0.12, 0.86, 0.46);
    vec3 colYellow = vec3(1.00, 0.88, 0.16);
    vec3 colRed    = vec3(1.00, 0.22, 0.28);
    vec3 colPink   = vec3(0.92, 0.26, 0.56);

    // Base vertical rainbow gradient (legs = blue, mid = cyan/green, crown = yellow/red)
    vec3 c = colBlue;
    c = mix(c, colSky,    smoothstep(0.28, 0.56, h));
    c = mix(c, colGreen,  smoothstep(0.46, 0.74, h) * smoothstep(0.55, -0.35, side));
    c = mix(c, colYellow, smoothstep(0.68, 0.92, h) * smoothstep(0.40, -0.25, side));

    // Right crown transitions smoothly Blue -> Magenta/Pink -> Coral Red at apex
    float rightShoulder = smoothstep(-0.15, 0.45, side) * smoothstep(0.50, 0.86, h);
    c = mix(c, colPink, rightShoulder * 0.75);
    c = mix(c, colRed, smoothstep(0.78, 0.98, h) * smoothstep(-0.32, 0.28, side));

    // Warm golden rim whisper on the inner underside of the arches (visible in Video 2)
    float underside = smoothstep(0.0, -0.55, vMeta.z) * smoothstep(0.25, 0.65, h);
    c = mix(c, vec3(0.98, 0.66, 0.20), underside * 0.22);

    return c;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    float NoV = max(dot(N, V), 0.001);

    // Morph pigment smoothly from Video 1 Gemini -> Video 2 Antigravity
    float ms = smoothstep(0.0, 1.0, uMorph);
    vec3 pigGem = evalGeminiPigment(vRestPos);
    vec3 pigAnti = evalAntigravityPigment(vRestPos);
    vec3 baseColor = mix(pigGem, pigAnti, ms);

    // Studio 3-point lighting rig
    vec3 L1 = normalize(vec3(-0.55, 0.82, 0.65));  // Primary soft key light
    vec3 L2 = normalize(vec3( 0.75, 0.45, 0.55));  // Crisp rim/clearcoat highlight light
    vec3 L3 = normalize(vec3( 0.10, -0.75, 0.45)); // Subtle under-bounce fill

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float diff3 = max(dot(N, L3), 0.0);
    float wrapDiff = clamp((dot(N, L1) + 0.55) / 1.55, 0.0, 1.0);

    // Fresnel for glossy jelly rim & translucency
    float fresnel = pow(1.0 - NoV, 3.2);
    float tightFresnel = pow(1.0 - NoV, 5.5);

    // =========================================================
    // 1. V2 MATERIAL: High-Density Frosted Soft Silicone (Q-Bounce)
    // =========================================================
    float archAO = mix(0.74, 1.0, smoothstep(-0.78, 0.32, vMeta.z));
    float sssSilicone = pow(clamp(1.0 - NoV * 0.55 + diff1 * 0.30, 0.0, 1.0), 1.6);
    vec3 siliconeCol = baseColor * (0.52 + 0.50 * wrapDiff + 0.18 * diff2) * mix(0.86, 1.0, archAO);
    siliconeCol += baseColor * baseColor * (0.28 + 0.14 * sssSilicone);
    siliconeCol += baseColor * diff3 * 0.11;

    float specSatin = pow(max(dot(N, H1), 0.0), 22.0);
    float specSoft  = pow(max(dot(N, H2), 0.0), 48.0);
    float specBroadSil = pow(max(dot(N, H1), 0.0), 9.0);

    vec3 dNdx = dFdx(N);
    vec3 dNdy = dFdy(N);
    float gradN = length(dNdx) + length(dNdy);
    float curvatureSil = clamp(gradN * 2.8, 0.0, 1.0);
    float foldCrease = smoothstep(0.32, 0.86, curvatureSil) * smoothstep(0.08, 0.38, vStrain);

    vec3 rimColSil = mix(baseColor * 1.25 + vec3(0.22), vec3(1.0), 0.42);
    siliconeCol += rimColSil * fresnel * 0.48;
    siliconeCol += vec3(1.0) * tightFresnel * 0.22;
    siliconeCol += vec3(1.0, 0.99, 1.0) * (specSatin * 0.38 + specSoft * 0.30 + specBroadSil * 0.11);
    siliconeCol += mix(baseColor + vec3(0.35), vec3(1.0), 0.65) * foldCrease * 0.32;

    // =========================================================
    // 2. V1 MATERIAL: Glossy Fluid Translucent Jelly
    // =========================================================
    float sssJelly = pow(clamp(1.0 - NoV * 0.65 + diff1 * 0.35, 0.0, 1.0), 1.4);
    vec3 jellyCol = baseColor * (0.58 + 0.52 * wrapDiff + 0.22 * diff2);
    jellyCol += baseColor * baseColor * (0.36 + 0.18 * sssJelly);
    jellyCol += baseColor * diff3 * 0.14;

    float specSharp1 = pow(max(dot(N, H1), 0.0), 72.0);
    float specSharp2 = pow(max(dot(N, H2), 0.0), 110.0);
    float specBroadJel = pow(max(dot(N, H1), 0.0), 14.0);

    float curvatureJel = clamp(gradN * 5.2, 0.0, 1.0);
    float creaseGloss = smoothstep(0.16, 0.72, curvatureJel) * (0.28 + vStrain * 2.2 + uEnergy * 1.4);

    vec3 rimColJel = mix(baseColor * 1.35 + vec3(0.28), vec3(1.0), 0.58);
    jellyCol += rimColJel * fresnel * 0.72;
    jellyCol += vec3(1.0) * tightFresnel * 0.42;
    jellyCol += vec3(1.0, 0.99, 1.0) * (specSharp1 * 0.85 + specSharp2 * 0.65 + specBroadJel * 0.16);
    jellyCol += mix(baseColor + vec3(0.45), vec3(1.0), 0.70) * creaseGloss * (0.35 + specBroadJel * 1.2);

    // =========================================================
    // 3. VIDEO 2 MATERIAL: Smooth Satin Polymer / Clay
    // =========================================================
    float clayDiff = 0.42 + 0.56 * wrapDiff + 0.18 * diff2 + 0.08 * diff3;
    vec3 clayCol = baseColor * clayDiff * mix(0.68, 1.0, smoothstep(-0.75, 0.35, vMeta.z));
    float claySpec = pow(max(dot(N, H1), 0.0), 22.0) * 0.22 + pow(max(dot(N, H2), 0.0), 34.0) * 0.12;
    clayCol += vec3(0.95, 0.97, 1.0) * claySpec;
    clayCol += mix(baseColor, vec3(0.85, 0.9, 1.0), 0.4) * fresnel * 0.20;

    // Blend seamlessly across Silicone (V2), Glossy Jelly (V1), and Satin Clay
    vec3 elastomerCol = mix(siliconeCol, jellyCol, uJelly);
    vec3 finalCol = mix(elastomerCol, clayCol, uClay);

    // Filmic soft highlight roll-off (keeps saturated Google colors punchy without clipping harshly)
    finalCol = finalCol / (1.0 + finalCol * 0.18);
    finalCol = pow(clamp(finalCol, 0.0, 1.0), vec3(1.0 / 1.08));

    fragColor = vec4(finalCol, 1.0);
  }`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile error: ' + err);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const err = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('Program link error: ' + err);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  function createRenderer(canvas, mesh) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    if (!gl) {
      throw new Error('当前浏览器不支持 WebGL2，请使用新版 Chrome / Edge / Safari 打开。');
    }

    const bgProg = createProgram(gl, BG_VS, BG_FS);
    const logoProg = createProgram(gl, LOGO_VS, LOGO_FS);

    // Background VAO (empty, vertex ID fullscreen triangle)
    const bgVao = gl.createVertexArray();

    // Logo VAO & Buffers
    const logoVao = gl.createVertexArray();
    gl.bindVertexArray(logoVao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const restBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, restBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.restPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);

    const metaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, metaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.meta, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);

    // Uniform locations
    const bgLoc = {
      res: gl.getUniformLocation(bgProg, 'uResolution'),
      morph: gl.getUniformLocation(bgProg, 'uMorph'),
      clay: gl.getUniformLocation(bgProg, 'uClay'),
      energy: gl.getUniformLocation(bgProg, 'uEnergy'),
      pulse: gl.getUniformLocation(bgProg, 'uPulse'),
      time: gl.getUniformLocation(bgProg, 'uTime')
    };

    const logoLoc = {
      model: gl.getUniformLocation(logoProg, 'uModel'),
      viewProj: gl.getUniformLocation(logoProg, 'uViewProj'),
      normalMat: gl.getUniformLocation(logoProg, 'uNormalMat'),
      camPos: gl.getUniformLocation(logoProg, 'uCamPos'),
      morph: gl.getUniformLocation(logoProg, 'uMorph'),
      jelly: gl.getUniformLocation(logoProg, 'uJelly'),
      clay: gl.getUniformLocation(logoProg, 'uClay'),
      energy: gl.getUniformLocation(logoProg, 'uEnergy'),
      time: gl.getUniformLocation(logoProg, 'uTime')
    };

    const projMat = mat4Identity();
    const viewMat = mat4Identity();
    const viewProjMat = mat4Identity();
    const modelMat = mat4Identity();
    const normalMat = new Float32Array(9);

    let width = 1, height = 1;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    // Compute camera basis vectors from spherical orbit angles (azimuth, elevation, distance)
    // Automatically adapts distance on narrow portrait viewports and frames the logo cleanly
    // above the "Gemini / Standing by" caption with zero overlap.
    function getCameraState(azimuth, elevation, distance, aspect) {
      const cosE = Math.cos(elevation);
      const sinE = Math.sin(elevation);

      // Keep horizontal framing generous on narrow portrait screens (e.g. 390x844 mobile)
      const portraitBoost = aspect < 0.85 ? (0.85 / Math.max(aspect, 0.36)) : 1.0;
      const effDist = distance * Math.min(portraitBoost, 1.85);

      const camX = effDist * cosE * Math.cos(azimuth);
      const camY = effDist * sinE;
      const camZ = effDist * cosE * Math.sin(azimuth);

      const upX = -sinE * Math.cos(azimuth);
      const upY = cosE;
      const upZ = -sinE * Math.sin(azimuth);

      // Shift look-at target slightly downward along camera's up axis so the 3D logo sits
      // comfortably in the upper-middle stage above the centered caption (exact Video 1 framing)
      const shiftDown = aspect < 0.72 ? 0.36 : 0.28;
      const cx = -upX * shiftDown;
      const cy = -upY * shiftDown;
      const cz = -upZ * shiftDown;

      return {
        eye: [camX + cx, camY + cy, camZ + cz],
        up: [upX, upY, upZ],
        center: [cx, cy, cz],
        effDist: effDist
      };
    }

    function render(state) {
      resize();

      // Upload deformed mesh buffers
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.normals);
      gl.bindBuffer(gl.ARRAY_BUFFER, restBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.restPos);

      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 1. Background glow & shockwave pass
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(bgProg);
      gl.bindVertexArray(bgVao);
      gl.uniform2f(bgLoc.res, width, height);
      gl.uniform1f(bgLoc.morph, state.morph);
      gl.uniform1f(bgLoc.clay, state.clay);
      gl.uniform1f(bgLoc.energy, state.energy);
      gl.uniform1f(bgLoc.pulse, state.pulse);
      gl.uniform1f(bgLoc.time, state.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. 3D Logo pass
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      const aspect = width / Math.max(height, 1);
      const fov = 34 * Math.PI / 180;
      mat4Perspective(projMat, fov, aspect, 0.1, 40.0);

      const cam = getCameraState(state.azimuth, state.elevation, state.distance, aspect);
      mat4LookAt(viewMat, cam.eye, cam.center, cam.up);
      mat4Multiply(viewProjMat, projMat, viewMat);

      // Elastic tilt wobble model matrix
      mat4FromEulerXYZ(modelMat, state.tiltX, state.tiltY, state.tiltZ);

      // Upper 3x3 rotation matrix is orthogonal, so normalMat = upper 3x3 of modelMat
      normalMat[0] = modelMat[0]; normalMat[1] = modelMat[1]; normalMat[2] = modelMat[2];
      normalMat[3] = modelMat[4]; normalMat[4] = modelMat[5]; normalMat[5] = modelMat[6];
      normalMat[6] = modelMat[8]; normalMat[7] = modelMat[9]; normalMat[8] = modelMat[10];

      gl.useProgram(logoProg);
      gl.bindVertexArray(logoVao);
      gl.uniformMatrix4fv(logoLoc.model, false, modelMat);
      gl.uniformMatrix4fv(logoLoc.viewProj, false, viewProjMat);
      gl.uniformMatrix3fv(logoLoc.normalMat, false, normalMat);
      gl.uniform3f(logoLoc.camPos, cam.eye[0], cam.eye[1], cam.eye[2]);
      gl.uniform1f(logoLoc.morph, state.morph);
      gl.uniform1f(logoLoc.jelly, state.jelly);
      gl.uniform1f(logoLoc.clay, state.clay);
      gl.uniform1f(logoLoc.energy, state.energy);
      gl.uniform1f(logoLoc.time, state.time);

      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);

      return { cam, viewMat, projMat, modelMat };
    }

    // Helper: convert normalized screen delta / point into 3D model-space coordinates on camera-facing plane
    function screenToModelPlane(ndcX, ndcY, state) {
      const aspect = width / Math.max(height, 1);
      const fov = 34 * Math.PI / 180;
      const cam = getCameraState(state.azimuth, state.elevation, state.distance, aspect);

      // Forward, Right, Up camera basis in world space
      let fx = cam.center[0] - cam.eye[0];
      let fy = cam.center[1] - cam.eye[1];
      let fz = cam.center[2] - cam.eye[2];
      const flen = Math.hypot(fx, fy, fz) || 1;
      fx /= flen; fy /= flen; fz /= flen;

      let rx = fy * cam.up[2] - fz * cam.up[1];
      let ry = fz * cam.up[0] - fx * cam.up[2];
      let rz = fx * cam.up[1] - fy * cam.up[0];
      const rlen = Math.hypot(rx, ry, rz) || 1;
      rx /= rlen; ry /= rlen; rz /= rlen;

      const ux = ry * fz - rz * fy;
      const uy = rz * fx - rx * fz;
      const uz = rx * fy - ry * fx;

      const halfH = Math.tan(fov * 0.5) * cam.effDist;
      const halfW = halfH * aspect;

      // Point on focal plane passing through center
      const wx = cam.center[0] + rx * (ndcX * halfW) + ux * (ndcY * halfH);
      const wy = cam.center[1] + ry * (ndcX * halfW) + uy * (ndcY * halfH);
      const wz = cam.center[2] + rz * (ndcX * halfW) + uz * (ndcY * halfH);

      // Inverse rotate by transpose of modelMat (pure rotation)
      mat4FromEulerXYZ(modelMat, state.tiltX, state.tiltY, state.tiltZ);
      const mx = modelMat[0] * wx + modelMat[1] * wy + modelMat[2] * wz;
      const my = modelMat[4] * wx + modelMat[5] * wy + modelMat[6] * wz;
      const mz = modelMat[8] * wx + modelMat[9] * wy + modelMat[10] * wz;

      // View direction (from object toward camera) in model space
      const vwx = -fx, vwy = -fy, vwz = -fz;
      const mvx = modelMat[0] * vwx + modelMat[1] * vwy + modelMat[2] * vwz;
      const mvy = modelMat[4] * vwx + modelMat[5] * vwy + modelMat[6] * vwz;
      const mvz = modelMat[8] * vwx + modelMat[9] * vwy + modelMat[10] * vwz;

      return {
        point: [mx, my, mz],
        viewDir: [mvx, mvy, mvz],
        right: [rx, ry, rz],
        up: [ux, uy, uz]
      };
    }

    return { render, resize, screenToModelPlane };
  }

  global.MorphRenderer = { createRenderer };
})(window);
