/**
 * 3D 奇幻互動聖誕樹核心主程式
 * 使用 Three.js + OrbitControls + UnrealBloomPass
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { audioEngine } from './audio.js';
import { initMascot, resetMascotPosition } from './mascot.js';
import { initCaptureStudio } from './capture.js';
import { createHostRealtime, createParticipantRealtime } from './realtime.js';
import {
  initHostRoomUI,
  initParticipantUI,
  getOrCreateHostRoomId,
  saveHostRoomId
} from './room-ui.js';

// ========================================================
// 狀態設定與主題色盤
// ========================================================
const THEMES = {
  classic: {
    name: '暖金經典',
    bgHex: 0x050b18,
    fogHex: 0x050b18,
    lights: [0xffd166, 0xff4d6d, 0xfff3b0, 0x2ec4b6, 0xff9f1c],
    treeColors: [0x0b3d24, 0x0e4d2e, 0x125e38, 0x166e42, 0x1b7f4d, 0x208f58, 0x27a163],
    starColor: 0xffd166,
    bloomStrength: 0.72
  },
  neon: {
    name: '賽博霓虹',
    bgHex: 0x070417,
    fogHex: 0x070417,
    lights: [0xff007f, 0x00f5d4, 0x9b5de5, 0x00bbf9, 0xfee440],
    treeColors: [0x0c1b33, 0x102542, 0x153055, 0x1a3b68, 0x1f477b, 0x24538f, 0x2b62a6],
    starColor: 0x00f5d4,
    bloomStrength: 1.05
  },
  aurora: {
    name: '冰雪極光',
    bgHex: 0x041220,
    fogHex: 0x041220,
    lights: [0x72efdd, 0x64dfdf, 0x80ffdb, 0xcaf0f8, 0x48bfe3],
    treeColors: [0x0f3b4a, 0x144b5c, 0x195c70, 0x206e85, 0x29829c, 0x3596b3, 0x48acc9],
    starColor: 0xcaf0f8,
    bloomStrength: 0.85
  },
  candy: {
    name: '夢幻粉彩',
    bgHex: 0x14081c,
    fogHex: 0x14081c,
    lights: [0xff8fab, 0xffd6e0, 0xbde0fe, 0xffd166, 0xc8b6ff],
    treeColors: [0x264653, 0x2a5763, 0x2f6873, 0x387a84, 0x458d96, 0x56a1a8, 0x6cb5bc],
    starColor: 0xffb3c6,
    bloomStrength: 0.82
  }
};

const GIFT_BLESSINGS = [
  {
    icon: 'fa-solid fa-crown',
    title: '好運降臨禮物盒',
    content: '祝你新的一年靈感滿滿、事業與學業一路開掛，每天都有值得微笑的小確幸！'
  },
  {
    icon: 'fa-solid fa-heart',
    title: '暖心陪伴禮物盒',
    content: '願寒冷的冬天裡，總有溫暖的燈火與珍愛的人陪伴在你身旁，聖誕快樂！'
  },
  {
    icon: 'fa-solid fa-coins',
    title: '財富豐收禮物盒',
    content: '快樂鯉魚秋老虎加持！願你財源滾滾、荷包滿滿，所有努力都開花結果！'
  },
  {
    icon: 'fa-solid fa-plane-departure',
    title: '自由冒險禮物盒',
    content: '願你擁有說走就走的勇氣與健康體魄，遇見更多意想不到的美麗風景！'
  },
  {
    icon: 'fa-solid fa-mug-hot',
    title: '愜意療癒禮物盒',
    content: '記得好好休息、喝杯熱可可！慢下腳步也能走出最棒的節奏，平安喜樂！'
  },
  {
    icon: 'fa-solid fa-wand-magic-sparkles',
    title: '夢想成真禮物盒',
    content: '你默默許下的每一個心願，星光都聽見了！奇蹟正在路上向你奔來！'
  }
];

const DEFAULT_TEXT_FIREWORKS = [
  { id: 'fw-1', text: '聖誕快樂', color: '#ff6b8b', selected: true, isCustom: false },
  { id: 'fw-2', text: 'Merry Xmas', color: '#ffe066', selected: true, isCustom: false },
  { id: 'fw-3', text: '心想事成', color: '#00f5d4', selected: false, isCustom: false },
  { id: 'fw-4', text: '好運爆棚', color: '#ffb74d', selected: false, isCustom: false },
  { id: 'fw-5', text: '平安喜樂', color: '#80ffdb', selected: false, isCustom: false },
  { id: 'fw-6', text: '快樂鯉魚秋老虎', color: '#e0aaff', selected: true, isCustom: false }
];

const state = {
  selectedOrnament: 'bauble',
  selectedWishTheme: 'gold',
  theme: 'classic',
  lightMode: 'twinkle',
  snowLevel: 1, // 0: 關閉, 1: 浪漫, 2: 暴雪
  santaEnabled: true,
  autoRotate: true,
  autoTextFireworks: false,
  starMagicTime: 0,
  placedOrnaments: [],
  wishTags: [],
  snowmen: [],
  wishes: [],
  showWishNames: true,
  textFireworkPresets: DEFAULT_TEXT_FIREWORKS.map((item) => ({ ...item }))
};

function notifyWishesChanged() {
  window.__updateRealtimeStats?.();
  window.__broadcastRealtimeSync?.();
}

let autoFwTimer = null;
let autoFwPlayCursor = 0;

const WISH_TAG_THEMES = {
  gold: { bg1: '#fff3c4', bg2: '#f4c553', border: '#ffe58f', text: '#4a2c00', glow: 0xffd166 },
  red: { bg1: '#ffccd5', bg2: '#c9184a', border: '#ffd166', text: '#ffffff', glow: 0xff4d6d },
  cyan: { bg1: '#caf0f8', bg2: '#0077b6', border: '#72efdd', text: '#ffffff', glow: 0x00f5d4 },
  pink: { bg1: '#ffe5ec', bg2: '#ff758f', border: '#fff0f3', text: '#590d22', glow: 0xff8fab }
};

// Three.js 核心變數
let scene, camera, renderer, composer, bloomPass, controls;
let treeGroup, foliageMeshes = [], fairyLights = [], topStarGroup, topStarLight;
let giftBoxes = [];
let snowPoints, snowVelocities;
let starfieldPoints;
let fireworks = [];
let textFireworks = [];
let magicBursts = [];
let santaSleighGroup = null;
let reindeerList = [];
let santaArms = [];
let santaOrbitAngle = 0;
let santaTrailAccum = 0;
let studioController = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clock = new THREE.Clock();

let pointerDownPos = { x: 0, y: 0 };
let toastTimer = null;

// ========================================================
// 工具函式：產生圓形發光粒子貼圖
// ========================================================
function createGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.8)');
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

const glowTexture = createGlowTexture();

/** 顯示頂部即時提示訊息 */
function showToast(message) {
  const toast = document.getElementById('toast-message');
  const textEl = document.getElementById('toast-text');
  if (!toast || !textEl) return;

  textEl.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3200);
}

/** 更新裝飾品數量顯示 */
function updateOrnamentCount() {
  const el = document.getElementById('ornament-count');
  if (el) {
    el.textContent = `${state.placedOrnaments.length} 個`;
  }
}

// ========================================================
// 初始化 Three.js 場景
// ========================================================
function initScene() {
  const container = document.getElementById('canvas-container');
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(THEMES.classic.bgHex);
  scene.fog = new THREE.FogExp2(THEMES.classic.fogHex, 0.022);

  camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 160);
  camera.position.set(0, 5.4, 15.2);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true // 讓拍照截圖功能可直接擷取畫面
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // 後處理輝光（UnrealBloomPass）
  composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    THEMES.classic.bloomStrength * 0.72,
    0.45,
    0.45
  );
  composer.addPass(bloomPass);

  // 軌道控制器（360 度旋轉、平移與自由縮放）
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.target.set(0, 4.0, 0);
  controls.minDistance = 4.5;
  controls.maxDistance = 36;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.minPolarAngle = Math.PI * 0.08;
  controls.autoRotate = state.autoRotate;
  controls.autoRotateSpeed = 0.7;

  // 環境與主光源
  const ambientLight = new THREE.AmbientLight(0x88aadd, 0.65);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xfff5e0, 1.35);
  dirLight.position.set(8, 14, 10);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x4ea8de, 0.7);
  rimLight.position.set(-9, 8, -8);
  scene.add(rimLight);

  // 建立場景元素
  buildGround();
  buildStarfield();
  buildChristmasTree();
  buildGiftBoxes();
  buildSnow();
  buildSantaSleigh();

  // 預先佈置精緻初始裝飾
  autoDecorateTree(22, true);

  // 綁定畫布互動與視窗縮放事件
  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
  renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
  window.addEventListener('resize', onWindowResize);
}

// ========================================================
// 建構雪地基座與遠景星空
// ========================================================
function buildGround() {
  // 雪地圓丘
  const groundGeo = new THREE.CircleGeometry(18, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xdbeeff,
    roughness: 0.85,
    metalness: 0.05
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  // 樹底微微隆起的雪堆
  const moundGeo = new THREE.SphereGeometry(4.2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  moundGeo.scale(1, 0.14, 1);
  const moundMat = new THREE.MeshStandardMaterial({
    color: 0xeef7ff,
    roughness: 0.9,
    metalness: 0.02
  });
  const mound = new THREE.Mesh(moundGeo, moundMat);
  mound.position.y = -0.02;
  mound.receiveShadow = true;
  scene.add(mound);

  // 發光地面光環
  const ringGeo = new THREE.RingGeometry(3.75, 3.92, 64);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x00f5d4,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  scene.add(ring);
}

function buildStarfield() {
  const count = 600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const r = 28 + Math.random() * 45;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.48;

    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) + 4;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const c = new THREE.Color().setHSL(0.55 + Math.random() * 0.15, 0.5, 0.8 + Math.random() * 0.2);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.42,
    map: glowTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  starfieldPoints = new THREE.Points(geo, mat);
  scene.add(starfieldPoints);
}

// ========================================================
// 建構多層次 3D 聖誕樹 + 螺旋燈串 + 樹頂發光大星
// ========================================================
function buildChristmasTree() {
  treeGroup = new THREE.Group();
  scene.add(treeGroup);

  // 樹幹
  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.62, 1.5, 16);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4a2c18,
    roughness: 0.92
  });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.75;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  treeGroup.add(trunk);

  // 7 層立體聖誕樹枝葉
  const tiers = [
    { y: 1.9, radius: 2.85, height: 2.1 },
    { y: 2.9, radius: 2.45, height: 2.0 },
    { y: 3.85, radius: 2.05, height: 1.9 },
    { y: 4.75, radius: 1.65, height: 1.75 },
    { y: 5.55, radius: 1.28, height: 1.55 },
    { y: 6.25, radius: 0.92, height: 1.35 },
    { y: 6.9, radius: 0.56, height: 1.15 }
  ];

  const theme = THEMES[state.theme];
  tiers.forEach((tier, idx) => {
    const geo = new THREE.ConeGeometry(tier.radius, tier.height, 14, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: theme.treeColors[idx],
      roughness: 0.72,
      metalness: 0.08,
      flatShading: true
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = tier.y;
    mesh.rotation.y = idx * 0.42;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { isTreeFoliage: true, tierIndex: idx };
    treeGroup.add(mesh);
    foliageMeshes.push(mesh);
  });

  // 螺旋發光燈串（155 顆燈泡）
  buildFairyLights();

  // 樹頂發光大星星
  buildTopStar();
}

function buildFairyLights() {
  const bulbCount = 155;
  const bulbGeo = new THREE.SphereGeometry(0.075, 10, 10);
  const palette = THEMES[state.theme].lights;

  for (let i = 0; i < bulbCount; i++) {
    const t = i / (bulbCount - 1); // 0(底部) -> 1(頂部)
    const y = 1.15 + t * 5.95;
    const maxR = THREE.MathUtils.lerp(2.72, 0.25, Math.pow(t, 0.95));
    const angle = t * Math.PI * 13.5;

    const x = Math.cos(angle) * (maxR + 0.06);
    const z = Math.sin(angle) * (maxR + 0.06);

    const baseColor = new THREE.Color(palette[i % palette.length]);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 1.6,
      roughness: 0.2
    });

    const bulb = new THREE.Mesh(bulbGeo, mat);
    bulb.position.set(x, y, z);
    bulb.userData = {
      t,
      phase: Math.random() * Math.PI * 2,
      colorIndex: i % palette.length
    };
    treeGroup.add(bulb);
    fairyLights.push(bulb);
  }
}

