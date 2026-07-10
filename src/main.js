import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import "./style.css";

const TAU = Math.PI * 2;
const canvas = document.querySelector("#universe-canvas");
const loadingScreen = document.querySelector("#loading-screen");
const hud = document.querySelector("#hud");
const fallback = document.querySelector("#webgl-fallback");

const ui = {
  canvas,
  speedValue: document.querySelector("#speed-value"),
  timeSpeed: document.querySelector("#time-speed"),
  resetTime: document.querySelector("#reset-time"),
  followCore: document.querySelector("#follow-core"),
  showPaths: document.querySelector("#show-paths"),
  showNebula: document.querySelector("#show-nebula"),
  togglePlayback: document.querySelector("#toggle-playback"),
  slowDown: document.querySelector("#slow-down"),
  speedUp: document.querySelector("#speed-up"),
  resetView: document.querySelector("#reset-view"),
  bodyFocus: document.querySelector("#body-focus"),
  focusValue: document.querySelector("#focus-value"),
  epochValue: document.querySelector("#epoch-value"),
  status: document.querySelector("#system-status"),
  hoverLabel: document.querySelector("#hover-label"),
  selectionCard: document.querySelector("#selection-card"),
  selectionName: document.querySelector("#selection-name"),
  selectionMeta: document.querySelector("#selection-meta"),
  selectionOrbit: document.querySelector("#selection-orbit"),
  selectionPeriod: document.querySelector("#selection-period"),
  selectionSwatch: document.querySelector("#selection-swatch"),
  motionReadout: document.querySelector("#motion-readout"),
  presets: [...document.querySelectorAll(".preset-button")],
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const compactView = window.matchMedia("(max-width: 780px)").matches;
const quality = compactView ? "compact" : "full";
const timeBounds = { min: 0.1, max: 120 };
const state = {
  paused: reducedMotion,
  speed: reducedMotion ? 0.15 : 1,
  simulationDays: 0,
  orbitDays: 0,
  visualTime: 0,
  followCore: !reducedMotion,
  showPaths: true,
  showNebula: true,
  selectedBody: null,
  selectedLastPosition: null,
  hoveredBody: null,
  lastInteraction: performance.now(),
  focusTransition: null,
};

let renderer;
let composer;
let bloomPass;
let scene;
let camera;
let controls;
let clock;
let starfield;
let galaxy;
let blackHole;
let solarSystem;
let nebulae;
let selectableObjects = [];
let hoverDirty = false;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(100, 100);
const pointerPosition = { x: 0, y: 0 };
const pointerStart = { x: 0, y: 0 };
const tempVector = new THREE.Vector3();
const defaultCamera = new THREE.Vector3(13, 17, 68);
const defaultTarget = new THREE.Vector3(-4, 0, -7);

init();

function init() {
  try {
    createRenderer();
    createScene();
    createInterface();
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", () => clock.getDelta());
    onResize();
    window.setTimeout(revealExperience, 650);
    animate();
  } catch (error) {
    console.error("Unable to initialize Orbital", error);
    loadingScreen.hidden = true;
    fallback.hidden = false;
  }
}

function createRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x03060c, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === "compact" ? 1.15 : 1.7));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.19;
}

function createScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x03060c, 0.0015);

  camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 600);
  camera.position.copy(defaultCamera);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.enablePan = false;
  controls.minDistance = 18;
  controls.maxDistance = 115;
  controls.minPolarAngle = 0.32;
  controls.maxPolarAngle = Math.PI * 0.78;
  controls.target.copy(defaultTarget);
  controls.autoRotateSpeed = 0.095;
  controls.update();
  controls.addEventListener("start", () => {
    state.lastInteraction = performance.now();
  });

  const renderPass = new RenderPass(scene, camera);
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    quality === "compact" ? 0.62 : 0.84,
    0.48,
    0.58,
  );
  composer = new EffectComposer(renderer);
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const cosmicRoot = new THREE.Group();
  cosmicRoot.name = "Cosmic root";
  scene.add(cosmicRoot);

  nebulae = createNebulae();
  starfield = createStarfield();
  galaxy = createGalaxy();
  blackHole = createBlackHole();
  solarSystem = createSolarSystem();
  selectableObjects = [blackHole.core, ...solarSystem.bodies.map((body) => body.mesh)];

  cosmicRoot.add(nebulae.group, starfield.group, galaxy.group, blackHole.group, solarSystem.group);
  scene.add(new THREE.HemisphereLight(0x35556e, 0x0d0807, 0.28));

  clock = new THREE.Clock();
}

function revealExperience() {
  loadingScreen.classList.add("is-hidden");
  hud.hidden = false;
  loadingScreen.addEventListener("transitionend", () => loadingScreen.remove(), { once: true });
}

function createInterface() {
  canvas.addEventListener("pointermove", onPointerMove, { passive: true });
  canvas.addEventListener("pointerleave", clearHover, { passive: true });
  canvas.addEventListener("pointerdown", (event) => {
    pointerStart.x = event.clientX;
    pointerStart.y = event.clientY;
  });
  canvas.addEventListener("pointerup", (event) => {
    const travel = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    if (travel < 6 && state.hoveredBody) selectBody(state.hoveredBody);
  });

  ui.timeSpeed.addEventListener("input", (event) => setSpeed(speedFromSlider(Number(event.target.value))));
  ui.resetTime.addEventListener("click", () => {
    state.simulationDays = 0;
    state.orbitDays = 0;
    setSpeed(1);
  });
  ui.resetView.addEventListener("click", resetCamera);
  ui.followCore.addEventListener("change", (event) => {
    state.followCore = event.target.checked;
    state.lastInteraction = performance.now();
  });
  ui.showPaths.addEventListener("change", (event) => {
    state.showPaths = event.target.checked;
    solarSystem.setPathsVisible(state.showPaths);
  });
  ui.showNebula.addEventListener("change", (event) => {
    state.showNebula = event.target.checked;
    nebulae.setVisible(state.showNebula);
  });
  ui.togglePlayback.addEventListener("click", togglePlayback);
  ui.slowDown.addEventListener("click", () => setSpeed(state.speed / 1.8));
  ui.speedUp.addEventListener("click", () => setSpeed(state.speed * 1.8));
  ui.presets.forEach((button) => {
    button.addEventListener("click", () => setSpeed(Number(button.dataset.speed)));
  });
  ui.bodyFocus.addEventListener("change", (event) => {
    const body = bodyById(event.target.value);
    if (body) selectBody(body);
    else resetCamera();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space" && event.target === document.body) {
      event.preventDefault();
      togglePlayback();
    }
    if (event.key.toLowerCase() === "r") resetCamera();
  });

  ui.followCore.checked = state.followCore;
  setSpeed(state.speed);
  syncPlayback();
}

function onPointerMove(event) {
  const bounds = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  pointerPosition.x = event.clientX;
  pointerPosition.y = event.clientY;
  hoverDirty = true;
}

function checkHover() {
  if (!hoverDirty) return;
  hoverDirty = false;
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(selectableObjects, true);
  const body = intersections.length ? bodyForObject(intersections[0].object) : null;

  if (body === state.hoveredBody) return;
  state.hoveredBody = body;
  if (body) {
    canvas.style.cursor = "pointer";
    ui.hoverLabel.textContent = body.name;
    ui.hoverLabel.style.left = `${pointerPosition.x}px`;
    ui.hoverLabel.style.top = `${pointerPosition.y}px`;
    ui.hoverLabel.hidden = false;
  } else {
    canvas.style.cursor = "grab";
    ui.hoverLabel.hidden = true;
  }
}

function clearHover() {
  state.hoveredBody = null;
  ui.hoverLabel.hidden = true;
  canvas.style.cursor = "grab";
}

