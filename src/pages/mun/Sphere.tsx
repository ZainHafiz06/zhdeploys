import { useEffect, useRef } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "../../motion/useReducedMotion";

/**
 * Zain's original MŪN hero sphere (components/js/hero/sphere.js), ported as-is:
 * Fibonacci point shell with tangential surface waves and a hover field, a mist
 * halo, and a small point-cloud satellite in orbit. Additions: cleanup on unmount,
 * a pause while off screen or hidden, and a single still frame for reduced motion.
 */
export function Sphere({ className = "" }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const reduced = prefersReducedMotion();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0, 4.2);

    /* sizing */
    const applySize = () => {
      const { width, height } = container.getBoundingClientRect();
      if (width < 2 || height < 2) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (reduced) renderer.render(scene, camera);
    };
    applySize();
    const ro = new ResizeObserver(applySize);
    ro.observe(container);

    /* sphere */
    const COUNT = 3500;
    const RADIUS = 1.8;
    const pos = new Float32Array(COUNT * 3);
    const phase = new Float32Array(COUNT);
    const PHI = (1 + Math.sqrt(5)) / 2;
    const ga = 2 * Math.PI * (1 - 1 / PHI);
    for (let i = 0; i < COUNT; i++) {
      const t = i + 0.5, y = 1 - (t / COUNT) * 2, r = Math.sqrt(1 - y * y), th = ga * t;
      pos[i * 3] = Math.cos(th) * r * RADIUS;
      pos[i * 3 + 1] = y * RADIUS;
      pos[i * 3 + 2] = Math.sin(th) * r * RADIUS;
      phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 0.7 },
        uRate: { value: 1.0 },
        uWAmp: { value: 0.08 },
        uWFreq: { value: 2.2 },
        uWSpeed: { value: 0.6 },
        uWDir1: { value: new THREE.Vector3(0.9, 0.2, 0.4).normalize() },
        uWDir2: { value: new THREE.Vector3(-0.3, 1.0, 0.1).normalize() },
        uHoverOn: { value: 0.0 },
        uHoverCtr: { value: new THREE.Vector3(0, 0, 1) },
        uHoverAmp: { value: 0.22 },
        uHoverSigma: { value: 0.32 },
        uHoverBias: { value: 0.9 },
      },
      vertexShader: /* glsl */ `
        precision mediump float;
        uniform float uTime, uSize, uRate;
        uniform float uWAmp, uWFreq, uWSpeed;
        uniform vec3  uWDir1, uWDir2;
        uniform float uHoverOn, uHoverAmp, uHoverSigma, uHoverBias;
        uniform vec3  uHoverCtr;
        attribute float aPhase;
        varying float vBlink;
        varying float vDepth;
        vec3 tangentNudgeAxis(vec3 dir, vec3 axis, float amt){
          vec3 t = normalize(cross(axis, dir));
          return normalize(dir + t * amt);
        }
        void main(){
          vec3 dir = normalize(position);
          float w1 = sin(dot(dir, uWDir1) * uWFreq + uTime * uWSpeed *  2.0);
          float w2 = sin(dot(dir, uWDir2) * uWFreq - uTime * uWSpeed *  1.6);
          float wAmt = (w1 + w2) * 0.5 * uWAmp;
          dir = tangentNudgeAxis(dir, uWDir1, wAmt);
          dir = tangentNudgeAxis(dir, uWDir2, wAmt * 0.8);
          if (uHoverOn > 0.5) {
            vec3 ctr = normalize(uHoverCtr);
            float cosang = clamp(dot(dir, ctr), -1.0, 1.0);
            float ang = acos(cosang);
            float falloff = exp(- (ang*ang) / (2.0 * uHoverSigma * uHoverSigma));
            falloff = mix(falloff, falloff*falloff, uHoverBias);
            vec3 tangentAway = dir - ctr * cosang;
            float lenTA = length(tangentAway);
            if (lenTA > 1e-6) {
              tangentAway /= lenTA;
              dir = normalize(dir + tangentAway * uHoverAmp * falloff);
            }
          }
          vec3 displaced = dir * ${RADIUS.toFixed(3)};
          vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = uSize * (150.0 / -mv.z);
          gl_PointSize = clamp(s, 0.6, 2.2);
          float wave = 0.5 + 0.5 * sin(uTime * uRate + aPhase);
          float pop  = pow(wave, 12.0);
          vBlink = mix(0.55, 1.0, wave) + pop * 0.5;
          vDepth = -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        precision mediump float;
        varying float vBlink;
        varying float vDepth;
        void main(){
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float d = dot(uv,uv);
          if(d > 1.0) discard;
          float depthAlpha = smoothstep(5.0, 0.5, vDepth);
          float edge = smoothstep(1.0, 0.7, d);
          gl_FragColor = vec4(1.0, 1.0, 1.0, edge * vBlink * depthAlpha * 0.95);
        }`,
    });
    const dots = new THREE.Points(geo, mat);
    scene.add(dots);

    /* mist halo */
    const MIST_COUNT = 1200;
    const MIST_INNER = RADIUS * 1.05;
    const MIST_OUTER = RADIUS * 1.65;
    const mPos = new Float32Array(MIST_COUNT * 3);
    const mSize = new Float32Array(MIST_COUNT);
    const mPhase = new Float32Array(MIST_COUNT);
    for (let i = 0; i < MIST_COUNT; i++) {
      const theta = 2 * Math.PI * Math.random();
      const phi = Math.acos(2 * Math.random() - 1);
      const r = THREE.MathUtils.lerp(MIST_INNER, MIST_OUTER, Math.random());
      mPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      mPos[i * 3 + 1] = Math.cos(phi) * r;
      mPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      mSize[i] = 1.0 + Math.random() * 1.5;
      mPhase[i] = Math.random() * Math.PI * 2;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    mistGeo.setAttribute("aSize", new THREE.BufferAttribute(mSize, 1));
    mistGeo.setAttribute("aPhase", new THREE.BufferAttribute(mPhase, 1));
    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uBaseSize: { value: 0.5 },
        uOpacity: { value: 0.05 },
        uInner: { value: MIST_INNER },
        uOuter: { value: MIST_OUTER },
      },
      vertexShader: /* glsl */ `
        precision mediump float;
        uniform float uTime, uBaseSize;
        attribute float aSize, aPhase;
        varying float vDepth;
        varying float vRadial;
        void main(){
          float breathe = 1.0 + 0.03 * sin(uTime*0.5 + aPhase);
          float ang = 0.06 * sin(uTime*0.25 + aPhase*1.7);
          mat3 Ry = mat3(cos(ang), 0.0, sin(ang), 0.0, 1.0, 0.0, -sin(ang), 0.0, cos(ang));
          vec3 pos = Ry * (position * breathe);
          vRadial = length(pos);
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = (aSize * uBaseSize) * (220.0 / -mv.z);
          gl_PointSize = clamp(s, 0.6, 5.0);
          vDepth = -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform float uOpacity, uInner, uOuter;
        varying float vDepth;
        varying float vRadial;
        void main(){
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float d = dot(uv,uv);
          if (d > 1.0) discard;
          float core = smoothstep(1.0, 0.0, d);
          float edge = smoothstep(1.0, 0.6, d);
          float depthAlpha = smoothstep(6.5, 0.8, vDepth);
          float shell = smoothstep(uInner, uInner*1.1, vRadial) * smoothstep(uOuter, uOuter*0.9, vRadial);
          gl_FragColor = vec4(1.0,1.0,1.0, uOpacity * core * edge * depthAlpha * shell);
        }`,
    });
    const mist = new THREE.Points(mistGeo, mistMat);
    scene.add(mist);

    /* satellite */
    const ORBIT_RADIUS = RADIUS * 1.38;
    const ORBIT_SPEED = 0.0028;
    const SAT_AXIAL_SPEED = 0.0006;
    const ORBIT_INCL = 0.32;
    const SAT_SCALE = 0.35;
    const satMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSize: { value: 0.03 }, uRate: { value: 0.8 }, uColor: { value: new THREE.Color(0x808080) } },
      vertexShader: /* glsl */ `
        precision mediump float;
        uniform float uTime, uSize, uRate;
        attribute float aPhase;
        varying float vDepth, vBlink;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
          float s = uSize * (200.0 / -mv.z);
          gl_PointSize = clamp(s,0.7,3.1);
          float wave = 0.5 + 0.5 * sin(uTime * uRate + aPhase);
          vBlink = mix(0.75, 1.0, wave);
          vDepth = -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform vec3 uColor;
        varying float vDepth, vBlink;
        void main(){
          vec2 uv=gl_PointCoord*2.0-1.0; float d=dot(uv,uv); if(d>1.0) discard;
          float edge=smoothstep(1.0,0.7,d);
          float depthAlpha=smoothstep(6.0,0.8,vDepth);
          gl_FragColor=vec4(uColor*vBlink, edge*depthAlpha*0.95);
        }`,
    });
    const satGeos: THREE.BufferGeometry[] = [];
    const buildPoints = (vs: THREE.Vector3[]) => {
      const arr = new Float32Array(vs.length * 3), ph = new Float32Array(vs.length);
      vs.forEach((v, i) => {
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
        ph[i] = Math.random() * Math.PI * 2;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
      g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
      satGeos.push(g);
      return new THREE.Points(g, satMat);
    };
    const lerp = THREE.MathUtils.lerp;
    const panelGrid = (w: number, h: number, nx: number, ny: number, off: THREE.Vector3) => {
      const out: THREE.Vector3[] = [];
      for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++)
        out.push(new THREE.Vector3(lerp(-w / 2, w / 2, ix / nx), lerp(-h / 2, h / 2, iy / ny), 0).add(off));
      return out;
    };
    const boxSurface = (w: number, h: number, d: number, nx: number, ny: number, nz: number) => {
      const out: THREE.Vector3[] = [];
      for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
        const x = lerp(-w / 2, w / 2, ix / nx), y = lerp(-h / 2, h / 2, iy / ny);
        out.push(new THREE.Vector3(x, y, d / 2), new THREE.Vector3(x, y, -d / 2));
      }
      for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
        const x = lerp(-w / 2, w / 2, ix / nx), z = lerp(-d / 2, d / 2, iz / nz);
        out.push(new THREE.Vector3(x, h / 2, z), new THREE.Vector3(x, -h / 2, z));
      }
      for (let iz = 0; iz <= nz; iz++) for (let iy = 0; iy <= ny; iy++) {
        const y = lerp(-h / 2, h / 2, iy / ny), z = lerp(-d / 2, d / 2, iz / nz);
        out.push(new THREE.Vector3(w / 2, y, z), new THREE.Vector3(-w / 2, y, z));
      }
      return out;
    };
    const diskPoints = (radius: number, stepsR: number, stepsT: number, off: THREE.Vector3) => {
      const out: THREE.Vector3[] = [];
      for (let r = 0; r <= stepsR; r++) for (let t = 0; t < stepsT; t++) {
        const rr = (r / stepsR) * radius, th = (t / stepsT) * Math.PI * 2;
        out.push(new THREE.Vector3(Math.cos(th) * rr, 0, Math.sin(th) * rr).add(off));
      }
      return out;
    };
    const BUS_W = 0.16 * SAT_SCALE, BUS_H = 0.12 * SAT_SCALE, BUS_D = 0.18 * SAT_SCALE;
    const PANEL_W = 0.85 * SAT_SCALE, PANEL_H = 0.22 * SAT_SCALE, PANEL_GAP = 0.08 * SAT_SCALE;
    const DISH_R = 0.1 * SAT_SCALE, DISH_R2 = 0.07 * SAT_SCALE, DISH_OFFSET_Y = 0.05 * SAT_SCALE;
    const bus = buildPoints(boxSurface(BUS_W, BUS_H, BUS_D, 10, 6, 8));
    const leftPanel = buildPoints(panelGrid(PANEL_W, PANEL_H, 28, 7, new THREE.Vector3(-(BUS_W / 2 + PANEL_GAP + PANEL_W / 2), 0.01, 0)));
    const rightPanel = buildPoints(panelGrid(PANEL_W, PANEL_H, 28, 7, new THREE.Vector3(BUS_W / 2 + PANEL_GAP + PANEL_W / 2, 0.01, 0)));
    const dishMain = buildPoints(diskPoints(DISH_R, 10, 48, new THREE.Vector3(0, BUS_H / 2 + DISH_OFFSET_Y, 0.02)));
    dishMain.rotation.x = -0.6;
    const dishA = buildPoints(diskPoints(DISH_R2, 8, 36, new THREE.Vector3(-BUS_W * 0.28, BUS_H * 0.35, BUS_D * 0.25)));
    dishA.rotation.set(-0.3, 0.25, 0);
    const dishB = buildPoints(diskPoints(DISH_R2, 8, 36, new THREE.Vector3(BUS_W * 0.3, BUS_H * 0.3, -BUS_D * 0.22)));
    dishB.rotation.set(-0.2, -0.3, 0);
    const satGroup = new THREE.Group();
    satGroup.add(bus, leftPanel, rightPanel, dishMain, dishA, dishB);
    satGroup.position.set(ORBIT_RADIUS, 0, 0);
    const orbitPivot = new THREE.Group();
    orbitPivot.rotation.x = ORBIT_INCL;
    orbitPivot.add(satGroup);
    scene.add(orbitPivot);

    /* pointer + hover */
    dots.rotation.x = 0.35;
    mist.rotation.x = dots.rotation.x;
    let mX = 0, mY = 0, yawOff = 0, pitchOff = 0, pointerActive = false;
    const MAX_YAW = 0.6, MAX_PITCH = 0.4, FOLLOW = 0.08, HOVER_LERP = 0.25;
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const hoverDir = new THREE.Vector3(0, 0, 1);
    const hoverSmoothed = new THREE.Vector3(0, 0, 1);
    const fromPoint = (cx: number, cy: number) => {
      const rect = container.getBoundingClientRect();
      const x = (cx - rect.left) / rect.width, y = (cy - rect.top) / rect.height;
      mX = x * 2 - 1;
      mY = y * 2 - 1;
      pointerNDC.set(mX, -(y * 2 - 1));
      pointerActive = true;
    };
    const onMouse = (e: MouseEvent) => fromPoint(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => fromPoint(e.touches[0].clientX, e.touches[0].clientY);
    container.addEventListener("mousemove", onMouse);
    container.addEventListener("touchmove", onTouch, { passive: true });

    const sphereMesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
    dots.add(sphereMesh);

    /* animate */
    const clock = new THREE.Clock();
    let spinY = 0, orbitAngle = 0, satSpin = 0, raf = 0, visible = true;
    const tick = () => {
      const now = clock.getElapsedTime();
      mat.uniforms.uTime.value = now;
      mistMat.uniforms.uTime.value = now;
      satMat.uniforms.uTime.value = now;
      spinY += 0.001;
      yawOff += (mX * MAX_YAW - yawOff) * FOLLOW;
      pitchOff += (-mY * MAX_PITCH - pitchOff) * FOLLOW;
      dots.rotation.x = 0.35 + pitchOff;
      dots.rotation.y = spinY + yawOff;
      mist.rotation.x = dots.rotation.x;
      mist.rotation.y = dots.rotation.y;
      orbitAngle += ORBIT_SPEED;
      orbitPivot.rotation.y = orbitAngle;
      satSpin += SAT_AXIAL_SPEED;
      satGroup.rotation.y = satSpin;
      mat.uniforms.uHoverOn.value = 0.0;
      if (pointerActive) {
        raycaster.setFromCamera(pointerNDC, camera);
        const hit = raycaster.intersectObject(sphereMesh, false);
        if (hit.length) {
          hoverDir.copy(dots.worldToLocal(hit[0].point.clone())).normalize();
          hoverSmoothed.lerp(hoverDir, HOVER_LERP).normalize();
          mat.uniforms.uHoverCtr.value.copy(hoverSmoothed);
          mat.uniforms.uHoverOn.value = 1.0;
        }
      }
      renderer.render(scene, camera);
      if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const resume = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden) tick();
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      resume();
    });
    io.observe(container);
    document.addEventListener("visibilitychange", resume);

    /* keyboard: [ and ] change flicker speed, as in the original */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "[") mat.uniforms.uRate.value = Math.max(0, mat.uniforms.uRate.value - 0.1);
      if (e.key === "]") mat.uniforms.uRate.value += 0.1;
    };
    window.addEventListener("keydown", onKey);
    tick();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("keydown", onKey);
      container.removeEventListener("mousemove", onMouse);
      container.removeEventListener("touchmove", onTouch);
      [geo, mistGeo, ...satGeos, sphereMesh.geometry].forEach((g) => g.dispose());
      [mat, mistMat, satMat, sphereMesh.material].forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className={className} aria-hidden="true" />;
}