function createStarShape(outerRadius, innerRadius, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildTopStar() {
  topStarGroup = new THREE.Group();
  topStarGroup.position.set(0, 7.72, 0);

  const starShape = createStarShape(0.56, 0.24, 5);
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  starGeo.center();

  const starMat = new THREE.MeshStandardMaterial({
    color: THEMES[state.theme].starColor,
    emissive: THEMES[state.theme].starColor,
    emissiveIntensity: 0.85,
    metalness: 0.65,
    roughness: 0.22
  });

  const starMesh = new THREE.Mesh(starGeo, starMat);
  starMesh.userData = { isTopStar: true };
  topStarGroup.add(starMesh);

  // 星星外圍柔和光暈精靈（適度克制避免過曝遮擋上方文字煙火）
  const haloMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: THEMES[state.theme].starColor,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(1.25, 1.25, 1);
  halo.userData = { isTopStar: true };
  topStarGroup.add(halo);

  // 樹頂點光源
  topStarLight = new THREE.PointLight(THEMES[state.theme].starColor, 2.0, 9);
  topStarGroup.add(topStarLight);

  treeGroup.add(topStarGroup);
}

// ========================================================
// 建構樹底 3D 互動禮物盒
// ========================================================
function buildGiftBoxes() {
  const configs = [
    { x: 2.2, z: 1.5, w: 0.95, h: 0.78, d: 0.95, boxColor: 0xe63946, ribbonColor: 0xffd166, rot: 0.3 },
    { x: -2.1, z: 1.65, w: 0.85, h: 0.95, d: 0.85, boxColor: 0x457b9d, ribbonColor: 0xf1faee, rot: -0.45 },
    { x: 0.6, z: 2.55, w: 1.05, h: 0.68, d: 0.82, boxColor: 0x2a9d8f, ribbonColor: 0xff4d6d, rot: 0.15 },
    { x: -1.1, z: -2.35, w: 0.9, h: 0.85, d: 0.9, boxColor: 0x9b5de5, ribbonColor: 0xfee440, rot: 0.7 },
    { x: 1.9, z: -1.85, w: 0.8, h: 0.75, d: 0.8, boxColor: 0xf77f00, ribbonColor: 0xffffff, rot: -0.25 },
    { x: -2.65, z: -0.4, w: 0.75, h: 0.65, d: 0.95, boxColor: 0xff4d6d, ribbonColor: 0x00f5d4, rot: 0.5 }
  ];

  configs.forEach((cfg, idx) => {
    const group = new THREE.Group();
    group.position.set(cfg.x, cfg.h / 2 + 0.04, cfg.z);
    group.rotation.y = cfg.rot;

    const boxMat = new THREE.MeshStandardMaterial({
      color: cfg.boxColor,
      roughness: 0.35,
      metalness: 0.15
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: cfg.ribbonColor,
      emissive: cfg.ribbonColor,
      emissiveIntensity: 0.22,
      roughness: 0.25,
      metalness: 0.4
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d), boxMat);
    box.castShadow = true;
    box.receiveShadow = true;
    box.userData = { isGiftBox: true, giftIndex: idx };
    group.add(box);

    // 十字緞帶
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(cfg.w + 0.04, cfg.h + 0.04, 0.14), ribbonMat);
    rib1.userData = { isGiftBox: true, giftIndex: idx };
    group.add(rib1);

    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, cfg.h + 0.04, cfg.d + 0.04), ribbonMat);
    rib2.userData = { isGiftBox: true, giftIndex: idx };
    group.add(rib2);

    // 頂部緞帶蝴蝶結
    const bowGeo = new THREE.TorusGeometry(0.14, 0.045, 8, 16);
    const bow1 = new THREE.Mesh(bowGeo, ribbonMat);
    bow1.position.set(-0.1, cfg.h / 2 + 0.09, 0);
    bow1.rotation.y = 0.4;
    bow1.userData = { isGiftBox: true, giftIndex: idx };
    group.add(bow1);

    const bow2 = new THREE.Mesh(bowGeo, ribbonMat);
    bow2.position.set(0.1, cfg.h / 2 + 0.09, 0);
    bow2.rotation.y = -0.4;
    bow2.userData = { isGiftBox: true, giftIndex: idx };
    group.add(bow2);

    group.userData = {
      baseY: cfg.h / 2 + 0.04,
      bounceTime: 0,
      giftIndex: idx
    };

    scene.add(group);
    giftBoxes.push(group);
  });
}

// ========================================================
// 建構 3D 飄雪粒子系統
// ========================================================
function buildSnow() {
  const count = 1200;
  const positions = new Float32Array(count * 3);
  snowVelocities = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 32;
    positions[i * 3 + 1] = Math.random() * 18;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 32;

    snowVelocities[i * 3] = (Math.random() - 0.5) * 0.4;
    snowVelocities[i * 3 + 1] = 0.65 + Math.random() * 1.1;
    snowVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.24,
    map: glowTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  snowPoints = new THREE.Points(geo, mat);
  scene.add(snowPoints);
}

// ========================================================
// 建構 3D 聖誕老人與奔跑麋鹿雪橇（含領頭紅鼻子魯道夫與四腿奔跑關節）
// ========================================================
function createReindeer(isRudolph = false) {
  const deer = new THREE.Group();

  const furMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.78 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.8 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0x4a2e16, roughness: 0.7 });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    emissive: 0x440008,
    roughness: 0.4
  });

  // 身體
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.62), furMat);
  body.position.y = 0.28;
  deer.add(body);

  // 紅圍巾項圈與小金鈴
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 14), collarMat);
  collar.position.set(0, 0.36, 0.26);
  collar.rotation.x = Math.PI / 2.4;
  deer.add(collar);

  // 脖子與頭部
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.28, 10), furMat);
  neck.position.set(0, 0.46, 0.28);
  neck.rotation.x = 0.35;
  deer.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.28), furMat);
  head.position.set(0, 0.58, 0.38);
  deer.add(head);

  // 鼻子（魯道夫為發光紅鼻！）
  const noseMat = isRudolph
    ? new THREE.MeshStandardMaterial({
        color: 0xff1e42,
        emissive: 0xff1e42,
        emissiveIntensity: 1.8,
        roughness: 0.2
      })
    : new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.5 });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(isRudolph ? 0.052 : 0.036, 10, 10), noseMat);
  nose.position.set(0, 0.57, 0.53);
  deer.add(nose);

  // 分叉鹿角（左右各一）
  [-1, 1].forEach((side) => {
    const mainAntler = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.28, 6), antlerMat);
    mainAntler.position.set(side * 0.08, 0.74, 0.34);
    mainAntler.rotation.z = side * -0.35;
    mainAntler.rotation.x = -0.2;
    deer.add(mainAntler);

    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.14, 6), antlerMat);
    branch.position.set(side * 0.13, 0.78, 0.38);
    branch.rotation.z = side * -0.8;
    deer.add(branch);
  });

  // 翹起的小尾巴
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), bellyMat);
  tail.position.set(0, 0.34, -0.32);
  deer.add(tail);

  // 四條獨立關節鹿腿（方便奔跑擺動動畫）
  const legGeo = new THREE.CylinderGeometry(0.032, 0.024, 0.32, 8);
  legGeo.translate(0, -0.15, 0);
  const legOffsets = [
    { x: -0.09, z: 0.22, phase: 0 },
    { x: 0.09, z: 0.22, phase: 0.45 },
    { x: -0.09, z: -0.22, phase: Math.PI },
    { x: 0.09, z: -0.22, phase: Math.PI + 0.45 }
  ];

  const legs = legOffsets.map((cfg) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(cfg.x, 0.2, cfg.z);
    leg.userData.phase = cfg.phase;
    deer.add(leg);
    return leg;
  });

  deer.userData = { legs, baseY: 0, strideOffset: isRudolph ? 0 : 1.1 };
  return deer;
}

function buildSantaSleigh() {
  santaSleighGroup = new THREE.Group();
  reindeerList = [];
  santaArms = [];

  const redMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.35, metalness: 0.15 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0x664400,
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.2
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffd6ba, roughness: 0.6 });

  // 1. 紅金聖誕雪橇（後方 z = -0.85）
  const sleigh = new THREE.Group();
  sleigh.position.set(0, 0.16, -0.85);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 1.05), redMat);
  sleigh.add(base);

  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 1.02), redMat);
  sideL.position.set(-0.3, 0.18, 0);
  const sideR = sideL.clone();
  sideR.position.x = 0.3;
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.08), redMat);
  backPanel.position.set(0, 0.24, -0.49);
  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 0.08), redMat);
  frontPanel.position.set(0, 0.16, 0.49);
  frontPanel.rotation.x = 0.25;
  sleigh.add(sideL, sideR, backPanel, frontPanel);

  // 金色雪橇雙滑板
  [-0.28, 0.28].forEach((rx) => {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 1.32), goldMat);
    runner.position.set(rx, -0.14, 0.06);
    sleigh.add(runner);
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 12, Math.PI), goldMat);
    curl.position.set(rx, -0.04, 0.72);
    curl.rotation.y = Math.PI / 2;
    curl.rotation.z = -Math.PI / 2;
    sleigh.add(curl);
  });

  // 禮物袋與小禮物盒
  const sack = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x9c6644, roughness: 0.9 })
  );
  sack.scale.set(1, 1.15, 0.95);
  sack.position.set(0, 0.34, -0.26);
  sleigh.add(sack);

  const miniGiftColors = [0x00f5d4, 0xffd166, 0xff4d6d];
  miniGiftColors.forEach((col, i) => {
    const g = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.16),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 })
    );
    g.position.set((i - 1) * 0.16, 0.52, -0.22 + (i % 2) * 0.08);
    g.rotation.y = i * 0.5;
    sleigh.add(g);
  });

  // 2. 坐在雪橇裡的 3D 聖誕老人
  const santa = new THREE.Group();
  santa.position.set(0, 0.24, 0.12);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.38, 12), redMat);
  torso.position.y = 0.19;
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 14), whiteMat);
  trim.position.y = 0.36;
  trim.rotation.x = Math.PI / 2;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), skinMat);
  head.position.y = 0.48;

  // 白鬍子
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 10), whiteMat);
  beard.position.set(0, 0.39, 0.1);
  beard.rotation.x = Math.PI + 0.25;

  // 尖頂聖誕紅帽 + 白毛球
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.035, 8, 14), whiteMat);
  hatBrim.position.y = 0.57;
  hatBrim.rotation.x = Math.PI / 2;
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 12), redMat);
  hatCone.position.set(0, 0.71, -0.03);
  hatCone.rotation.x = -0.25;
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), whiteMat);
  hatPom.position.set(0, 0.84, -0.09);

  // 聖誕老人會揮動的雙手
  const armGeo = new THREE.CylinderGeometry(0.042, 0.038, 0.26, 8);
  armGeo.translate(0, 0.1, 0);
  const leftArm = new THREE.Mesh(armGeo, redMat);
  leftArm.position.set(-0.2, 0.32, 0.02);
  leftArm.rotation.z = 0.65;
  const rightArm = new THREE.Mesh(armGeo, redMat);
  rightArm.position.set(0.2, 0.32, 0.02);
  rightArm.rotation.z = -0.65;
  santaArms.push(leftArm, rightArm);

  santa.add(torso, trim, head, beard, hatBrim, hatCone, hatPom, leftArm, rightArm);
  sleigh.add(santa);
  santaSleighGroup.add(sleigh);

  // 3. 6 隻前方奔跑麋鹿編隊（3 排雙列，右前方領頭為發光紅鼻魯道夫！）
  const reindeerFormation = [
    { x: 0.3, z: 2.55, isRudolph: true, strideOffset: 0.0 },
    { x: -0.3, z: 2.55, isRudolph: false, strideOffset: 0.55 },
    { x: 0.3, z: 1.65, isRudolph: false, strideOffset: 1.15 },
    { x: -0.3, z: 1.65, isRudolph: false, strideOffset: 1.7 },
    { x: 0.3, z: 0.75, isRudolph: false, strideOffset: 2.25 },
    { x: -0.3, z: 0.75, isRudolph: false, strideOffset: 2.8 }
  ];

  reindeerFormation.forEach((cfg) => {
    const deer = createReindeer(cfg.isRudolph);
    deer.position.set(cfg.x, 0, cfg.z);
    deer.userData.strideOffset = cfg.strideOffset;
    santaSleighGroup.add(deer);
    reindeerList.push(deer);
  });

  // 兩條金色主韁繩由雪橇貫穿串聯 6 隻麋鹿
  [-0.3, 0.3].forEach((rx) => {
    const len = 2.95;
    const rein = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, len, 6), goldMat);
    rein.rotation.x = Math.PI / 2;
    rein.position.set(rx, 0.34, -0.35 + len / 2);
    santaSleighGroup.add(rein);
  });

  // 柔和暖光點亮雪橇與麋鹿大隊
  const sleighLight = new THREE.PointLight(0xffd166, 1.8, 7);
  sleighLight.position.set(0, 0.7, 0.8);
  santaSleighGroup.add(sleighLight);

  // 標記所有子網格供點擊互動
  santaSleighGroup.traverse((child) => {
    if (child.isMesh) {
      child.userData.isSantaSleigh = true;
    }
  });

  santaSleighGroup.scale.setScalar(1.08);
  santaSleighGroup.visible = state.santaEnabled;
  scene.add(santaSleighGroup);
}

// ========================================================
// 建構可愛 3D 聖誕雪人（可新增多隻、擺手律動、點擊歡樂彈跳與指定移除）
// ========================================================
function createSnowmanMesh(scarfColorHex, hatStyle = 'tophat') {
  const group = new THREE.Group();

  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.78, metalness: 0.04 });
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x1d232a, roughness: 0.5 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff7b00, roughness: 0.45 });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: scarfColorHex,
    emissive: scarfColorHex,
    emissiveIntensity: 0.12,
    roughness: 0.6
  });
  const twigMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });

  // 三層圓滾滾雪球
  const bottomBall = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), snowMat);
  bottomBall.position.y = 0.36;
  bottomBall.castShadow = true;
  bottomBall.receiveShadow = true;

  const midBall = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 16), snowMat);
  midBall.position.y = 0.88;
  midBall.castShadow = true;

  const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), snowMat);
  headBall.position.y = 1.28;
  headBall.castShadow = true;

  group.add(bottomBall, midBall, headBall);

  // 兩顆亮黑眼睛
  [-0.07, 0.07].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), coalMat);
    eye.position.set(ex, 1.32, 0.19);
    group.add(eye);
  });

  // 橘色胡蘿蔔尖鼻子
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.18, 10), carrotMat);
  nose.position.set(0, 1.26, 0.27);
  nose.rotation.x = Math.PI / 2;
  group.add(nose);

  // 三顆胸前煤炭鈕扣
  [0.74, 0.88, 1.01].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), coalMat);
    btn.position.set(0, by, 0.29);
    group.add(btn);
  });

  // 針織圍巾 + 垂墜圍巾尾
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.048, 8, 18), scarfMat);
  scarf.position.y = 1.1;
  scarf.rotation.x = Math.PI / 2;
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.04), scarfMat);
  scarfTail.position.set(0.14, 0.96, 0.18);
  scarfTail.rotation.z = -0.22;
  group.add(scarf, scarfTail);

  // 兩根可愛樹枝手臂
  const armGeo = new THREE.CylinderGeometry(0.016, 0.022, 0.42, 6);
  armGeo.translate(0, 0.18, 0);
  const leftArm = new THREE.Mesh(armGeo, twigMat);
  leftArm.position.set(-0.27, 0.92, 0);
  leftArm.rotation.z = 1.05;
  const rightArm = new THREE.Mesh(armGeo, twigMat);
  rightArm.position.set(0.27, 0.92, 0);
  rightArm.rotation.z = -1.05;
  group.add(leftArm, rightArm);

  // 帽子（經典黑禮帽或紅白聖誕帽）
  if (hatStyle === 'santa') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 });
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.042, 8, 16), whiteMat);
    brim.position.y = 1.44;
    brim.rotation.x = Math.PI / 2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.36, 14), redMat);
    cone.position.set(0, 1.63, -0.02);
    cone.rotation.x = -0.18;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), whiteMat);
    pom.position.set(0, 1.81, -0.07);
    group.add(brim, cone, pom);
  } else {
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.035, 16), coalMat);
    hatBrim.position.y = 1.46;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.06, 16), scarfMat);
    hatBand.position.y = 1.5;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.26, 16), coalMat);
    hatTop.position.y = 1.64;
    group.add(hatBrim, hatBand, hatTop);
  }

  group.userData = {
    popProgress: 0,
    bounceTime: 0,
    swayOffset: Math.random() * Math.PI * 2,
    leftArm,
    rightArm,
    scarfColor: scarfColorHex,
    hatStyle
  };

  group.traverse((child) => {
    if (child.isMesh) {
      child.userData.snowmanRoot = group;
    }
  });

  group.scale.setScalar(0.01);
  return group;
}