function bodyForObject(object) {
  let current = object;
  while (current) {
    if (current.userData.body) return current.userData.body;
    current = current.parent;
  }
  return null;
}

function selectBody(body) {
  state.selectedBody = body;
  updateSelectionCard(body);
  state.lastInteraction = performance.now();

  const target = body.mesh.getWorldPosition(new THREE.Vector3());
  state.selectedLastPosition = target.clone();
  const distance = body.focusDistance || 14;
  const endCamera = target.clone().add(new THREE.Vector3(distance * 0.9, distance * 0.52, distance));
  state.focusTransition = {
    elapsed: 0,
    duration: 1.15,
    startPosition: camera.position.clone(),
    endPosition: endCamera,
    startTarget: controls.target.clone(),
    endTarget: target,
  };
}

function updateSelectionCard(body) {
  ui.selectionCard.hidden = false;
  ui.selectionName.textContent = body.name;
  ui.selectionMeta.textContent = body.description;
  ui.selectionOrbit.textContent = body.orbitText;
  ui.selectionPeriod.textContent = body.periodText;
  ui.selectionSwatch.style.background = body.cssColor;
  ui.selectionSwatch.style.boxShadow = `inset -8px -4px 0 rgba(3, 6, 12, 0.38), 0 0 16px ${body.glowColor}`;
  ui.focusValue.textContent = body.name;
  ui.bodyFocus.value = body.id;
}

function resetCamera() {
  state.selectedBody = null;
  state.selectedLastPosition = null;
  state.focusTransition = {
    elapsed: 0,
    duration: 1.2,
    startPosition: camera.position.clone(),
    endPosition: defaultCamera.clone(),
    startTarget: controls.target.clone(),
    endTarget: defaultTarget.clone(),
  };
  ui.selectionCard.hidden = true;
  ui.focusValue.textContent = "Asteron core";
  ui.bodyFocus.value = "overview";
  state.lastInteraction = performance.now();
}

function updateCameraTransition(delta) {
  if (!state.focusTransition) return;
  const transition = state.focusTransition;
  transition.elapsed += delta;
  const progress = Math.min(transition.elapsed / transition.duration, 1);
  const eased = 1 - Math.pow(1 - progress, 4);
  camera.position.lerpVectors(transition.startPosition, transition.endPosition, eased);
  controls.target.lerpVectors(transition.startTarget, transition.endTarget, eased);
  if (progress >= 1) state.focusTransition = null;
}

function togglePlayback() {
  state.paused = !state.paused;
  syncPlayback();
}

function syncPlayback() {
  ui.togglePlayback.textContent = state.paused ? "Resume" : "Pause";
  ui.togglePlayback.setAttribute("aria-pressed", String(state.paused));
  ui.status.innerHTML = `<span></span> ${state.paused ? "time paused" : "local volume"}`;
}

function setSpeed(nextSpeed) {
  state.speed = THREE.MathUtils.clamp(nextSpeed, timeBounds.min, timeBounds.max);
  const sliderValue = speedToSlider(state.speed);
  ui.timeSpeed.value = sliderValue;
  ui.timeSpeed.style.setProperty("--range-progress", `${sliderValue}%`);
  ui.speedValue.textContent = formatSpeed(state.speed);
  ui.timeSpeed.setAttribute("aria-valuetext", `${formatSpeed(state.speed)} time flow`);
  ui.presets.forEach((button) => {
    button.classList.toggle("is-active", Math.abs(Number(button.dataset.speed) - state.speed) < 0.001);
  });
}

function speedFromSlider(value) {
  return timeBounds.min * Math.pow(timeBounds.max / timeBounds.min, value / 100);
}

function speedToSlider(speed) {
  return (Math.log(speed / timeBounds.min) / Math.log(timeBounds.max / timeBounds.min)) * 100;
}

