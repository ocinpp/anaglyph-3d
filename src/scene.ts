import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cfg } from "./config.ts";
import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import { recordFrame } from "./perf.ts";

export interface SceneAPI {
  canvas: HTMLCanvasElement;
  controls: OrbitControls;
  setMode(key: AnaglyphModeKey): void;
  setAutoRotate(v: boolean): void;
  setGridVisible(v: boolean): void;
  setParticlesVisible(v: boolean): void;
  setFov(v: number): void;
  setRenderScale(v: number): void;
  resetView(): void;
}

export function initScene(canvas: HTMLCanvasElement): SceneAPI {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x06060a);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x06060a, 0.018);
  const camera = new THREE.PerspectiveCamera(
    cfg.fov,
    window.innerWidth / window.innerHeight,
    0.1,
    200,
  );
  camera.position.set(0, 4, 14);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.0;
  controls.target.set(0, 1, 0);
  controls.minDistance = 3;
  controls.maxDistance = 50;
  controls.update();

  const rtOpts: THREE.RenderTargetOptions = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: cfg.useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
  };
  const rtSize = (): [number, number] => [
    Math.max(1, Math.round(window.innerWidth * cfg.renderScale)),
    Math.max(1, Math.round(window.innerHeight * cfg.renderScale)),
  ];
  let [rtW, rtH] = rtSize();
  const leftRT = new THREE.WebGLRenderTarget(rtW, rtH, rtOpts);
  const rightRT = new THREE.WebGLRenderTarget(rtW, rtH, rtOpts);

  /* Unified Anaglyph / Cross-Eye / Parallel SBS / Over-Under Shader.
     uMode: 0 = anaglyph, 1 = crosseye, 2 = parallel SBS, 3 = over/under */
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tLeft: { value: null },
      tRight: { value: null },
      uLMat: {
        value: new THREE.Matrix3().fromArray(
          anaglyphModes["rc-dubois"].lMat as unknown as number[],
        ),
      },
      uRMat: {
        value: new THREE.Matrix3().fromArray(
          anaglyphModes["rc-dubois"].rMat as unknown as number[],
        ),
      },
      uMode: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
    fragmentShader: `
        uniform sampler2D tLeft;
        uniform sampler2D tRight;
        uniform mat3 uLMat;
        uniform mat3 uRMat;
        uniform float uMode;
        varying vec2 vUv;
        void main(){
            if (uMode < 0.5) {
                vec3 L = texture2D(tLeft, vUv).rgb;
                vec3 R = texture2D(tRight, vUv).rgb;
                vec3 c = uLMat * L + uRMat * R;
                gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
            } else if (uMode < 1.5) {
                float side = step(0.5, vUv.x);
                vec2 uv = vec2(vUv.x * 2.0 - side, vUv.y);
                gl_FragColor = mix(texture2D(tRight, uv), texture2D(tLeft, uv), side);
            } else if (uMode < 2.5) {
                float side = step(0.5, vUv.x);
                vec2 uv = vec2(vUv.x * 2.0 - side, vUv.y);
                gl_FragColor = mix(texture2D(tLeft, uv), texture2D(tRight, uv), side);
            } else {
                float side = step(0.5, vUv.y);
                vec2 uv = vec2(vUv.x, vUv.y * 2.0 - side);
                gl_FragColor = mix(texture2D(tRight, uv), texture2D(tLeft, uv), side);
            }
        }`,
    depthTest: false,
    depthWrite: false,
  });
  const compScene = new THREE.Scene();
  const compCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  compScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat));

  scene.add(new THREE.AmbientLight(0x404060, 1.2));
  const dirLight = new THREE.DirectionalLight(0xffeedd, 1.8);
  dirLight.position.set(6, 12, 8);
  scene.add(dirLight);
  const pl1 = new THREE.PointLight(0xff5533, 4, 28);
  pl1.position.set(-6, 5, 2);
  scene.add(pl1);
  const pl2 = new THREE.PointLight(0x3388ff, 4, 28);
  pl2.position.set(6, 3, -4);
  scene.add(pl2);
  const pl3 = new THREE.PointLight(0x33ff88, 2, 20);
  pl3.position.set(0, -3, 8);
  scene.add(pl3);

  const tk = new THREE.Mesh(
    new THREE.TorusKnotGeometry(2.2, 0.65, 200, 32),
    new THREE.MeshStandardMaterial({
      color: 0xeaeaea,
      metalness: 0.35,
      roughness: 0.35,
    }),
  );
  tk.position.y = 1;
  scene.add(tk);

  interface ShapeData {
    g: THREE.BufferGeometry;
    p: [number, number, number];
    c: number;
    s: number;
  }
  const shapes: THREE.Mesh[] = [];
  const sData: ShapeData[] = [
    { g: new THREE.IcosahedronGeometry(0.55, 0), p: [-4.5, 2.5, -2], c: 0xff4444, s: 0.8 },
    { g: new THREE.OctahedronGeometry(0.5, 0), p: [4.5, 1.5, 1], c: 0x44ff88, s: 1.2 },
    { g: new THREE.TetrahedronGeometry(0.65, 0), p: [-3.5, -0.5, 3], c: 0x4488ff, s: 0.6 },
    { g: new THREE.DodecahedronGeometry(0.4, 0), p: [3.5, 3.5, -3], c: 0xffaa22, s: 1.0 },
    { g: new THREE.BoxGeometry(0.75, 0.75, 0.75), p: [-5.5, 0.5, -4], c: 0xff44aa, s: 0.9 },
    { g: new THREE.SphereGeometry(0.45, 20, 20), p: [5.5, -0.5, -2], c: 0x44ffdd, s: 0.7 },
    { g: new THREE.ConeGeometry(0.35, 0.75, 6), p: [0, 4.5, 2.5], c: 0xffdd44, s: 1.1 },
    { g: new THREE.TorusGeometry(0.4, 0.14, 12, 24), p: [-2, 3.2, 4], c: 0xaa44ff, s: 0.55 },
    { g: new THREE.IcosahedronGeometry(0.28, 1), p: [1.5, 1.5, 7], c: 0xff6644, s: 1.4 },
    { g: new THREE.BoxGeometry(0.35, 0.35, 0.35), p: [-1.2, 0.8, 8], c: 0x44ff66, s: 1.2 },
    { g: new THREE.OctahedronGeometry(0.22, 0), p: [0.3, 2.2, 7.5], c: 0xffaa88, s: 1.6 },
    { g: new THREE.DodecahedronGeometry(0.8, 0), p: [8, 2, -12], c: 0x667788, s: 0.4 },
    { g: new THREE.IcosahedronGeometry(0.7, 0), p: [-9, 1, -14], c: 0x556677, s: 0.35 },
  ];
  sData.forEach((d) => {
    const m = new THREE.Mesh(
      d.g,
      new THREE.MeshStandardMaterial({
        color: d.c,
        metalness: 0.45,
        roughness: 0.3,
        emissive: d.c,
        emissiveIntensity: 0.12,
      }),
    );
    m.position.set(...d.p);
    m.userData = { speed: d.s, baseY: d.p[1] };
    scene.add(m);
    shapes.push(m);
  });

  const ringGroup: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(3.5 + i * 1.6, 0.015, 8, 80),
      new THREE.MeshBasicMaterial({
        color: 0x2a3344,
        wireframe: true,
        transparent: true,
        opacity: 0.4,
      }),
    );
    r.position.y = 1;
    r.rotation.x = Math.PI / 2 + i * 0.35;
    r.rotation.z = i * 0.55;
    scene.add(r);
    ringGroup.push(r);
  }

  const grid = new THREE.GridHelper(40, 40, 0x1a1a30, 0x10101e);
  grid.position.y = -2.5;
  scene.add(grid);

  const pCount = 2500;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  const pSiz = new Float32Array(pCount);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 70;
    pPos[i * 3 + 1] = (Math.random() - 0.5) * 45;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    pSiz[i] = Math.random() * 2.5 + 0.6;
  }
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("aSize", new THREE.BufferAttribute(pSiz, 1));
  const pMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x556688) },
      uTime: { value: 0 },
    },
    vertexShader: `attribute float aSize; uniform float uTime; varying float vAlpha; void main(){ vec3 pos=position; pos.y+=sin(uTime*.15+position.x*.3)*.3; vec4 mv=modelViewMatrix*vec4(pos,1.0); gl_PointSize=aSize*(220.0/-mv.z); gl_Position=projectionMatrix*mv; vAlpha=smoothstep(50.0,5.0,-mv.z); }`,
    fragmentShader: `uniform vec3 uColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-vec2(.5)); if(d>.5)discard; float a=smoothstep(.5,.15,d)*vAlpha*.6; gl_FragColor=vec4(uColor,a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(pGeo, pMat);
  scene.add(pts);

  const clock = new THREE.Clock();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _right = new THREE.Vector3();

  let rafHandle = 0;
  let isContextLost = false;

  function animate(): void {
    if (isContextLost) return;
    rafHandle = requestAnimationFrame(animate);
    recordFrame();
    const dt = clock.getDelta();
    const t = clock.getElapsedTime();
    controls.update();
    tk.rotation.x = t * 0.28;
    tk.rotation.y = t * 0.42;
    shapes.forEach((s, i) => {
      const ud = s.userData as { speed: number; baseY: number };
      s.rotation.x += dt * ud.speed;
      s.rotation.y += dt * ud.speed * 0.7;
      s.position.y = ud.baseY + Math.sin(t * ud.speed + i * 1.1) * 0.45;
    });
    ringGroup.forEach((r, i) => {
      r.rotation.x += dt * 0.12 * (i + 1);
      r.rotation.z += dt * 0.08 * (i + 1);
    });
    pMat.uniforms.uTime!.value = t;
    pts.rotation.y += dt * 0.015;
    pl1.position.x = Math.sin(t * 0.4) * 7;
    pl1.position.z = Math.cos(t * 0.4) * 7;
    pl2.position.x = Math.cos(t * 0.25) * 6;
    pl2.position.z = Math.sin(t * 0.25) * 6;

    _pos.copy(camera.position);
    _quat.copy(camera.quaternion);
    _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    camera.position.addScaledVector(_right, -cfg.eyeSep * 0.5);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(leftRT);
    renderer.render(scene, camera);
    camera.position.addScaledVector(_right, cfg.eyeSep);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(rightRT);
    renderer.render(scene, camera);
    camera.position.copy(_pos);
    camera.quaternion.copy(_quat);
    camera.updateMatrixWorld();

    compMat.uniforms.tLeft!.value = leftRT.texture;
    compMat.uniforms.tRight!.value = rightRT.texture;
    renderer.setRenderTarget(null);
    renderer.render(compScene, compCamera);
  }
  animate();

  window.addEventListener("resize", () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    [rtW, rtH] = rtSize();
    leftRT.setSize(rtW, rtH);
    rightRT.setSize(rtW, rtH);
  });

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    isContextLost = true;
    cancelAnimationFrame(rafHandle);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    leftRT.dispose();
    rightRT.dispose();
    [rtW, rtH] = rtSize();
    leftRT.setSize(rtW, rtH);
    rightRT.setSize(rtW, rtH);
    isContextLost = false;
    animate();
  });

  function setMode(key: AnaglyphModeKey): void {
    cfg.mode = key;
    const mode = anaglyphModes[key];
    const layout = mode.layout;
    const uModeVal =
      layout === "anaglyph"
        ? 0.0
        : layout === "crosseye"
          ? 1.0
          : layout === "parallel"
            ? 2.0
            : 3.0;
    compMat.uniforms.uMode!.value = uModeVal;
    canvas.classList.toggle(
      "split-v",
      layout === "crosseye" || layout === "parallel",
    );
    canvas.classList.toggle("split-h", layout === "ou");
    if (layout === "anaglyph" && mode.lMat && mode.rMat) {
      (compMat.uniforms.uLMat!.value as THREE.Matrix3).fromArray(
        mode.lMat as unknown as number[],
      );
      (compMat.uniforms.uRMat!.value as THREE.Matrix3).fromArray(
        mode.rMat as unknown as number[],
      );
    }
  }

  return {
    canvas,
    controls,
    setMode,
    setAutoRotate: (v) => {
      controls.autoRotate = v;
    },
    setGridVisible: (v) => {
      grid.visible = v;
    },
    setParticlesVisible: (v) => {
      pts.visible = v;
    },
    setFov: (v) => {
      camera.fov = v;
      camera.updateProjectionMatrix();
    },
    setRenderScale: (v) => {
      cfg.renderScale = v;
      [rtW, rtH] = rtSize();
      leftRT.setSize(rtW, rtH);
      rightRT.setSize(rtW, rtH);
    },
    resetView: () => {
      camera.position.set(0, 4, 14);
      controls.target.set(0, 1, 0);
      camera.fov = 65;
      camera.updateProjectionMatrix();
      controls.update();
    },
  };
}