function updateSnowmanBtnLabel() {
  const btn = document.getElementById('btn-add-snowman');
  if (!btn) return;
  const count = state.snowmen.length;
  btn.innerHTML = count > 0
    ? `<i class="fa-solid fa-snowman"></i> 新增雪人 (${count})`
    : '<i class="fa-solid fa-snowman"></i> 新增雪人';
  btn.classList.toggle('active', count > 0);
}

function addSnowman(customConfig = null, silent = false) {
  if (!customConfig && state.snowmen.length >= 12) {
    showToast('雪地上已經有 12 隻雪人在開派對囉！可以用「指定移除」清出空間');
    return;
  }

  const scarfPalette = [0xe63946, 0x00bbf9, 0xff9f1c, 0x9b5de5, 0x2ec4b6, 0xff4d6d];
  const scarfColor = customConfig?.scarfColor ?? scarfPalette[state.snowmen.length % scarfPalette.length];
  const hatStyle = customConfig?.hatStyle ?? (state.snowmen.length % 2 === 0 ? 'tophat' : 'santa');

  const snowman = createSnowmanMesh(scarfColor, hatStyle);

  let posX, posZ;
  if (customConfig && Array.isArray(customConfig.position) && customConfig.position.length >= 2) {
    posX = customConfig.position[0];
    posZ = customConfig.position[1];
  } else {
    // 均勻環繞在禮物盒外側的雪地上，避免重疊
    const idx = state.snowmen.length;
    const angle = idx * 1.08 + 0.55;
    const radius = 3.55 + (idx % 3) * 0.55;
    posX = Math.cos(angle) * radius;
    posZ = Math.sin(angle) * radius;
  }

  snowman.position.set(posX, 0.02, posZ);
  // 面向樹外側（面向觀眾方向）
  snowman.lookAt(posX * 2, 0.02, posZ * 2);

  if (silent) {
    snowman.userData.popProgress = 1;
    snowman.scale.setScalar(1);
  }

  scene.add(snowman);
  state.snowmen.push(snowman);
  updateSnowmanBtnLabel();

  if (!silent) {
    audioEngine.playPlaceOrnament();
    spawnMagicBurst(new THREE.Vector3(posX, 0.9, posZ), 24, 0xffffff);
    showToast(`可愛雪人登場！目前共有 ${state.snowmen.length} 隻雪人，點雪人還會開心彈跳喔！`);
  }
}

// ========================================================
// 建立 5 種 3D 聖誕裝飾品工廠
// ========================================================
function createOrnamentMesh(type, isWishStar = false) {
  const group = new THREE.Group();
  const palette = THEMES[state.theme].lights;
  const colorHex = palette[Math.floor(Math.random() * palette.length)];

  if (type === 'bauble') {
    const ballMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.28,
      metalness: 0.85,
      roughness: 0.14
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 18), ballMat);
    group.add(ball);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 0.07, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.9, roughness: 0.2 })
    );
    cap.position.y = 0.18;
    group.add(cap);
  } else if (type === 'star') {
    const scale = isWishStar ? 1.55 : 1;
    const shape = createStarShape(0.2 * scale, 0.085 * scale, 5);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015
    });
    geo.center();
    const starColor = isWishStar ? 0xffd166 : colorHex;
    const mat = new THREE.MeshStandardMaterial({
      color: starColor,
      emissive: starColor,
      emissiveIntensity: isWishStar ? 2.4 : 1.5,
      metalness: 0.5,
      roughness: 0.2
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
  } else if (type === 'candy') {
    // 紅白拐杖糖
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.22, 0),
      new THREE.Vector3(0, 0.12, 0),
      new THREE.Vector3(0.05, 0.22, 0),
      new THREE.Vector3(0.15, 0.2, 0),
      new THREE.Vector3(0.16, 0.11, 0)
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 18, 0.042, 8, false);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      emissive: 0x550011,
      roughness: 0.25,
      metalness: 0.1
    });
    const cane = new THREE.Mesh(tubeGeo, mat);
    group.add(cane);

    // 白色糖條環
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    for (let y = -0.16; y <= 0.1; y += 0.085) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.032, 8), ringMat);
      band.position.y = y;
      group.add(band);
    }
  } else if (type === 'bell') {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0x664400,
      metalness: 0.9,
      roughness: 0.18
    });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 14, 1, true), goldMat);
    body.material.side = THREE.DoubleSide;
    group.add(body);

    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), goldMat);
    clapper.position.y = -0.12;
    group.add(clapper);

    const bow = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 })
    );
    bow.position.y = 0.14;
    group.add(bow);
  } else if (type === 'gift') {
    const boxMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.35,
      metalness: 0.2
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x333333,
      roughness: 0.2
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), boxMat);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.255, 0.05), ribMat);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.255, 0.255), ribMat);
    group.add(box, r1, r2);
  }

  group.userData = {
    popProgress: 0,
    targetScale: 1,
    swayOffset: Math.random() * Math.PI * 2,
    type
  };
  // 標記所有子網格指向所屬裝飾群組，方便 Raycaster 指定點選移除
  group.traverse((child) => {
    if (child.isMesh) {
      child.userData.ornamentRoot = group;
    }
  });
  group.scale.setScalar(0.01);
  return group;
}

/** 在指定 3D 座標掛上裝飾品 */
function placeOrnamentAt(worldPoint, normal, type, silent = false, isWishStar = false) {
  const ornament = createOrnamentMesh(type, isWishStar);
  const offsetPoint = worldPoint.clone();
  if (normal) {
    offsetPoint.add(normal.clone().multiplyScalar(0.1));
  }
  treeGroup.worldToLocal(offsetPoint);
  ornament.position.copy(offsetPoint);

  // 讓裝飾品面向樹身外側
  const outward = new THREE.Vector3(offsetPoint.x, 0, offsetPoint.z).normalize();
  ornament.lookAt(offsetPoint.clone().add(outward));

  treeGroup.add(ornament);
  state.placedOrnaments.push(ornament);
  updateOrnamentCount();

  if (!silent) {
    audioEngine.playPlaceOrnament();
    spawnMagicBurst(worldPoint, 16, 0xffd166);
  }
}

/** 一鍵隨機掛滿裝飾品 */
function autoDecorateTree(count = 20, silent = false) {
  const types = ['bauble', 'star', 'candy', 'bell', 'gift'];
  for (let i = 0; i < count; i++) {
    const t = 0.08 + Math.random() * 0.84;
    const y = 1.2 + t * 5.6;
    const radius = THREE.MathUtils.lerp(2.65, 0.35, Math.pow(t, 0.96));
    const angle = Math.random() * Math.PI * 2;
    const point = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const normal = new THREE.Vector3(Math.cos(angle), 0.15, Math.sin(angle)).normalize();
    const type = types[Math.floor(Math.random() * types.length)];
    placeOrnamentAt(point, normal, type, true);
  }
  if (!silent) {
    audioEngine.playStarMagic();
    showToast(`已自動幫聖誕樹掛上 ${count} 個閃亮裝飾！`);
  }
}

function undoLastOrnament() {
  const last = state.placedOrnaments.pop();
  if (last) {
    treeGroup.remove(last);
    updateOrnamentCount();
    showToast('已撤銷上一個裝飾品');
  } else {
    showToast('目前樹上還沒有可撤銷的裝飾品');
  }
}

function clearAllOrnaments() {
  while (state.placedOrnaments.length > 0) {
    const item = state.placedOrnaments.pop();
    treeGroup.remove(item);
  }
  updateOrnamentCount();
  showToast('已清空所有裝飾品，重新發揮創意吧！');
}