function formatSpeed(speed) {
  if (speed >= 10) return `${Math.round(speed)}×`;
  if (speed >= 1) return `${speed.toFixed(1)}×`;
  return `${speed.toFixed(2)}×`;
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (document.hidden) return;

  if (!state.paused) {
    state.simulationDays += delta * state.speed * 1.15;
    state.orbitDays += delta * cinematicOrbitRate(state.speed) * 1.15;
    state.visualTime += delta * (0.18 + Math.log2(state.speed + 1) * 0.115);
  }

  const visualTime = state.visualTime;
  galaxy.update(visualTime);
  blackHole.update(visualTime);
  solarSystem.update(state.orbitDays, visualTime);
  starfield.update(visualTime);
  nebulae.update(visualTime);
  updateCameraTransition(delta);
  followSelectedBody();

  const quietPeriod = performance.now() - state.lastInteraction > 3500;
  controls.autoRotate = state.followCore && !state.focusTransition && quietPeriod && !reducedMotion;
  if (state.followCore && !state.selectedBody && !state.focusTransition && quietPeriod) {
    controls.target.lerp(defaultTarget, 0.008);
  }
  controls.update(delta);
  checkHover();

  ui.epochValue.textContent = (2484.02 + state.simulationDays / 365.25).toFixed(2);
  ui.motionReadout.textContent = state.paused ? "Temporal field paused" : `Orbiting ${solarSystem.bodies.length} worlds`;
  composer.render();
}

function followSelectedBody() {
  if (!state.selectedBody || state.focusTransition) return;
  const currentPosition = state.selectedBody.mesh.getWorldPosition(new THREE.Vector3());
  if (state.selectedLastPosition) {
    const displacement = currentPosition.clone().sub(state.selectedLastPosition);
    camera.position.add(displacement);
    controls.target.add(displacement);
  }
  state.selectedLastPosition = currentPosition;
}

function onResize() {
  if (!renderer || !camera) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, width < 780 ? 1.15 : 1.7);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function cinematicOrbitRate(speed) {
  return Math.min(8.5, 0.7 + Math.log2(speed + 1) * 1.18);
}

function bodyById(id) {
  if (id === "core") return blackHole.core.userData.body;
  return solarSystem.bodies.find((body) => body.id === id) || null;
}

function createStarfield() {
  const group = new THREE.Group();
  const starSprite = createRadialTexture();
  const inner = createStarLayer(quality === "compact" ? 4200 : 8800, 170, 0.46, starSprite, 913);
  const distant = createStarLayer(quality === "compact" ? 7200 : 15500, 280, 0.25, starSprite, 1741);
  group.add(distant.points, inner.points);
  group.position.set(0, 0, -48);

  return {
    group,
    update(time) {
      inner.points.rotation.y = time * 0.0027;
      inner.points.rotation.x = Math.sin(time * 0.018) * 0.018;
      distant.points.rotation.y = -time * 0.0009;
      distant.material.opacity = 0.45 + Math.sin(time * 0.19) * 0.025;
    },
  };
}