// ========================================================
// 3D 實體圓角聖誕許願吊牌（滿滿聖誕元素、圓潤四圓角、署名、修改與高畫質匯出）
// ========================================================
function drawSnowflakeVector(ctx, cx, cy, r, color, alpha = 0.55) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(1.2, r * 0.14);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.28, -r * 0.78);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.28, -r * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHollyCorner(ctx, cx, cy, s, flipX = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flipX, 1);

  // 兩片翠綠冬青葉
  const leafAngles = [-0.55, 0.35];
  leafAngles.forEach((ang) => {
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#1b7f4d';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(14 * s, -12 * s, 28 * s, 0);
    ctx.quadraticCurveTo(14 * s, 12 * s, 0, 0);
    ctx.fill();
    ctx.strokeStyle = '#7bf1a8';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(2 * s, 0);
    ctx.lineTo(24 * s, 0);
    ctx.stroke();
    ctx.restore();
  });

  // 三顆亮紅冬青果實
  const berries = [
    [2 * s, -2 * s, 4.8 * s],
    [-4 * s, 3 * s, 4.4 * s],
    [4 * s, 5 * s, 4.4 * s]
  ];
  berries.forEach(([bx, by, br]) => {
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.28, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}

function drawMiniChristmasTree(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  // 樹幹
  ctx.fillStyle = '#6f4518';
  ctx.fillRect(-3.5 * s, 10 * s, 7 * s, 8 * s);
  // 三層松綠樹身
  const tiers = [
    { y: 12 * s, w: 18 * s, h: 14 * s, c: '#146b3a' },
    { y: 3 * s, w: 14 * s, h: 12 * s, c: '#1b8248' },
    { y: -5 * s, w: 10 * s, h: 11 * s, c: '#259e5a' }
  ];
  tiers.forEach((t) => {
    ctx.fillStyle = t.c;
    ctx.beginPath();
    ctx.moveTo(0, t.y - t.h);
    ctx.lineTo(-t.w, t.y);
    ctx.lineTo(t.w, t.y);
    ctx.closePath();
    ctx.fill();
  });
  // 樹頂小金星
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -17 * s, 3.6 * s, 0, Math.PI * 2);
  ctx.fill();
  // 小彩球點綴
  const balls = [
    [-5 * s, 6 * s, '#ff4d6d'],
    [6 * s, 8 * s, '#ffd166'],
    [2 * s, -2 * s, '#00f5d4'],
    [-3 * s, -7 * s, '#ff8fab']
  ];
  balls.forEach(([bx, by, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx, by, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function drawWishCardOnCanvas(canvas, text, author = '', themeKey = 'gold', isHighRes = false) {
  const palette = WISH_TAG_THEMES[themeKey] || WISH_TAG_THEMES.gold;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / 360;
  const ctx = canvas.getContext('2d');
  const radius = 44 * scale; // 圓潤四個大圓角

  ctx.clearRect(0, 0, w, h);

  // 圓角卡面裁切區域（確保四個圓角乾淨圓潤、匯出 PNG 外緣透明）
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(6 * scale, 6 * scale, w - 12 * scale, h - 12 * scale, radius);
  ctx.clip();

  // 溫潤節慶漸層底色
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 柔和節慶散景光點（Bokeh）
  const bokeh = [
    [65, 95, 28, 0.14], [295, 110, 34, 0.12], [180, 195, 42, 0.1],
    [120, 62, 16, 0.12], [250, 175, 22, 0.14]
  ];
  bokeh.forEach(([bx, by, br, ba]) => {
    ctx.fillStyle = `rgba(255,255,255,${ba})`;
    ctx.beginPath();
    ctx.arc(bx * scale, by * scale, br * scale, 0, Math.PI * 2);
    ctx.fill();
  });

  // 頂部懸掛彩色聖誕小燈串
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(20 * scale, 18 * scale);
  ctx.quadraticCurveTo(w / 2, 42 * scale, w - 20 * scale, 18 * scale);
  ctx.stroke();

  const bulbColors = ['#ff4d6d', '#ffd166', '#2ec4b6', '#ff9f1c', '#72efdd', '#ff4d6d', '#ffd166'];
  bulbColors.forEach((col, i) => {
    const t = (i + 1) / (bulbColors.length + 1);
    const bx = (20 + (320) * t) * scale;
    const by = (18 + Math.sin(t * Math.PI) * 14) * scale;
    ctx.save();
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 7 * scale;
    ctx.beginPath();
    ctx.arc(bx, by + 4 * scale, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 細緻六角雪花背景點綴
  drawSnowflakeVector(ctx, 56 * scale, 128 * scale, 13 * scale, '#ffffff', 0.42);
  drawSnowflakeVector(ctx, 306 * scale, 122 * scale, 15 * scale, '#ffffff', 0.42);
  drawSnowflakeVector(ctx, 294 * scale, 178 * scale, 10 * scale, '#ffffff', 0.35);

  // 左右上角冬青葉與紅果實（Holly Berry）
  drawHollyCorner(ctx, 38 * scale, 44 * scale, 0.72 * scale, 1);
  drawHollyCorner(ctx, w - 38 * scale, 44 * scale, 0.72 * scale, -1);

  // 左下角可愛迷你聖誕樹插畫
  drawMiniChristmasTree(ctx, 48 * scale, 186 * scale, 0.85 * scale);

  // 內層金色虛線縫邊圓角框
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.lineWidth = 2 * scale;
  ctx.setLineDash([6 * scale, 5 * scale]);
  ctx.beginPath();
  ctx.roundRect(19 * scale, 19 * scale, w - 38 * scale, h - 38 * scale, 34 * scale);
  ctx.stroke();
  ctx.restore();

  // 頂部小圓孔（僅 3D 樹上吊牌繪製）
  if (!isHighRes) {
    ctx.fillStyle = '#4a2c00';
    ctx.beginPath();
    ctx.arc(w / 2, 24 * scale, 5 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // 節慶標題
  ctx.fillStyle = palette.text;
  ctx.globalAlpha = 0.78;
  ctx.font = `800 ${Math.round(15 * scale)}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MERRY CHRISTMAS WISH', w / 2, 56 * scale);
  ctx.globalAlpha = 1;

  // 自動換行繪製願望主文
  ctx.fillStyle = palette.text;
  ctx.font = `800 ${Math.round(26 * scale)}px "Noto Sans TC", sans-serif`;
  const maxWidth = 248 * scale;
  const lines = [];
  let current = '';
  for (const ch of text) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const visibleLines = lines.slice(0, 3);
  const lineHeight = 35 * scale;
  const centerY = author ? 124 * scale : 134 * scale;
  const startY = centerY - ((visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * lineHeight);
  });

  // 署名落款
  if (author) {
    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.88;
    ctx.font = `700 ${Math.round(17 * scale)}px "Noto Sans TC", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(`— ${author}`, w - 36 * scale, 192 * scale);
    ctx.globalAlpha = 1;
  }

  // 高畫質匯出卡左下品牌印記（排在小聖誕樹右側）
  if (isHighRes) {
    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.56;
    ctx.textAlign = 'left';
    ctx.font = `600 ${Math.round(12 * scale)}px "Noto Sans TC", sans-serif`;
    ctx.fillText('ChristmasTreeShen', 74 * scale, 195 * scale);
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // 外層圓潤厚實金框
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 6.5 * scale;
  ctx.beginPath();
  ctx.roundRect(8 * scale, 8 * scale, w - 16 * scale, h - 16 * scale, radius);
  ctx.stroke();
}

/** 建立四個圓角的 3D 形狀供樹上許願吊牌使用 */
function createRoundedCardShape(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createWishTagTexture(text, author = '', themeKey = 'gold') {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 320;
  drawWishCardOnCanvas(canvas, text, author, themeKey, false);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 匯出指定願望為高解析度 1080×720 圓角聖誕許願卡片 PNG */
function exportWishCardImage(wishObj) {
  if (!wishObj) return;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 720;
  drawWishCardOnCanvas(canvas, wishObj.text, wishObj.author || '', wishObj.theme || 'gold', true);

  const link = document.createElement('a');
  link.download = `ChristmasTreeShen-wish-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  audioEngine.playPlaceOrnament();
  showToast('已匯出圓角聖誕許願卡片 PNG！');
}

function hangWishOnTree(wishObj, customLocalPos = null, silent = false) {
  const themeKey = wishObj.theme || 'gold';
  const palette = WISH_TAG_THEMES[themeKey] || WISH_TAG_THEMES.gold;
  const group = new THREE.Group();

  // 金色掛繩與頂部小金環
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xaa7700,
    emissiveIntensity: 0.4,
    metalness: 0.85,
    roughness: 0.2
  });
  const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), goldMat);
  stringMesh.position.y = 0.36;
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 14), goldMat);
  ringMesh.position.y = 0.25;
  group.add(stringMesh, ringMesh);

  // 立體四圓角卡片底座（ExtrudeGeometry 圓潤邊角）
  const cardW = 0.78;
  const cardH = 0.52;
  const cardR = 0.1;
  const roundedShape = createRoundedCardShape(cardW, cardH, cardR);
  const bodyGeo = new THREE.ExtrudeGeometry(roundedShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3
  });
  bodyGeo.center();

  const sideMat = new THREE.MeshStandardMaterial({
    color: palette.glow,
    roughness: 0.3,
    metalness: 0.45
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, sideMat);
  bodyMesh.userData = { isWishTag: true, wishId: wishObj.id, wishTagRoot: group };
  group.add(bodyMesh);

  // 雙面圓角卡面紋理貼片
  const cardTexture = createWishTagTexture(wishObj.text, wishObj.author || '', themeKey);
  const faceMat = new THREE.MeshStandardMaterial({
    map: cardTexture,
    transparent: true,
    alphaTest: 0.05,
    emissive: new THREE.Color(palette.glow),
    emissiveIntensity: 0.16,
    roughness: 0.35,
    metalness: 0.08
  });

  const faceGeo = new THREE.PlaneGeometry(cardW, cardH);
  const frontFace = new THREE.Mesh(faceGeo, faceMat);
  frontFace.position.z = 0.029;
  frontFace.userData = { isWishTag: true, wishId: wishObj.id, wishTagRoot: group };

  const backFace = new THREE.Mesh(faceGeo, faceMat);
  backFace.position.z = -0.029;
  backFace.rotation.y = Math.PI;
  backFace.userData = { isWishTag: true, wishId: wishObj.id, wishTagRoot: group };

  stringMesh.userData = { isWishTag: true, wishId: wishObj.id, wishTagRoot: group };
  group.add(frontFace, backFace);

  // 計算掛在聖誕樹中上層表面的位置（若匯入 JSON 則使用原座標）
  let localPos;
  if (customLocalPos && Array.isArray(customLocalPos) && customLocalPos.length === 3) {
    localPos = new THREE.Vector3(customLocalPos[0], customLocalPos[1], customLocalPos[2]);
  } else {
    const index = state.wishTags.length;
    const angle = index * 2.15 + Math.random() * 0.45;
    const t = 0.25 + ((index % 5) * 0.13) + Math.random() * 0.06;
    const y = 1.45 + t * 4.9;
    const radius = THREE.MathUtils.lerp(2.68, 0.58, Math.pow(t, 0.95)) + 0.22;
    localPos = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  }
  group.position.copy(localPos);

  const outward = new THREE.Vector3(localPos.x, 0, localPos.z).normalize();
  group.lookAt(localPos.clone().add(outward));

  group.userData = {
    popProgress: silent ? 1 : 0,
    baseRotZ: 0,
    swayOffset: Math.random() * Math.PI * 2,
    wishId: wishObj.id,
    bodyMesh,
    faceMat
  };
  group.scale.setScalar(silent ? 1 : 0.01);

  treeGroup.add(group);
  state.wishTags.push(group);

  if (!silent) {
    const worldPos = new THREE.Vector3();
    group.getWorldPosition(worldPos);
    spawnMagicBurst(worldPos, 28, palette.glow);
    audioEngine.playStarMagic();
  }
}

/** 編輯後即時更新樹上對應 3D 圓角許願吊牌的紋理與外框色 */
function updateWishTagOnTree(wishObj) {
  const tag = state.wishTags.find((t) => t.userData.wishId === wishObj.id);
  if (!tag || !tag.userData.faceMat) return;

  const palette = WISH_TAG_THEMES[wishObj.theme] || WISH_TAG_THEMES.gold;
  const newTex = createWishTagTexture(wishObj.text, wishObj.author || '', wishObj.theme);
  if (tag.userData.bodyMesh?.material) {
    tag.userData.bodyMesh.material.color.setHex(palette.glow);
  }
  if (tag.userData.faceMat.map) tag.userData.faceMat.map.dispose();
  tag.userData.faceMat.map = newTex;
  tag.userData.faceMat.emissive.setHex(palette.glow);
  tag.userData.faceMat.needsUpdate = true;

  const worldPos = new THREE.Vector3();
  tag.getWorldPosition(worldPos);
  spawnMagicBurst(worldPos, 22, palette.glow);
}

/** 依 wishId 刪除願望與樹上對應 3D 許願吊牌 */
function deleteWishById(wishId, silent = false) {
  const wishIdx = state.wishes.findIndex((w) => w.id === wishId);
  if (wishIdx !== -1) state.wishes.splice(wishIdx, 1);

  const tagIdx = state.wishTags.findIndex((t) => t.userData.wishId === wishId);
  if (tagIdx !== -1) {
    const tag = state.wishTags[tagIdx];
    const worldPos = new THREE.Vector3();
    tag.getWorldPosition(worldPos);
    treeGroup.remove(tag);
    state.wishTags.splice(tagIdx, 1);
    if (!silent) {
      spawnMagicBurst(worldPos, 18, 0xff4d6d);
      audioEngine.playMascotPop();
    }
  }
  if (typeof window.__renderWishHistory === 'function') {
    window.__renderWishHistory();
  }
  notifyWishesChanged();
  if (!silent) showToast('已刪除該筆願望與樹上吊牌');
}

// 文字煙火夜空錯開槽位（以鏡頭水平右軸與垂直高度分區，避免連續施放時互相重疊）
const TEXT_FW_SLOTS = [
  { rx: 0, y: 9.65, zBias: 0 },
  { rx: -4.4, y: 11.0, zBias: -0.6 },
  { rx: 4.4, y: 11.0, zBias: -0.6 },
  { rx: 0, y: 12.15, zBias: -1.1 },
  { rx: -4.9, y: 8.5, zBias: 0.4 },
  { rx: 4.9, y: 8.5, zBias: 0.4 }
];
let lastTextFwSlot = -1;

function pickNonOverlappingSlot() {
  const occupied = new Set(textFireworks.map((fw) => fw.slotIndex));
  for (let offset = 1; offset <= TEXT_FW_SLOTS.length; offset++) {
    const idx = (lastTextFwSlot + offset) % TEXT_FW_SLOTS.length;
    if (!occupied.has(idx)) {
      lastTextFwSlot = idx;
      return idx;
    }
  }
  // 若所有槽位皆佔滿，挑選最舊（即將消散）的槽位替補
  let oldest = textFireworks[0];
  for (const fw of textFireworks) {
    if (fw.age > oldest.age) oldest = fw;
  }
  lastTextFwSlot = oldest ? oldest.slotIndex : 0;
  return lastTextFwSlot;
}

// ========================================================
// 3D 彩色文字造型煙火（點按彩色文字在夜空錯開綻放成發光文字）
// ========================================================
function spawnTextFirework(text, primaryColorHex = '#ff4d6d') {
  const cleanText = (text || '').trim();
  if (!cleanText) return;

  // 在離屏 Canvas 繪製文字並取樣點陣
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const fontSize = cleanText.length >= 7 ? 56 : 72;
  ctx.font = `900 ${fontSize}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(cleanText, canvas.width / 2, canvas.height / 2);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const targets = [];
  const step = 4; // 像素取樣間距，兼顧清晰度與效能

  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const alpha = imgData[(y * canvas.width + x) * 4 + 3];
      if (alpha > 120) {
        targets.push({
          x: (x - canvas.width / 2) * 0.022,
          y: (canvas.height / 2 - y) * 0.022
        });
      }
    }
  }

  if (targets.length === 0) return;

  // 計算文字煙火在聖誕樹上方的 3D 錯開槽位，並面向目前鏡頭方向
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const rightVec = new THREE.Vector3().crossVectors(camDir, camera.up).normalize();
  const upVec = new THREE.Vector3().crossVectors(rightVec, camDir).normalize();

  const slotIndex = pickNonOverlappingSlot();
  const slot = TEXT_FW_SLOTS[slotIndex];
  const center = new THREE.Vector3(0, slot.y, 0)
    .addScaledVector(rightVec, slot.rx)
    .addScaledVector(camDir, slot.zBias);

  const count = targets.length;
  const positions = new Float32Array(count * 3);
  const startPositions = new Float32Array(count * 3);
  const targetPositions = new Float32Array(count * 3);
  const driftVelocities = [];
  const colors = new Float32Array(count * 3);

  const baseColor = new THREE.Color(primaryColorHex);
  const hsl = {};
  baseColor.getHSL(hsl);

  for (let i = 0; i < count; i++) {
    const pt = targets[i];
    const worldTarget = center
      .clone()
      .addScaledVector(rightVec, pt.x)
      .addScaledVector(upVec, pt.y)
      .addScaledVector(camDir, (Math.random() - 0.5) * 0.18);

    // 起始於中心點爆炸展開
    positions[i * 3] = center.x;
    positions[i * 3 + 1] = center.y;
    positions[i * 3 + 2] = center.z;

    startPositions[i * 3] = center.x;
    startPositions[i * 3 + 1] = center.y;
    startPositions[i * 3 + 2] = center.z;

    targetPositions[i * 3] = worldTarget.x;
    targetPositions[i * 3 + 1] = worldTarget.y;
    targetPositions[i * 3 + 2] = worldTarget.z;

    driftVelocities.push(new THREE.Vector3(
      (Math.random() - 0.5) * 0.6,
      -0.35 - Math.random() * 0.55,
      (Math.random() - 0.5) * 0.6
    ));

    // 繽紛彩色漸層效果
    const c = new THREE.Color().setHSL((hsl.h + (pt.x * 0.05) + 1) % 1, 0.95, 0.62);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.24,
    map: glowTexture,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);

  textFireworks.push({
    points,
    startPositions,
    targetPositions,
    driftVelocities,
    slotIndex,
    age: 0,
    maxAge: 3.85
  });

  // 搭配一枚彩色球狀煙火增加立體華麗感，並隱藏上方提示避免遮擋煙火
  document.getElementById('toast-message')?.classList.remove('show');
  document.getElementById('wish-banner')?.classList.add('hidden');
  spawnFirework(center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 0.6, -1.2)));
}

// ========================================================
// 3D 粒子特效：煙火 & 星光魔法爆發
// ========================================================
function spawnFirework(origin) {
  const pos = origin || new THREE.Vector3(
    (Math.random() - 0.5) * 9,
    7.2 + Math.random() * 3.5,
    (Math.random() - 0.5) * 6 - 1.5
  );

  const count = 95;
  const positions = new Float32Array(count * 3);
  const velocities = [];
  const palette = THEMES[state.theme].lights;
  const mainColor = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
  const subColor = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = pos.x;
    positions[i * 3 + 1] = pos.y;
    positions[i * 3 + 2] = pos.z;

    // 球狀均勻噴發速度
    const u = Math.random();
    const v = Math.random();
    const theta = u * 2.0 * Math.PI;
    const phi = Math.acos(2.0 * v - 1.0);
    const speed = 2.2 + Math.random() * 3.4;

    velocities.push(new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta) * speed,
      Math.sin(phi) * Math.sin(theta) * speed,
      Math.cos(phi) * speed
    ));

    const c = i % 2 === 0 ? mainColor : subColor;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.36,
    map: glowTexture,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);
  fireworks.push({ points, velocities, life: 1.0 });
  audioEngine.playFirework();
}

function spawnMagicBurst(origin, count = 45, colorHex = 0xffd166) {
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = origin.x;
    positions[i * 3 + 1] = origin.y;
    positions[i * 3 + 2] = origin.z;

    velocities.push(new THREE.Vector3(
      (Math.random() - 0.5) * 3.5,
      Math.random() * 2.8 + 0.4,
      (Math.random() - 0.5) * 3.5
    ));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.28,
    map: glowTexture,
    color: colorHex,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);
  magicBursts.push({ points, velocities, life: 1.0 });
}

function triggerStarMagic() {
  state.starMagicTime = 3.2;
  audioEngine.playStarMagic();
  document.getElementById('toast-message')?.classList.remove('show');
  const starWorldPos = new THREE.Vector3();
  topStarGroup.getWorldPosition(starWorldPos);
  spawnMagicBurst(starWorldPos, 75, THEMES[state.theme].starColor);
  spawnFirework(new THREE.Vector3(starWorldPos.x - 2.6, starWorldPos.y + 1.2, starWorldPos.z - 1.5));
  spawnFirework(new THREE.Vector3(starWorldPos.x + 2.6, starWorldPos.y + 1.4, starWorldPos.z - 1.5));
}

// ========================================================
// 切換燈光主題
// ========================================================
function applyTheme(themeKey) {
  if (!THEMES[themeKey]) return;
  state.theme = themeKey;
  const theme = THEMES[themeKey];

  scene.background.setHex(theme.bgHex);
  scene.fog.color.setHex(theme.fogHex);
  bloomPass.strength = theme.bloomStrength * 0.72;

  // 更新樹葉色彩
  foliageMeshes.forEach((mesh, idx) => {
    mesh.material.color.setHex(theme.treeColors[idx]);
  });

  // 更新燈串顏色
  fairyLights.forEach((bulb) => {
    const c = new THREE.Color(theme.lights[bulb.userData.colorIndex % theme.lights.length]);
    bulb.material.color.copy(c);
    bulb.material.emissive.copy(c);
  });

  // 更新樹頂大星星
  topStarGroup.children.forEach((child) => {
    if (child.isMesh) {
      child.material.color.setHex(theme.starColor);
      child.material.emissive.setHex(theme.starColor);
    } else if (child.isSprite) {
      child.material.color.setHex(theme.starColor);
    }
  });
  topStarLight.color.setHex(theme.starColor);

  showToast(`已切換為「${theme.name}」主題風格`);
}

// ========================================================
// 畫布點擊互動（Raycasting）
// ========================================================
function onCanvasPointerDown(e) {
  pointerDownPos.x = e.clientX;
  pointerDownPos.y = e.clientY;
}

function onCanvasPointerUp(e) {
  // 若移動距離大於 6px，視為使用者在旋轉視角，不觸發點擊放置
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dist > 6) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  // 0. 若為「指定移除」模式，優先偵測點擊樹上的裝飾品或許願吊牌並移除
  if (state.selectedOrnament === 'remove') {
    const ornHits = raycaster.intersectObjects(state.placedOrnaments, true);
    if (ornHits.length > 0) {
      const targetRoot = ornHits[0].object.userData.ornamentRoot;
      if (targetRoot) {
        const worldPos = new THREE.Vector3();
        targetRoot.getWorldPosition(worldPos);
        treeGroup.remove(targetRoot);
        const idx = state.placedOrnaments.indexOf(targetRoot);
        if (idx !== -1) state.placedOrnaments.splice(idx, 1);
        updateOrnamentCount();
        spawnMagicBurst(worldPos, 18, 0xff4d6d);
        audioEngine.playMascotPop();
        showToast('已移除指定的裝飾品');
        return;
      }
    }

    const wishRemHits = raycaster.intersectObjects(state.wishTags, true);
    if (wishRemHits.length > 0) {
      const wishId = wishRemHits[0].object.userData.wishId;
      if (wishId) {
        deleteWishById(wishId);
        return;
      }
    }

    const snowRemHits = raycaster.intersectObjects(state.snowmen, true);
    if (snowRemHits.length > 0) {
      const snowRoot = snowRemHits[0].object.userData.snowmanRoot;
      if (snowRoot) {
        const pos = snowRoot.position.clone().add(new THREE.Vector3(0, 0.8, 0));
        scene.remove(snowRoot);
        const idx = state.snowmen.indexOf(snowRoot);
        if (idx !== -1) state.snowmen.splice(idx, 1);
        updateSnowmanBtnLabel();
        spawnMagicBurst(pos, 20, 0xffffff);
        audioEngine.playMascotPop();
        showToast('已移除指定的雪人');
        return;
      }
    }
    return;
  }

  // 1. 檢查是否點到奔跑中的聖誕老人與麋鹿雪橇
  if (santaSleighGroup && state.santaEnabled) {
    const santaHits = raycaster.intersectObjects(santaSleighGroup.children, true);
    if (santaHits.length > 0) {
      triggerSantaSurprise();
      return;
    }
  }

  // 2. 檢查是否點到樹頂大星星
  const starHits = raycaster.intersectObjects(topStarGroup.children, true);
  if (starHits.length > 0) {
    triggerStarMagic();
    return;
  }

  // 2. 檢查是否點到掛在樹上的 3D 許願吊牌
  const wishHits = raycaster.intersectObjects(state.wishTags, true);
  if (wishHits.length > 0) {
    const wishId = wishHits[0].object.userData.wishId;
    const wishObj = state.wishes.find((w) => w.id === wishId);
    if (wishObj) {
      openWishDetailModal(wishObj);
      return;
    }
  }

  // 3. 檢查是否點到雪地上的可愛 3D 雪人（開心彈跳互動）
  const snowHits = raycaster.intersectObjects(state.snowmen, true);
  if (snowHits.length > 0) {
    const snowRoot = snowHits[0].object.userData.snowmanRoot;
    if (snowRoot) {
      snowRoot.userData.bounceTime = 1.0;
      audioEngine.playMascotPop();
      spawnMagicBurst(snowRoot.position.clone().add(new THREE.Vector3(0, 1.35, 0)), 24, 0x80ffdb);
      return;
    }
  }

  // 4. 檢查是否點到樹底禮物盒
  const giftHits = raycaster.intersectObjects(giftBoxes, true);
  if (giftHits.length > 0) {
    const idx = giftHits[0].object.userData.giftIndex ?? 0;
    openGiftBlessing(idx);
    return;
  }

  // 4. 檢查是否點到聖誕樹樹身（非純瀏覽模式才掛裝飾）
  if (state.selectedOrnament !== 'view') {
    const treeHits = raycaster.intersectObjects(foliageMeshes, false);
    if (treeHits.length > 0) {
      const hit = treeHits[0];
      const worldNormal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
        : null;
      placeOrnamentAt(hit.point, worldNormal, state.selectedOrnament);
    }
  }
}

let activeBlessingWish = null;

function setBlessingModalExtra(wishObj = null) {
  activeBlessingWish = wishObj;
  const authorEl = document.getElementById('blessing-author');
  const actionsEl = document.getElementById('blessing-wish-actions');
  if (wishObj) {
    if (authorEl) {
      if (wishObj.author) {
        authorEl.textContent = `— ${wishObj.author}`;
        authorEl.classList.remove('hidden');
      } else {
        authorEl.classList.add('hidden');
      }
    }
    actionsEl?.classList.remove('hidden');
  } else {
    authorEl?.classList.add('hidden');
    actionsEl?.classList.add('hidden');
  }
}

function triggerSantaSurprise() {
  audioEngine.playSleighBells();
  const pos = new THREE.Vector3();
  santaSleighGroup.getWorldPosition(pos);
  spawnMagicBurst(pos, 48, 0xffd166);
  spawnMagicBurst(pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 28, 0xff4d6d);

  const modal = document.getElementById('blessing-modal');
  const iconEl = document.getElementById('blessing-icon');
  const titleEl = document.getElementById('blessing-title');
  const contentEl = document.getElementById('blessing-content');
  if (modal && iconEl && titleEl && contentEl) {
    setBlessingModalExtra(null);
    iconEl.className = 'fa-solid fa-sleigh';
    titleEl.textContent = 'Ho Ho Ho！聖誕老人與 6 隻麋鹿送祝福';
    contentEl.textContent = '紅鼻子魯道夫率領 6 隻麋鹿大隊載著滿滿好運奔跑中，祝你聖誕快樂、願望全都實現！';
    modal.classList.remove('hidden');
  }
}

function openWishDetailModal(wishObj) {
  audioEngine.playStarMagic();
  const modal = document.getElementById('blessing-modal');
  const iconEl = document.getElementById('blessing-icon');
  const titleEl = document.getElementById('blessing-title');
  const contentEl = document.getElementById('blessing-content');

  if (modal && iconEl && titleEl && contentEl) {
    setBlessingModalExtra(wishObj);
    iconEl.className = 'fa-solid fa-star';
    titleEl.textContent = '樹上的聖誕許願牌';
    contentEl.textContent = `「${wishObj.text}」`;
    modal.classList.remove('hidden');
  }
}

function openGiftBlessing(giftIndex) {
  const giftGroup = giftBoxes[giftIndex];
  if (giftGroup) {
    giftGroup.userData.bounceTime = 1.0;
    const pos = giftGroup.position.clone().add(new THREE.Vector3(0, 0.5, 0));
    spawnMagicBurst(pos, 32, 0xff4d6d);
  }
  audioEngine.playGiftOpen();

  const blessing = GIFT_BLESSINGS[giftIndex % GIFT_BLESSINGS.length];
  const modal = document.getElementById('blessing-modal');
  const iconEl = document.getElementById('blessing-icon');
  const titleEl = document.getElementById('blessing-title');
  const contentEl = document.getElementById('blessing-content');

  if (modal && iconEl && titleEl && contentEl) {
    setBlessingModalExtra(null);
    iconEl.className = blessing.icon;
    titleEl.textContent = blessing.title;
    contentEl.textContent = blessing.content;
    modal.classList.remove('hidden');
  }
}

// ========================================================
// 主動畫循環
// ========================================================
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  controls.autoRotate = state.autoRotate;
  controls.update();

  // 星光魔法倒數
  if (state.starMagicTime > 0) {
    state.starMagicTime = Math.max(0, state.starMagicTime - delta);
  }
  const isMagic = state.starMagicTime > 0;

  // 樹頂大星星旋轉與呼吸
  if (topStarGroup) {
    topStarGroup.rotation.y += delta * (isMagic ? 4.8 : 0.9);
    const pulse = 1 + Math.sin(elapsed * (isMagic ? 12 : 3.2)) * (isMagic ? 0.22 : 0.06);
    topStarGroup.scale.setScalar(pulse);
  }

  // 螺旋燈串動態效果
  const palette = THEMES[state.theme].lights;
  const tempColor = new THREE.Color();
  fairyLights.forEach((bulb) => {
    const { t, phase, colorIndex } = bulb.userData;
    if (state.lightMode === 'rainbow' || isMagic) {
      const hue = (t * 1.4 - elapsed * (isMagic ? 1.1 : 0.35)) % 1;
      tempColor.setHSL(hue < 0 ? hue + 1 : hue, 0.95, 0.58);
      bulb.material.color.copy(tempColor);
      bulb.material.emissive.copy(tempColor);
      bulb.material.emissiveIntensity = isMagic ? 2.8 : 1.9;
    } else if (state.lightMode === 'wave') {
      const baseC = palette[colorIndex % palette.length];
      bulb.material.color.setHex(baseC);
      bulb.material.emissive.setHex(baseC);
      const wave = 0.5 + 0.5 * Math.sin(t * 16 - elapsed * 5.2);
      bulb.material.emissiveIntensity = 0.35 + wave * 2.4;
    } else {
      const baseC = palette[colorIndex % palette.length];
      bulb.material.color.setHex(baseC);
      bulb.material.emissive.setHex(baseC);
      const twinkle = 0.5 + 0.5 * Math.sin(elapsed * 3.4 + phase);
      bulb.material.emissiveIntensity = 0.55 + twinkle * 1.9;
    }
  });

  // 裝飾品彈出動畫與微幅閃動
  state.placedOrnaments.forEach((item) => {
    if (item.userData.popProgress < 1) {
      item.userData.popProgress = Math.min(1, item.userData.popProgress + delta * 4.5);
      // 彈性回彈曲線
      const p = item.userData.popProgress;
      const overshoot = 1 + Math.sin(p * Math.PI) * 0.25;
      item.scale.setScalar(p * overshoot * item.userData.targetScale);
    }
  });

  // 樹上 3D 許願吊牌彈出與隨風搖曳動畫
  state.wishTags.forEach((tag) => {
    if (tag.userData.popProgress < 1) {
      tag.userData.popProgress = Math.min(1, tag.userData.popProgress + delta * 3.8);
      const p = tag.userData.popProgress;
      const overshoot = 1 + Math.sin(p * Math.PI) * 0.22;
      tag.scale.setScalar(p * overshoot);
    }
    tag.rotation.z = Math.sin(elapsed * 2.1 + tag.userData.swayOffset) * 0.08;
  });

  // 禮物盒彈跳動畫
  giftBoxes.forEach((box) => {
    if (box.userData.bounceTime > 0) {
      box.userData.bounceTime = Math.max(0, box.userData.bounceTime - delta * 2.2);
      const b = Math.sin(box.userData.bounceTime * Math.PI * 2);
      box.position.y = box.userData.baseY + Math.abs(b) * 0.45;
      box.rotation.y += delta * 6;
    } else {
      box.position.y = box.userData.baseY;
    }
  });

  // 可愛 3D 雪人彈出、揮手搖擺與點擊歡樂跳躍動畫
  state.snowmen.forEach((sm) => {
    if (sm.userData.popProgress < 1) {
      sm.userData.popProgress = Math.min(1, sm.userData.popProgress + delta * 4.2);
      const p = sm.userData.popProgress;
      const overshoot = 1 + Math.sin(p * Math.PI) * 0.24;
      sm.scale.setScalar(p * overshoot);
    }
    const wave = Math.sin(elapsed * 3.2 + sm.userData.swayOffset);
    if (sm.userData.leftArm && sm.userData.rightArm) {
      sm.userData.leftArm.rotation.z = 1.05 + wave * 0.22;
      sm.userData.rightArm.rotation.z = -1.05 - wave * 0.22;
    }
    if (sm.userData.bounceTime > 0) {
      sm.userData.bounceTime = Math.max(0, sm.userData.bounceTime - delta * 2.0);
      sm.position.y = 0.02 + Math.abs(Math.sin(sm.userData.bounceTime * Math.PI * 2)) * 0.52;
      sm.rotation.y += delta * 6.2;
    } else {
      sm.position.y = 0.02;
    }
  });

  // 3D 飄雪粒子更新
  if (snowPoints) {
    snowPoints.visible = state.snowLevel > 0;
    if (state.snowLevel > 0) {
      const speedMul = state.snowLevel === 2 ? 2.5 : 1.0;
      const posAttr = snowPoints.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        let x = posAttr.getX(i) + (snowVelocities[i * 3] + Math.sin(elapsed + i) * 0.15) * delta * speedMul;
        let y = posAttr.getY(i) - snowVelocities[i * 3 + 1] * delta * speedMul;
        let z = posAttr.getZ(i) + snowVelocities[i * 3 + 2] * delta * speedMul;

        if (y < 0.05) {
          y = 17.5;
          x = (Math.random() - 0.5) * 32;
          z = (Math.random() - 0.5) * 32;
        }
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    }
  }

  // 聖誕老人與奔跑麋鹿雪橇環繞飛行＋四腿奔跑動畫＋星塵尾跡
  if (santaSleighGroup) {
    santaSleighGroup.visible = state.santaEnabled;
    if (state.santaEnabled) {
      santaOrbitAngle += delta * 0.48;
      const radius = 6.15;
      const getOrbitPos = (a) => new THREE.Vector3(
        Math.cos(a) * radius,
        5.35 + Math.sin(a * 2) * 0.72,
        Math.sin(a) * radius
      );

      const currPos = getOrbitPos(santaOrbitAngle);
      const nextPos = getOrbitPos(santaOrbitAngle + 0.06);
      santaSleighGroup.position.copy(currPos);
      santaSleighGroup.lookAt(nextPos);

      // 兩隻麋鹿四腿高速奔跑擺動與身體彈跳
      reindeerList.forEach((deer) => {
        const stride = elapsed * 12 + deer.userData.strideOffset;
        deer.position.y = Math.abs(Math.sin(stride)) * 0.14;
        deer.rotation.x = Math.cos(stride) * 0.1;
        deer.userData.legs.forEach((leg) => {
          leg.rotation.x = Math.sin(stride + leg.userData.phase) * 0.75;
        });
      });

      // 聖誕老人揮手律動
      if (santaArms.length === 2) {
        santaArms[0].rotation.z = 0.65 + Math.sin(elapsed * 7) * 0.32;
        santaArms[1].rotation.z = -0.65 - Math.cos(elapsed * 7) * 0.32;
      }

      // 雪橇後方定時灑落金色魔法星塵尾跡
      santaTrailAccum += delta;
      if (santaTrailAccum >= 0.14) {
        santaTrailAccum = 0;
        const tailLocal = new THREE.Vector3(0, 0.15, -1.5);
        const tailWorld = santaSleighGroup.localToWorld(tailLocal);
        spawnMagicBurst(tailWorld, 4, 0xffd166);
      }
    }
  }

  // 星空緩慢旋轉
  if (starfieldPoints) {
    starfieldPoints.rotation.y += delta * 0.025;
  }

  // 3D 煙火粒子更新
  for (let i = fireworks.length - 1; i >= 0; i--) {
    const fw = fireworks[i];
    fw.life -= delta * 0.72;
    if (fw.life <= 0) {
      scene.remove(fw.points);
      fw.points.geometry.dispose();
      fw.points.material.dispose();
      fireworks.splice(i, 1);
      continue;
    }
    const posAttr = fw.points.geometry.attributes.position;
    for (let j = 0; j < fw.velocities.length; j++) {
      const v = fw.velocities[j];
      v.y -= 3.2 * delta; // 重力
      v.multiplyScalar(0.985); // 空氣阻力
      posAttr.setXYZ(
        j,
        posAttr.getX(j) + v.x * delta,
        posAttr.getY(j) + v.y * delta,
        posAttr.getZ(j) + v.z * delta
      );
    }
    posAttr.needsUpdate = true;
    fw.points.material.opacity = fw.life;
  }

  // 3D 彩色文字煙火更新（展開成形 -> 閃耀停留 -> 緩慢飄散）
  for (let i = textFireworks.length - 1; i >= 0; i--) {
    const tfw = textFireworks[i];
    tfw.age += delta;
    if (tfw.age >= tfw.maxAge) {
      scene.remove(tfw.points);
      tfw.points.geometry.dispose();
      tfw.points.material.dispose();
      textFireworks.splice(i, 1);
      continue;
    }

    const posAttr = tfw.points.geometry.attributes.position;
    if (tfw.age < 0.55) {
      // 快速從中心綻放成文字造型
      const ease = 1 - Math.pow(1 - tfw.age / 0.55, 3);
      for (let j = 0; j < posAttr.count; j++) {
        const idx = j * 3;
        posAttr.setXYZ(
          j,
          THREE.MathUtils.lerp(tfw.startPositions[idx], tfw.targetPositions[idx], ease),
          THREE.MathUtils.lerp(tfw.startPositions[idx + 1], tfw.targetPositions[idx + 1], ease),
          THREE.MathUtils.lerp(tfw.startPositions[idx + 2], tfw.targetPositions[idx + 2], ease)
        );
      }
      tfw.points.material.opacity = 1;
    } else if (tfw.age < 2.55) {
      // 清晰停留並微微閃動
      tfw.points.material.opacity = 0.88 + Math.sin(elapsed * 20) * 0.12;
    } else {
      // 飄落淡出
      const fadeProgress = (tfw.age - 2.55) / (tfw.maxAge - 2.55);
      for (let j = 0; j < posAttr.count; j++) {
        const v = tfw.driftVelocities[j];
        posAttr.setXYZ(
          j,
          posAttr.getX(j) + v.x * delta,
          posAttr.getY(j) + v.y * delta,
          posAttr.getZ(j) + v.z * delta
        );
      }
      tfw.points.material.opacity = Math.max(0, 1 - fadeProgress);
    }
    posAttr.needsUpdate = true;
  }

  // 魔法粒子更新
  for (let i = magicBursts.length - 1; i >= 0; i--) {
    const mb = magicBursts[i];
    mb.life -= delta * 1.25;
    if (mb.life <= 0) {
      scene.remove(mb.points);
      mb.points.geometry.dispose();
      mb.points.material.dispose();
      magicBursts.splice(i, 1);
      continue;
    }
    const posAttr = mb.points.geometry.attributes.position;
    for (let j = 0; j < mb.velocities.length; j++) {
      const v = mb.velocities[j];
      posAttr.setXYZ(
        j,
        posAttr.getX(j) + v.x * delta,
        posAttr.getY(j) + v.y * delta,
        posAttr.getZ(j) + v.z * delta
      );
    }
    posAttr.needsUpdate = true;
    mb.points.material.opacity = mb.life;
  }

  composer.render();
}

function onWindowResize() {
  const container = document.getElementById('canvas-container');
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  composer.setSize(width, height);
}

// ========================================================
// 綁定 UI 控制面板與按鈕互動
// ========================================================
function bindUI() {
  const canvasContainer = document.getElementById('canvas-container');
  canvasContainer.classList.add('decorating');

  // 1. 裝飾品選擇按鈕
  document.querySelectorAll('.ornament-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ornament-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedOrnament = btn.dataset.ornament;

      if (state.selectedOrnament === 'view') {
        canvasContainer.classList.remove('decorating', 'removing');
        showToast('已切換為「純瀏覽模式」，可自由旋轉欣賞聖誕樹');
      } else if (state.selectedOrnament === 'remove') {
        canvasContainer.classList.remove('decorating');
        canvasContainer.classList.add('removing');
        showToast('已切換為「指定移除模式」，直接點擊樹上任一裝飾或願望牌即可移除！');
      } else {
        canvasContainer.classList.remove('removing');
        canvasContainer.classList.add('decorating');
        showToast(`已選擇「${btn.textContent.trim()}」，直接點擊樹身即可掛上！`);
      }
    });
  });

  // 一鍵滿飾 / 撤銷 / 清空
  document.getElementById('btn-auto-decorate')?.addEventListener('click', () => autoDecorateTree(18));
  document.getElementById('btn-undo-ornament')?.addEventListener('click', undoLastOrnament);
  document.getElementById('btn-clear-ornaments')?.addEventListener('click', clearAllOrnaments);

  // 2. 燈光主題切換
  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.theme-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyTheme(btn.dataset.theme);
    });
  });

  // 3. 燈串動態效果切換
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.lightMode = btn.dataset.lightMode;
      showToast(`燈串模式已切換為「${btn.textContent.trim()}」`);
    });
  });

  // 4. 聖誕老人與麋鹿雪橇開關 + 新增雪人按鈕
  const santaBtn = document.getElementById('btn-santa');
  santaBtn?.addEventListener('click', () => {
    state.santaEnabled = !state.santaEnabled;
    santaBtn.classList.toggle('active', state.santaEnabled);
    if (state.santaEnabled) {
      audioEngine.playSleighBells();
      showToast('聖誕老人與奔跑麋鹿出發囉！點他們還能領驚喜祝福！');
    } else {
      showToast('聖誕老人與麋鹿先回北極休息囉');
    }
  });

  document.getElementById('btn-add-snowman')?.addEventListener('click', () => addSnowman());

  // 4c. 潔淨派對背景模式切換（支援 Esc 退出與瀏覽器全螢幕）
  const cleanExitWrap = document.getElementById('clean-mode-exit');
  const setCleanMode = (enabled) => {
    if (enabled) studioController?.closeStudio();
    document.body.classList.toggle('clean-mode', enabled);
    cleanExitWrap?.classList.toggle('hidden', !enabled);
    if (!enabled && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  document.getElementById('btn-clean-mode')?.addEventListener('click', () => setCleanMode(true));
  document.getElementById('btn-exit-clean-mode')?.addEventListener('click', () => setCleanMode(false));
  document.getElementById('btn-toggle-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('clean-mode')) {
      setCleanMode(false);
    }
  });

  // 4b. 飄雪切換（浪漫 -> 暴雪 -> 關閉）
  const snowBtn = document.getElementById('btn-snow');
  snowBtn?.addEventListener('click', () => {
    state.snowLevel = (state.snowLevel + 1) % 3;
    const labels = ['飄雪：關閉', '飄雪：浪漫', '飄雪：暴雪'];
    snowBtn.innerHTML = `<i class="fa-solid fa-snowflake"></i> ${labels[state.snowLevel]}`;
    snowBtn.classList.toggle('active', state.snowLevel > 0);
  });

  // 5. 自動旋轉切換
  const rotateBtn = document.getElementById('btn-rotate');
  rotateBtn?.addEventListener('click', () => {
    state.autoRotate = !state.autoRotate;
    rotateBtn.classList.toggle('active', state.autoRotate);
  });

  // 6. 星光魔法按鈕
  document.getElementById('btn-star-magic')?.addEventListener('click', triggerStarMagic);

  // 7. 重設視角按鈕
  document.getElementById('btn-reset-cam')?.addEventListener('click', () => {
    camera.position.set(0, 5.4, 15.2);
    controls.target.set(0, 4.0, 0);
    controls.update();
    showToast('已重設為最佳觀賞視角');
  });

  // 8. 頂部八音盒按鈕與右側 5 首聖誕音樂選曲面板連動
  const musicBtn = document.getElementById('btn-music');
  const songSelect = document.getElementById('song-select');
  const btnPrevSong = document.getElementById('btn-prev-song');
  const btnPlaySong = document.getElementById('btn-play-song');
  const btnNextSong = document.getElementById('btn-next-song');

  function syncMusicUI() {
    const playing = audioEngine.musicPlaying;
    if (musicBtn) {
      musicBtn.classList.toggle('active', playing);
      musicBtn.setAttribute('aria-pressed', String(playing));
    }
    if (songSelect) {
      songSelect.value = String(audioEngine.currentSongIndex);
    }
    if (btnPlaySong) {
      btnPlaySong.classList.toggle('active', playing);
      btnPlaySong.innerHTML = playing
        ? '<i class="fa-solid fa-pause"></i> 暫停'
        : '<i class="fa-solid fa-play"></i> 播放';
    }
  }

  const toggleMusicAction = () => {
    const playing = audioEngine.toggleMusic();
    syncMusicUI();
    showToast(playing ? `正在播放：${audioEngine.currentSong.title}` : '已暫停聖誕音樂盒');
  };

  musicBtn?.addEventListener('click', toggleMusicAction);
  btnPlaySong?.addEventListener('click', toggleMusicAction);

  songSelect?.addEventListener('change', () => {
    const song = audioEngine.selectSong(Number(songSelect.value), true);
    syncMusicUI();
    showToast(`已切換並播放：${song.title}`);
  });

  btnPrevSong?.addEventListener('click', () => {
    const song = audioEngine.prevSong();
    syncMusicUI();
    showToast(`已切換至上一首：${song.title}`);
  });

  btnNextSong?.addEventListener('click', () => {
    const song = audioEngine.nextSong();
    syncMusicUI();
    showToast(`已切換至下一首：${song.title}`);
  });

  // 9. 頂部音效開關按鈕
  const soundBtn = document.getElementById('btn-sound');
  soundBtn?.addEventListener('click', () => {
    const enabled = audioEngine.toggleSfx();
    soundBtn.classList.toggle('active', enabled);
    soundBtn.setAttribute('aria-pressed', String(enabled));
    const icon = soundBtn.querySelector('i');
    if (icon) {
      icon.className = enabled ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark';
    }
    showToast(enabled ? '已開啟互動音效' : '已關閉互動音效');
  });

  // 10. 施放 3D 煙火按鈕（連發三枚，不彈出提示條避免遮擋夜空煙火）
  document.getElementById('btn-firework')?.addEventListener('click', () => {
    document.getElementById('toast-message')?.classList.remove('show');
    spawnFirework();
    setTimeout(() => spawnFirework(), 260);
    setTimeout(() => spawnFirework(), 520);
  });

  // 11. 攝影棚（拍照／錄影取景預覽）初始化
  studioController = initCaptureStudio({
    getCanvas: () => renderer.domElement,
    renderNow: () => composer.render(),
    showToast,
    adjustCameraZoom: (factor) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    resetCamera: () => {
      camera.position.set(0, 5.4, 15.2);
      controls.target.set(0, 4.0, 0);
      controls.update();
    }
  });

  // 11b. 彩色文字煙火按鈕渲染、儲存自訂按鈕與自動輪播所選文字
  const fwContainer = document.getElementById('color-text-fireworks');
  const customFwForm = document.getElementById('custom-fw-form');
  const customFwInput = document.getElementById('custom-fw-input');
  const btnSaveFwText = document.getElementById('btn-save-fw-text');
  const btnAutoFw = document.getElementById('btn-auto-fw');
  const btnSelectAllFw = document.getElementById('btn-select-all-fw');
  const fwColorPalette = ['#ff6b8b', '#ffe066', '#00f5d4', '#ffb74d', '#80ffdb', '#e0aaff', '#4ea8de'];

  function renderTextFireworkButtons() {
    if (!fwContainer) return;
    fwContainer.innerHTML = state.textFireworkPresets
      .map((item) => {
        const delBtn = item.isCustom
          ? `<button type="button" class="fw-delete-btn" data-fw-action="delete" title="刪除此自訂文字按鈕"><i class="fa-solid fa-xmark"></i></button>`
          : '';
        return `
          <div class="fw-chip-wrap ${item.selected ? 'selected' : ''}" data-fw-id="${escapeHtml(item.id)}" style="--fw-color: ${escapeHtml(item.color)}">
            <button type="button" class="fw-select-toggle" data-fw-action="toggle" title="${item.selected ? '已選取自動輪播（點擊取消）' : '加入自動輪播'}">
              <i class="fa-solid ${item.selected ? 'fa-circle-check' : 'fa-circle'}"></i>
            </button>
            <button type="button" class="text-fw-btn" data-fw-action="fire" title="點擊立即施放此彩色文字煙火">${escapeHtml(item.text)}</button>
            ${delBtn}
          </div>`;
      })
      .join('');
    updateSelectAllFwLabel();
  }
  window.__renderTextFireworkButtons = renderTextFireworkButtons;

  function updateSelectAllFwLabel() {
    if (!btnSelectAllFw) return;
    const allSelected = state.textFireworkPresets.length > 0 && state.textFireworkPresets.every((p) => p.selected);
    btnSelectAllFw.innerHTML = allSelected
      ? '<i class="fa-solid fa-ban"></i> 取消全選'
      : '<i class="fa-solid fa-check-double"></i> 全選';
  }

  function stopAutoTextFireworks() {
    state.autoTextFireworks = false;
    if (autoFwTimer) {
      clearInterval(autoFwTimer);
      autoFwTimer = null;
    }
    if (btnAutoFw) {
      btnAutoFw.classList.remove('active');
      btnAutoFw.innerHTML = '<i class="fa-solid fa-play"></i> 自動輪播所選';
    }
  }
  window.__stopAutoTextFireworks = stopAutoTextFireworks;

  function fireNextSelectedTextFirework() {
    const selectedList = state.textFireworkPresets.filter((p) => p.selected);
    if (selectedList.length === 0) {
      stopAutoTextFireworks();
      return;
    }
    const item = selectedList[autoFwPlayCursor % selectedList.length];
    autoFwPlayCursor = (autoFwPlayCursor + 1) % selectedList.length;
    spawnTextFirework(item.text, item.color);
  }

  function toggleAutoTextFireworks() {
    if (state.autoTextFireworks) {
      stopAutoTextFireworks();
      showToast('已停止自動輪播文字煙火');
      return;
    }
    const selectedList = state.textFireworkPresets.filter((p) => p.selected);
    if (selectedList.length === 0) {
      showToast('請先點選文字左側圓點，勾選至少一組要輪播的文字煙火！');
      return;
    }
    state.autoTextFireworks = true;
    autoFwPlayCursor = 0;
    if (btnAutoFw) {
      btnAutoFw.classList.add('active');
      btnAutoFw.innerHTML = '<i class="fa-solid fa-stop"></i> 停止輪播';
    }
    fireNextSelectedTextFirework();
    autoFwTimer = setInterval(fireNextSelectedTextFirework, 950);
  }

  fwContainer?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fw-action]');
    if (!btn) return;
    const wrap = btn.closest('.fw-chip-wrap');
    const id = wrap?.dataset.fwId;
    const idx = state.textFireworkPresets.findIndex((p) => p.id === id);
    if (idx === -1) return;

    const action = btn.dataset.fwAction;
    if (action === 'fire') {
      spawnTextFirework(state.textFireworkPresets[idx].text, state.textFireworkPresets[idx].color);
    } else if (action === 'toggle') {
      state.textFireworkPresets[idx].selected = !state.textFireworkPresets[idx].selected;
      renderTextFireworkButtons();
    } else if (action === 'delete') {
      state.textFireworkPresets.splice(idx, 1);
      renderTextFireworkButtons();
      showToast('已刪除該自訂文字煙火按鈕');
    }
  });

  btnSaveFwText?.addEventListener('click', () => {
    const val = (customFwInput?.value || '').trim();
    if (!val) {
      showToast('請先輸入想儲存的煙火文字');
      customFwInput?.focus();
      return;
    }
    const color = fwColorPalette[state.textFireworkPresets.length % fwColorPalette.length];
    state.textFireworkPresets.push({
      id: `fw-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      text: val,
      color,
      selected: true,
      isCustom: true
    });
    customFwInput.value = '';
    renderTextFireworkButtons();
    spawnTextFirework(val, color);
  });

  customFwForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = customFwInput.value.trim();
    if (!val) return;
    const c = fwColorPalette[Math.floor(Math.random() * fwColorPalette.length)];
    spawnTextFirework(val, c);
    customFwInput.value = '';
  });

  btnAutoFw?.addEventListener('click', toggleAutoTextFireworks);
  btnSelectAllFw?.addEventListener('click', () => {
    const allSelected = state.textFireworkPresets.every((p) => p.selected);
    state.textFireworkPresets.forEach((p) => {
      p.selected = !allSelected;
    });
    renderTextFireworkButtons();
  });

  renderTextFireworkButtons();

  // 11c. 匯出／匯入設定 JSON 與一鍵清除所有設定
  document.getElementById('btn-export-json')?.addEventListener('click', exportAllSettingsJson);
  const inputImportJson = document.getElementById('input-import-json');
  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    inputImportJson?.click();
  });
  inputImportJson?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        importAllSettingsJson(parsed);
      } catch (_) {
        showToast('匯入失敗：JSON 檔案格式不正確');
      }
      inputImportJson.value = '';
    };
    reader.readAsText(file, 'utf-8');
  });

  document.getElementById('btn-reset-all')?.addEventListener('click', resetAllSettings);

  // 12. 控制臺開關與標題列自由拖曳（桌機與行動裝置皆適用）
  const panel = document.getElementById('control-panel');
  const panelHeader = panel?.querySelector('.panel-header');
  const togglePanelBtn = document.getElementById('btn-toggle-panel');
  const closePanelBtn = document.getElementById('btn-close-panel');

  const isDrawerViewport = () => window.innerWidth <= 980;

  function syncPanelBtnState() {
    if (!panel || !togglePanelBtn) return;
    const isVisible = isDrawerViewport()
      ? panel.classList.contains('open')
      : !panel.classList.contains('collapsed');
    togglePanelBtn.classList.toggle('active', isVisible);
    togglePanelBtn.setAttribute('aria-expanded', String(isVisible));
  }

  syncPanelBtnState();
  window.addEventListener('resize', syncPanelBtnState);

  togglePanelBtn?.addEventListener('click', () => {
    if (!panel) return;
    if (isDrawerViewport()) {
      panel.classList.toggle('open');
      panel.classList.remove('collapsed');
    } else {
      panel.classList.toggle('collapsed');
    }
    syncPanelBtnState();
  });

  closePanelBtn?.addEventListener('click', () => {
    if (!panel) return;
    panel.classList.remove('open');
    if (!isDrawerViewport()) {
      panel.classList.add('collapsed');
    }
    syncPanelBtnState();
  });

  if (panel && panelHeader) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseLeft = 0;
    let baseTop = 0;

    const stopPanelDrag = () => {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('dragging');
    };

    panelHeader.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      panel.classList.add('dragging');
      const rect = panel.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      baseLeft = rect.left;
      baseTop = rect.top;
      panelHeader.setPointerCapture?.(e.pointerId);
    });

    panelHeader.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = panel.getBoundingClientRect();
      const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
      const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
      const nextLeft = Math.min(maxLeft, Math.max(8, baseLeft + (e.clientX - startX)));
      const nextTop = Math.min(maxTop, Math.max(8, baseTop + (e.clientY - startY)));
      panel.style.left = `${nextLeft}px`;
      panel.style.top = `${nextTop}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    });

    panelHeader.addEventListener('pointerup', stopPanelDrag);
    panelHeader.addEventListener('pointercancel', stopPanelDrag);
  }

  // 13. 禮物祝福彈窗關閉
  const blessingModal = document.getElementById('blessing-modal');
  const closeBlessing = () => blessingModal?.classList.add('hidden');
  document.getElementById('btn-close-blessing')?.addEventListener('click', closeBlessing);
  document.getElementById('btn-ok-blessing')?.addEventListener('click', closeBlessing);
  blessingModal?.addEventListener('click', (e) => {
    if (e.target === blessingModal) closeBlessing();
  });

  // 14. 許願彈窗互動（支援署名、編輯修改、刪除、匯出許願卡片）
  const wishModal = document.getElementById('wish-modal');
  const wishForm = document.getElementById('wish-form');
  const wishInput = document.getElementById('wish-input');
  const wishAuthorInput = document.getElementById('wish-author-input');
  const wishHistory = document.getElementById('wish-history');
  const wishBanner = document.getElementById('wish-banner');
  const wishBannerText = document.getElementById('wish-banner-text');
  const btnWishSubmit = document.getElementById('btn-wish-submit');
  const btnWishCancelEdit = document.getElementById('btn-wish-cancel-edit');
  let bannerTimer = null;
  let editingWishId = null;

  function setWishThemeUI(themeKey) {
    state.selectedWishTheme = themeKey || 'gold';
    document.querySelectorAll('.wish-color-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.wishTheme === state.selectedWishTheme);
    });
  }

  function resetWishFormMode() {
    editingWishId = null;
    if (wishInput) wishInput.value = '';
    if (wishAuthorInput) wishAuthorInput.value = '';
    setWishThemeUI('gold');
    if (btnWishSubmit) btnWishSubmit.innerHTML = '<i class="fa-solid fa-thumbtack"></i> 掛上聖誕樹';
    btnWishCancelEdit?.classList.add('hidden');
  }

  function startEditWish(wishObj) {
    if (!wishObj) return;
    editingWishId = wishObj.id;
    if (wishInput) wishInput.value = wishObj.text;
    if (wishAuthorInput) wishAuthorInput.value = wishObj.author || '';
    setWishThemeUI(wishObj.theme || 'gold');
    if (btnWishSubmit) btnWishSubmit.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> 儲存修改';
    btnWishCancelEdit?.classList.remove('hidden');
    wishModal?.classList.remove('hidden');
    setTimeout(() => wishInput?.focus(), 80);
  }

  function renderWishHistory() {
    if (!wishHistory) return;
    if (state.wishes.length === 0) {
      wishHistory.innerHTML = '';
      return;
    }
    wishHistory.innerHTML = state.wishes
      .map((w) => {
        const authorHtml = w.author
          ? `<span class="wish-item-author">— ${escapeHtml(w.author)}</span>`
          : '';
        return `
          <div class="wish-item" data-wish-id="${escapeHtml(w.id)}">
            <div class="wish-item-main">
              <div class="wish-item-text">
                <i class="fa-solid fa-star"></i>
                <span>${escapeHtml(w.text)}</span>
              </div>
              ${authorHtml}
            </div>
            <div class="wish-item-actions">
              <button type="button" class="wish-mini-btn" data-wish-action="export" title="匯出許願卡片 PNG">
                <i class="fa-solid fa-image"></i>
              </button>
              <button type="button" class="wish-mini-btn" data-wish-action="edit" title="編輯修改此願望">
                <i class="fa-solid fa-pen-to-square"></i>
              </button>
              <button type="button" class="wish-mini-btn danger" data-wish-action="delete" title="刪除此願望">
                <i class="fa-solid fa-trash-can"></i>
              </button>
            </div>
          </div>`;
      })
      .join('');
  }
  window.__renderWishHistory = renderWishHistory;

  // 許願清單操作事件委派（匯出卡片 / 編輯 / 刪除）
  wishHistory?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wish-action]');
    if (!btn) return;
    const itemEl = btn.closest('.wish-item');
    const wishId = itemEl?.dataset.wishId;
    const wishObj = state.wishes.find((w) => w.id === wishId);
    if (!wishObj) return;

    const action = btn.dataset.wishAction;
    if (action === 'export') {
      exportWishCardImage(wishObj);
    } else if (action === 'edit') {
      startEditWish(wishObj);
    } else if (action === 'delete') {
      if (editingWishId === wishId) resetWishFormMode();
      deleteWishById(wishId);
    }
  });

  // 祝福檢視彈窗上的「匯出許願卡」與「編輯願望」按鈕
  document.getElementById('btn-blessing-export-card')?.addEventListener('click', () => {
    if (activeBlessingWish) exportWishCardImage(activeBlessingWish);
  });
  document.getElementById('btn-blessing-edit-wish')?.addEventListener('click', () => {
    const target = activeBlessingWish;
    closeBlessing();
    if (target) startEditWish(target);
  });

  document.getElementById('btn-wish')?.addEventListener('click', () => {
    renderWishHistory();
    wishModal?.classList.remove('hidden');
    setTimeout(() => wishInput?.focus(), 100);
  });

  const closeWish = () => {
    wishModal?.classList.add('hidden');
    resetWishFormMode();
  };
  document.getElementById('btn-close-wish')?.addEventListener('click', closeWish);
  btnWishCancelEdit?.addEventListener('click', resetWishFormMode);
  wishModal?.addEventListener('click', (e) => {
    if (e.target === wishModal) closeWish();
  });

  // 許願牌顏色切換
  document.querySelectorAll('.wish-color-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      setWishThemeUI(chip.dataset.wishTheme || 'gold');
    });
  });

  wishForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = wishInput.value.trim();
    const author = (wishAuthorInput?.value || '').trim();
    if (!text) return;

    if (editingWishId) {
      // 編輯既有願望並更新樹上吊牌
      const target = state.wishes.find((w) => w.id === editingWishId);
      if (target) {
        target.text = text;
        target.author = author;
        target.theme = state.selectedWishTheme;
        updateWishTagOnTree(target);
        renderWishHistory();
        resetWishFormMode();
        notifyWishesChanged();
        showToast('已更新願望內容與樹上 3D 許願吊牌！');
      }
      return;
    }

    // 新增願望並掛上聖誕樹
    const newWish = {
      id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      author,
      theme: state.selectedWishTheme
    };
    state.wishes.unshift(newWish);
    resetWishFormMode();
    renderWishHistory();
    wishModal?.classList.add('hidden');

    hangWishOnTree(newWish);
    spawnFirework();
    notifyWishesChanged();

    if (wishBanner && wishBannerText) {
      const signSuffix = author ? `（— ${author}）` : '';
      wishBannerText.textContent = `已將願望掛上樹：${text}${signSuffix}`;
      wishBanner.classList.remove('hidden');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => wishBanner.classList.add('hidden'), 4600);
    }
  });
}

// ========================================================
// 匯出／匯入完整 JSON 設定檔（含主題、燈效、音樂、所有裝飾與許願）
// ========================================================
function exportAllSettingsJson() {
  const payload = {
    app: 'ChristmasTreeShen',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      theme: state.theme,
      lightMode: state.lightMode,
      snowLevel: state.snowLevel,
      santaEnabled: state.santaEnabled,
      autoRotate: state.autoRotate,
      songIndex: audioEngine.currentSongIndex
    },
    ornaments: state.placedOrnaments.map((o) => ({
      type: o.userData.type || 'bauble',
      position: [
        Number(o.position.x.toFixed(4)),
        Number(o.position.y.toFixed(4)),
        Number(o.position.z.toFixed(4))
      ]
    })),
    snowmen: state.snowmen.map((sm) => ({
      scarfColor: sm.userData.scarfColor,
      hatStyle: sm.userData.hatStyle,
      position: [Number(sm.position.x.toFixed(4)), Number(sm.position.z.toFixed(4))]
    })),
    textFireworkPresets: state.textFireworkPresets.map((p) => ({ ...p })),
    wishes: state.wishes.map((w) => {
      const tag = state.wishTags.find((t) => t.userData.wishId === w.id);
      return {
        id: w.id,
        text: w.text,
        author: w.author || '',
        theme: w.theme || 'gold',
        position: tag
          ? [
              Number(tag.position.x.toFixed(4)),
              Number(tag.position.y.toFixed(4)),
              Number(tag.position.z.toFixed(4))
            ]
          : null
      };
    })
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `ChristmasTreeShen-config-${Date.now()}.json`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  audioEngine.playPlaceOrnament();
  showToast('已匯出完整設定與許願 JSON 檔！');
}