function createStarLayer(count, radius, opacity, map, seed) {
  const random = createRandom(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < count; i += 1) {
    const radiusOffset = radius * (0.38 + random() * 0.72);
    const theta = random() * TAU;
    const phi = Math.acos(2 * random() - 1);
    const sinPhi = Math.sin(phi);
    const index = i * 3;
    positions[index] = radiusOffset * sinPhi * Math.cos(theta);
    positions[index + 1] = radiusOffset * Math.cos(phi) * 0.75;
    positions[index + 2] = radiusOffset * sinPhi * Math.sin(theta);
    const temperature = random();
    color.setHSL(temperature > 0.85 ? 0.09 : 0.54 + random() * 0.1, 0.42, 0.65 + random() * 0.28);
    colors[index] = color.r;
    colors[index + 1] = color.g;
    colors[index + 2] = color.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.34,
    map,
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  return { points: new THREE.Points(geometry, material), material };
}

function createGalaxy() {
  const count = quality === "compact" ? 10500 : 23500;
  const random = createRandom(3027);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const color = new THREE.Color();

  for (let i = 0; i < count; i += 1) {
    const index = i * 3;
    const arm = i % 4;
    const radius = 2.6 + Math.pow(random(), 0.53) * 62;
    const spread = gaussian(random) * (0.3 + radius * 0.035);
    const angle = arm * (TAU / 4) + radius * 0.22 + spread;
    positions[index] = Math.cos(angle) * radius + gaussian(random) * 0.35;
    positions[index + 1] = gaussian(random) * (0.14 + Math.max(0.2, 3.4 - radius * 0.045));
    positions[index + 2] = Math.sin(angle) * radius + gaussian(random) * 0.35;
    const warmth = Math.max(0, 1 - radius / 55);
    color.setHSL(0.55 - warmth * 0.42 + random() * 0.025, 0.45 + warmth * 0.2, 0.48 + warmth * 0.3);
    colors[index] = color.r;
    colors[index + 1] = color.g;
    colors[index + 2] = color.b;
    sizes[i] = 0.34 + random() * (warmth > 0.7 ? 1.1 : 0.72);
    speeds[i] = 0.085 / Math.sqrt(radius + 0.9);
    phases[i] = random() * TAU;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      attribute float aSize;
      attribute float aSpeed;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vPulse;
      void main() {
        float angle = uTime * aSpeed;
        float c = cos(angle);
        float s = sin(angle);
        vec3 p = position;
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (176.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
        vColor = color;
        vPulse = 0.76 + 0.24 * sin(uTime * 0.42 + aPhase);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vPulse;
      void main() {
        float distanceToCenter = length(gl_PointCoord - 0.5);
        float alpha = smoothstep(0.52, 0.05, distanceToCenter) * vPulse;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor * 1.16, alpha * 0.8);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });

  const points = new THREE.Points(geometry, material);
  const group = new THREE.Group();
  group.position.set(0.5, 1.8, -34);
  group.rotation.set(-0.8, 0.27, 0.45);
  group.scale.setScalar(1.18);
  group.add(points);

  return {
    group,
    update(time) {
      material.uniforms.uTime.value = time;
      group.rotation.z = 0.45 + Math.sin(time * 0.03) * 0.025;
    },
  };
}

function createBlackHole() {
  const group = new THREE.Group();
  group.position.set(0.5, 1.5, -12);

  const disk = createAccretionDisk();
  disk.group.rotation.set(-0.16, 0.18, -0.12);
  group.add(disk.group);

  const corona = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createRadialTexture(),
      color: 0xffa653,
      transparent: true,
      opacity: 0.43,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  corona.scale.set(24, 24, 1);
  corona.position.set(0, 0, -0.8);
  group.add(corona);

  const horizon = new THREE.Mesh(
    new THREE.SphereGeometry(4.9, 64, 64),
    new THREE.MeshBasicMaterial({ color: 0x010103 }),
  );
  horizon.name = "Event horizon";
  group.add(horizon);

  const lensRing = new THREE.Mesh(
    new THREE.TorusGeometry(5.35, 0.065, 8, 160),
    new THREE.MeshBasicMaterial({
      color: 0xffd7a4,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  lensRing.rotation.set(Math.PI / 2, 0.18, 0.04);
  group.add(lensRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.3, 0.035, 6, 130),
    new THREE.MeshBasicMaterial({
      color: 0x7ee5ed,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  innerRing.rotation.set(Math.PI / 2, -0.2, 0.12);
  group.add(innerRing);

  const core = horizon;
  const body = {
    id: "core",
    name: "Asteron core",
    description: "Supermassive black hole and accretion field",
    orbitText: "Event horizon 9.8 au",
    periodText: "Spin 0.67 c",
    cssColor: "#12070a",
    glowColor: "rgba(255, 172, 90, 0.7)",
    focusDistance: 26,
    mesh: core,
  };
  core.userData.body = body;

  return {
    group,
    core,
    update(time) {
      disk.update(time);
      lensRing.rotation.z = time * 0.018;
      innerRing.rotation.z = -time * 0.031;
      corona.material.opacity = 0.39 + Math.sin(time * 0.42) * 0.045;
    },
  };
}

function createAccretionDisk() {
  const count = quality === "compact" ? 6500 : 13000;
  const random = createRandom(8011);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const color = new THREE.Color();

  for (let i = 0; i < count; i += 1) {
    const index = i * 3;
    const curve = Math.pow(random(), 1.8);
    const radius = 5.45 + curve * 15.2;
    const swirl = radius * 0.56;
    const angle = random() * TAU + swirl + gaussian(random) * 0.18;
    const asymmetry = 1 + Math.sin(angle * 2.1 + radius) * 0.11;
    positions[index] = Math.cos(angle) * radius * asymmetry;
    positions[index + 1] = gaussian(random) * (0.08 + radius * 0.012);
    positions[index + 2] = Math.sin(angle) * radius;
    const heat = 1 - curve;
    color.setHSL(0.07 + (1 - heat) * 0.045, 0.82, 0.34 + heat * 0.3);
    colors[index] = color.r;
    colors[index + 1] = color.g;
    colors[index + 2] = color.b;
    sizes[i] = 0.5 + heat * 1.34 + random() * 0.3;
    speeds[i] = 0.19 / Math.pow(radius, 0.64);
    phases[i] = random() * TAU;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      attribute float aSize;
      attribute float aSpeed;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vFlicker;
      void main() {
        vec3 p = position;
        float a = uTime * aSpeed;
        float c = cos(a);
        float s = sin(a);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (240.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
        vColor = color;
        vFlicker = 0.75 + 0.25 * sin(uTime * 2.6 + aPhase);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vFlicker;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float alpha = smoothstep(0.52, 0.02, d) * vFlicker;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor * 1.15, alpha * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
  const points = new THREE.Points(geometry, material);
  const group = new THREE.Group();
  group.add(points);

  const streamMaterial = new THREE.LineBasicMaterial({
    color: 0xffbd78,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let stream = 0; stream < 10; stream += 1) {
    const radius = 7 + stream * 1.2;
    const pointsForStream = [];
    for (let step = 0; step <= 88; step += 1) {
      const angle = (step / 88) * TAU + stream * 0.28 + radius * 0.54;
      pointsForStream.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pointsForStream), streamMaterial.clone());
    line.rotation.y = stream * 0.01;
    group.add(line);
  }

  return {
    group,
    update(time) {
      material.uniforms.uTime.value = time;
      group.rotation.y = time * 0.035;
    },
  };
}

function createSolarSystem() {
  const group = new THREE.Group();
  group.position.set(-17, -4.5, 6);
  group.rotation.set(0.2, -0.42, 0.08);

  const starCore = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 36, 36),
    new THREE.MeshBasicMaterial({ color: 0xffd39c }),
  );
  const starGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createRadialTexture(),
      color: 0xffa45e,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  starGlow.scale.set(8, 8, 1);
  group.add(starGlow, starCore);
  group.add(new THREE.PointLight(0xffa35e, 34, 38, 2));

  const definitions = [
    {
      id: "aurelia",
      name: "Aurelia",
      description: "Volcanic terrestrial world",
      orbitText: "Orbit 4.9 d",
      periodText: "Year 0.01 y",
      semiMajor: 3.7,
      eccentricity: 0.11,
      inclination: 0.21,
      node: 0.34,
      phase: 0.6,
      angularVelocity: 1.27,
      radius: 0.42,
      color: 0xdf653f,
      cssColor: "#d86c42",
      glowColor: "rgba(237, 123, 65, 0.64)",
      roughness: 0.88,
      metalness: 0.03,
      spin: 3.1,
    },
    {
      id: "neris",
      name: "Neris",
      description: "Cyan ice ocean world",
      orbitText: "Orbit 8.6 d",
      periodText: "Year 0.02 y",
      semiMajor: 6.15,
      eccentricity: 0.06,
      inclination: -0.1,
      node: 1.52,
      phase: 2.4,
      angularVelocity: 0.73,
      radius: 0.7,
      color: 0x55bfd6,
      cssColor: "#63bfd1",
      glowColor: "rgba(104, 214, 232, 0.61)",
      roughness: 0.42,
      metalness: 0.15,
      spin: 2.1,
      atmosphere: true,
    },
    {
      id: "vesper",
      name: "Vesper",
      description: "Cloud-shrouded silicate planet",
      orbitText: "Orbit 12.6 d",
      periodText: "Year 0.03 y",
      semiMajor: 8.8,
      eccentricity: 0.16,
      inclination: 0.29,
      node: 2.22,
      phase: 3.9,
      angularVelocity: 0.5,
      radius: 0.82,
      color: 0xb79a7b,
      cssColor: "#b6a184",
      glowColor: "rgba(219, 191, 142, 0.45)",
      roughness: 0.69,
      metalness: 0.05,
      spin: 1.4,
      atmosphere: true,
    },
    {
      id: "caldera",
      name: "Caldera",
      description: "Banded gas giant with mineral storms",
      orbitText: "Orbit 20.3 d",
      periodText: "Year 0.06 y",
      semiMajor: 12.1,
      eccentricity: 0.08,
      inclination: -0.22,
      node: 0.85,
      phase: 5.4,
      angularVelocity: 0.31,
      radius: 1.3,
      color: 0xa67c5a,
      cssColor: "#b68d5d",
      glowColor: "rgba(234, 167, 89, 0.5)",
      roughness: 0.62,
      metalness: 0,
      spin: 0.82,
      rings: true,
    },
    {
      id: "orrery",
      name: "Orrery",
      description: "Distant blue sub-Neptune",
      orbitText: "Orbit 29.9 d",
      periodText: "Year 0.08 y",
      semiMajor: 15.5,
      eccentricity: 0.2,
      inclination: 0.15,
      node: 2.98,
      phase: 1.2,
      angularVelocity: 0.21,
      radius: 1.06,
      color: 0x336d9e,
      cssColor: "#4c85b2",
      glowColor: "rgba(90, 157, 218, 0.46)",
      roughness: 0.46,
      metalness: 0.15,
      spin: 0.56,
      atmosphere: true,
    },
  ];

  const bodies = definitions.map((definition) => createPlanet(definition, group));
  bodies.forEach((body) => {
    body.orbitLine = createOrbitLine(body);
    group.add(body.orbitLine);
  });

  return {
    group,
    bodies,
    update(simulationDays, visualTime) {
      starCore.rotation.y = visualTime * 0.18;
      starGlow.material.opacity = 0.47 + Math.sin(visualTime * 1.15) * 0.05;
      bodies.forEach((body) => {
        orbitalPosition(body, body.phase + simulationDays * body.angularVelocity, tempVector);
        body.mesh.position.copy(tempVector);
        body.mesh.rotation.y = visualTime * body.spin;
        if (body.cloudLayer) body.cloudLayer.rotation.y = -visualTime * (body.spin * 0.68);
      });
    },
    setPathsVisible(visible) {
      bodies.forEach((body) => {
        body.orbitLine.visible = visible;
      });
    },
  };
}

function createPlanet(definition, parent) {
  const mesh = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(definition.radius, 32, 32),
    new THREE.MeshStandardMaterial({
      color: definition.color,
      roughness: definition.roughness,
      metalness: definition.metalness,
      emissive: new THREE.Color(definition.color).multiplyScalar(0.055),
      emissiveIntensity: 0.4,
    }),
  );
  mesh.add(surface);

  let cloudLayer;
  if (definition.atmosphere) {
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(definition.radius * 1.08, 28, 28),
      new THREE.MeshBasicMaterial({
        color: definition.color,
        transparent: true,
        opacity: 0.12,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.add(atmosphere);
    cloudLayer = atmosphere;
  }

  if (definition.rings) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(definition.radius * 1.5, definition.radius * 2.35, 96),
      new THREE.MeshBasicMaterial({
        color: 0xd9ae72,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 2 + 0.34;
    mesh.add(ring);
  }

  const body = {
    ...definition,
    mesh,
    cloudLayer,
    focusDistance: Math.max(10, definition.radius * 12 + 6),
  };
  mesh.name = definition.name;
  mesh.userData.body = body;
  parent.add(mesh);
  return body;
}

function createOrbitLine(body) {
  const points = [];
  for (let step = 0; step <= 180; step += 1) {
    orbitalPosition(body, (step / 180) * TAU, tempVector);
    points.push(tempVector.clone());
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x68c4ce,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Line(geometry, material);
}

function orbitalPosition(body, meanAnomaly, output) {
  const eccentricity = body.eccentricity;
  let eccentricAnomaly = meanAnomaly % TAU;
  for (let iteration = 0; iteration < 5; iteration += 1) {
    eccentricAnomaly -=
      (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly) /
      (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  const x = body.semiMajor * (Math.cos(eccentricAnomaly) - eccentricity);
  const z = body.semiMajor * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly);
  output.set(x, 0, z);
  output.applyEuler(new THREE.Euler(body.inclination, body.node, 0, "YXZ"));
  return output;
}

function createNebulae() {
  const group = new THREE.Group();
  const texture = createNebulaTexture();
  const definitions = [
    { position: [-42, 7, -58], scale: [54, 32], color: 0x175d72, opacity: 0.2, rotation: 0.1 },
    { position: [27, 11, -55], scale: [58, 32], color: 0x26567a, opacity: 0.18, rotation: -0.38 },
    { position: [2, -16, -50], scale: [48, 25], color: 0x825037, opacity: 0.12, rotation: 0.75 },
    { position: [-8, 20, -72], scale: [56, 28], color: 0x225773, opacity: 0.13, rotation: 1.45 },
  ];
  const clouds = definitions.map((definition) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        color: definition.color,
        transparent: true,
        opacity: definition.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.position.fromArray(definition.position);
    sprite.scale.set(definition.scale[0], definition.scale[1], 1);
    sprite.material.rotation = definition.rotation;
    group.add(sprite);
    return sprite;
  });

  return {
    group,
    setVisible(visible) {
      group.visible = visible;
    },
    update(time) {
      clouds.forEach((cloud, index) => {
        cloud.material.rotation = definitions[index].rotation + Math.sin(time * 0.03 + index) * 0.012;
        cloud.material.opacity = definitions[index].opacity + Math.sin(time * 0.11 + index) * 0.012;
      });
    },
  };
}

function createRadialTexture() {
  const size = 128;
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;
  const context = textureCanvas.getContext("2d");
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.15, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.43, "rgba(255,255,255,0.26)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createNebulaTexture() {
  const size = 512;
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;
  const context = textureCanvas.getContext("2d");
  const random = createRandom(712);
  context.clearRect(0, 0, size, size);
  for (let i = 0; i < 48; i += 1) {
    const x = size * (0.18 + random() * 0.64);
    const y = size * (0.2 + random() * 0.6);
    const radius = size * (0.08 + random() * 0.22);
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, "rgba(255,255,255,0.12)");
    gradient.addColorStop(0.38, "rgba(255,255,255,0.045)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), Number.EPSILON);
  const v = Math.max(random(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v) * 0.5;
}