function importAllSettingsJson(data) {
  if (!data || typeof data !== 'object') {
    showToast('無效的設定檔內容');
    return;
  }

  // 清空目前樹上裝飾、雪人與許願吊牌
  while (state.placedOrnaments.length > 0) {
    treeGroup.remove(state.placedOrnaments.pop());
  }
  while (state.wishTags.length > 0) {
    treeGroup.remove(state.wishTags.pop());
  }
  while (state.snowmen.length > 0) {
    scene.remove(state.snowmen.pop());
  }
  state.wishes = [];

  // 1. 還原環境設定
  const cfg = data.settings || {};
  if (cfg.theme && THEMES[cfg.theme]) {
    applyTheme(cfg.theme);
    document.querySelectorAll('.theme-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.theme === cfg.theme);
    });
  }
  if (cfg.lightMode && ['twinkle', 'wave', 'rainbow'].includes(cfg.lightMode)) {
    state.lightMode = cfg.lightMode;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.lightMode === cfg.lightMode);
    });
  }
  if (typeof cfg.snowLevel === 'number') {
    state.snowLevel = Math.max(0, Math.min(2, Math.round(cfg.snowLevel)));
    const snowBtn = document.getElementById('btn-snow');
    const labels = ['飄雪：關閉', '飄雪：浪漫', '飄雪：暴雪'];
    if (snowBtn) {
      snowBtn.innerHTML = `<i class="fa-solid fa-snowflake"></i> ${labels[state.snowLevel]}`;
      snowBtn.classList.toggle('active', state.snowLevel > 0);
    }
  }
  if (typeof cfg.santaEnabled === 'boolean') {
    state.santaEnabled = cfg.santaEnabled;
    document.getElementById('btn-santa')?.classList.toggle('active', state.santaEnabled);
  }
  if (typeof cfg.autoRotate === 'boolean') {
    state.autoRotate = cfg.autoRotate;
    document.getElementById('btn-rotate')?.classList.toggle('active', state.autoRotate);
  }
  if (typeof cfg.songIndex === 'number') {
    audioEngine.selectSong(cfg.songIndex, false);
    const songSelect = document.getElementById('song-select');
    if (songSelect) songSelect.value = String(audioEngine.currentSongIndex);
  }

  // 2. 還原所有 3D 裝飾品
  if (Array.isArray(data.ornaments)) {
    const validTypes = new Set(['bauble', 'star', 'candy', 'bell', 'gift']);
    data.ornaments.forEach((item) => {
      if (!item || !Array.isArray(item.position) || item.position.length !== 3) return;
      const type = validTypes.has(item.type) ? item.type : 'bauble';
      const ornament = createOrnamentMesh(type);
      const localPos = new THREE.Vector3(item.position[0], item.position[1], item.position[2]);
      ornament.position.copy(localPos);
      const outward = new THREE.Vector3(localPos.x, 0, localPos.z).normalize();
      ornament.lookAt(localPos.clone().add(outward));
      ornament.userData.popProgress = 1;
      ornament.scale.setScalar(1);
      treeGroup.add(ornament);
      state.placedOrnaments.push(ornament);
    });
  }
  updateOrnamentCount();

  // 3. 還原所有雪人與自訂文字煙火按鈕
  if (Array.isArray(data.snowmen)) {
    data.snowmen.forEach((sm) => addSnowman(sm, true));
  }
  updateSnowmanBtnLabel();

  if (Array.isArray(data.textFireworkPresets) && data.textFireworkPresets.length > 0) {
    state.textFireworkPresets = data.textFireworkPresets
      .filter((p) => p && typeof p.text === 'string' && p.text.trim())
      .map((p, idx) => ({
        id: p.id || `fw-imp-${idx}-${Date.now()}`,
        text: p.text.trim(),
        color: p.color || '#ffd166',
        selected: Boolean(p.selected),
        isCustom: Boolean(p.isCustom)
      }));
    window.__renderTextFireworkButtons?.();
  }

  // 4. 還原所有許願與樹上 3D 許願吊牌
  if (Array.isArray(data.wishes)) {
    data.wishes.forEach((w) => {
      if (!w || typeof w.text !== 'string' || !w.text.trim()) return;
      const wishObj = {
        id: w.id || `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: w.text.trim(),
        author: typeof w.author === 'string' ? w.author.trim() : '',
        theme: WISH_TAG_THEMES[w.theme] ? w.theme : 'gold'
      };
      state.wishes.push(wishObj);
      hangWishOnTree(wishObj, w.position || null, true);
    });
  }
  if (typeof window.__renderWishHistory === 'function') {
    window.__renderWishHistory();
  }
  notifyWishesChanged();

  audioEngine.playStarMagic();
  showToast(`已成功匯入設定（${state.placedOrnaments.length} 個裝飾、${state.wishes.length} 個願望）！`);
}

/** 一鍵清除所有設定並恢復預設狀態 */
function resetAllSettings() {
  // 清空所有裝飾品、雪人與樹上許願吊牌
  while (state.placedOrnaments.length > 0) {
    treeGroup.remove(state.placedOrnaments.pop());
  }
  while (state.wishTags.length > 0) {
    treeGroup.remove(state.wishTags.pop());
  }
  while (state.snowmen.length > 0) {
    scene.remove(state.snowmen.pop());
  }
  state.wishes = [];
  state.textFireworkPresets = DEFAULT_TEXT_FIREWORKS.map((item) => ({ ...item }));
  window.__stopAutoTextFireworks?.();
  window.__renderTextFireworkButtons?.();
  updateOrnamentCount();
  updateSnowmanBtnLabel();

  const wishHistory = document.getElementById('wish-history');
  if (wishHistory) wishHistory.innerHTML = '';
  document.getElementById('wish-banner')?.classList.add('hidden');

  // 恢復預設狀態與主題
  state.selectedOrnament = 'bauble';
  state.selectedWishTheme = 'gold';
  state.lightMode = 'twinkle';
  state.snowLevel = 1;
  state.santaEnabled = true;
  state.autoRotate = true;
  state.starMagicTime = 0;

  applyTheme('classic');

  // 重置音效與八音盒（恢復第一首並停止播放）
  audioEngine.selectSong(0, false);
  audioEngine.stopMusic();
  audioEngine.sfxEnabled = true;

  // 同步所有 UI 按鈕狀態
  const canvasContainer = document.getElementById('canvas-container');
  canvasContainer?.classList.remove('removing');
  canvasContainer?.classList.add('decorating');
  document.querySelectorAll('.ornament-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ornament === 'bauble');
  });
  document.querySelectorAll('.theme-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.theme === 'classic');
  });
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.lightMode === 'twinkle');
  });
  document.querySelectorAll('.wish-color-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.wishTheme === 'gold');
  });

  document.getElementById('btn-santa')?.classList.add('active');
  const snowBtn = document.getElementById('btn-snow');
  if (snowBtn) {
    snowBtn.innerHTML = '<i class="fa-solid fa-snowflake"></i> 飄雪：浪漫';
    snowBtn.classList.add('active');
  }
  document.getElementById('btn-rotate')?.classList.add('active');

  const musicBtn = document.getElementById('btn-music');
  if (musicBtn) {
    musicBtn.classList.remove('active');
    musicBtn.setAttribute('aria-pressed', 'false');
  }
  const songSelect = document.getElementById('song-select');
  if (songSelect) songSelect.value = '0';
  const btnPlaySong = document.getElementById('btn-play-song');
  if (btnPlaySong) {
    btnPlaySong.classList.remove('active');
    btnPlaySong.innerHTML = '<i class="fa-solid fa-play"></i> 播放';
  }
  const soundBtn = document.getElementById('btn-sound');
  if (soundBtn) {
    soundBtn.classList.add('active');
    soundBtn.setAttribute('aria-pressed', 'true');
    const icon = soundBtn.querySelector('i');
    if (icon) icon.className = 'fa-solid fa-volume-high';
  }

  // 重設相機視角與吉祥物位置
  camera.position.set(0, 5.2, 13.8);
  controls.target.set(0, 3.6, 0);
  controls.update();
  resetMascotPosition();
  studioController?.closeStudio();
  notifyWishesChanged();

  showToast('已一鍵清除所有設定，恢復最初潔淨狀態！');
}

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// ========================================================
// 啟動應用程式（自動依 ?host=<roomId> 切換主控端／參與者端）
// ========================================================
function initRealtimeBridge(hostRoomId) {
  if (hostRoomId) {
    // 參與者端（手機掃碼加入）
    document.body.classList.add('participant-mode');
    document.getElementById('participant-view')?.classList.remove('hidden');

    let rt = null;
    const pUI = initParticipantUI({
      onSendWish: (wishPayload) => rt?.sendWish(wishPayload),
      onSendFirework: (fwPayload) => rt?.sendFirework(fwPayload),
      onReconnect: () => rt?.reconnect(),
      onProfileChange: () => rt?.notifyProfileUpdate()
    });

    rt = createParticipantRealtime({
      roomId: hostRoomId,
      getParticipantMeta: () => pUI.getMeta(),
      onSyncState: (syncedState) => pUI.renderSyncedState(syncedState),
      onStatusChange: (status) => pUI.updateStatus(status),
      onAckSuccess: (_msgId, actionName) => pUI.showAckSuccess(actionName),
      onAckFailed: () => pUI.showAckFailed()
    });
    rt.init();
    return;
  }

  // 主控端（老師／主辦方大屏）
  let currentRoomId = getOrCreateHostRoomId();
  let hostUI = null;

  const getSyncState = () => ({
    showNames: state.showWishNames,
    wishes: state.wishes.map((w) => ({
      id: w.id,
      text: w.text,
      author: state.showWishNames ? (w.author || '') : '',
      theme: w.theme || 'gold'
    }))
  });

  const hostRealtime = createHostRealtime({
    roomId: currentRoomId,
    getSyncState,
    onParticipantWish: ({ text, author, theme }) => {
      if (!text) return;
      const validTheme = WISH_TAG_THEMES[theme] ? theme : 'gold';
      const newWish = {
        id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        author: author || '',
        theme: validTheme
      };
      state.wishes.unshift(newWish);
      hangWishOnTree(newWish);
      spawnFirework();
      window.__renderWishHistory?.();

      const displayAuthor = state.showWishNames && author ? `（— ${author}）` : '';
      const wishBanner = document.getElementById('wish-banner');
      const wishBannerText = document.getElementById('wish-banner-text');
      if (wishBanner && wishBannerText) {
        wishBannerText.textContent = `收到新願望：${text}${displayAuthor}`;
        wishBanner.classList.remove('hidden');
        setTimeout(() => wishBanner.classList.add('hidden'), 4600);
      }

      hostUI?.pulseFabNotice(`新願望：${text}`);
      hostUI?.updateStats();
      hostRealtime.broadcastSync();
    },
    onParticipantFirework: ({ author }) => {
      spawnFirework();
      const namePart = state.showWishNames && author ? `${author} ` : '有夥伴';
      showToast(`${namePart}從手機送來祝福煙火！`);
    },
    onPresenceChange: (presence) => {
      hostUI?.updateStats(presence);
    }
  });

  hostUI = initHostRoomUI({
    getRoomId: () => currentRoomId,
    setRoomId: (code) => {
      currentRoomId = code;
      saveHostRoomId(code);
    },
    getWishes: () => state.wishes,
    getShowNames: () => state.showWishNames,
    setShowNames: (val) => {
      state.showWishNames = val;
      hostRealtime.broadcastSync();
    },
    onDeleteWish: (wishId) => deleteWishById(wishId),
    onRerollRoom: (nextCode) => hostRealtime.switchRoom(nextCode),
    showToast
  });

  window.__broadcastRealtimeSync = () => hostRealtime.broadcastSync();
  window.__updateRealtimeStats = () => hostUI?.updateStats();

  hostRealtime.start();
}

function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const hostRoomId = (params.get('host') || '').trim();

  initScene();
  if (!hostRoomId) {
    bindUI();
  }
  initMascot();
  animate();
  initRealtimeBridge(hostRoomId);

  // 隱藏載入遮罩並顯示歡迎提示
  const loading = document.getElementById('loading-overlay');
  if (loading) {
    setTimeout(() => {
      loading.classList.add('fade-out');
      if (!hostRoomId) {
        showToast('歡迎來到 ChristmasTreeShen！點彩色字放煙火、掛上專屬許願牌！');
      }
    }, 450);
  }
}

bootstrap();
