import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

// ------------------------------------------------------------
// Scene & Renderer Setup
// ------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc6ddd4);
scene.fog = new THREE.Fog(0xc6ddd4, 85, 185);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 350);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.body.prepend(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xfff8e9, 0x839b91, 2.15);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe4b8, 3.1);
sun.position.set(-30, 55, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -75;
sun.shadow.camera.right = 75;
sun.shadow.camera.top = 75;
sun.shadow.camera.bottom = -75;
scene.add(sun);

const mat = (color, roughness = 0.88, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

const sea = new THREE.Mesh(
  new THREE.PlaneGeometry(380, 380),
  new THREE.MeshStandardMaterial({ color: 0xc6ddd4, roughness: 1 })
);
sea.rotation.x = -Math.PI / 2;
sea.position.y = -2.5;
scene.add(sea);

// Collision boxes for buildings and solid props: { minX, maxX, minZ, maxZ }
const colliders = [];
const nightWindowMats = [];
const nightLampMats = [];
const nightPointLights = [];

function registerCollider(worldX, worldZ, w, d, pad = 0.45) {
  colliders.push({
    minX: worldX - w / 2 - pad,
    maxX: worldX + w / 2 + pad,
    minZ: worldZ - d / 2 - pad,
    maxZ: worldZ + d / 2 + pad
  });
}

function box(parent, w, h, d, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts.roughness ?? 0.88, opts.matOpts || {}));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  if (opts.collide && opts.island) {
    registerCollider(opts.island.x + x, opts.island.z + z, w, d, opts.pad ?? 0.45);
  }
  return m;
}

function cylinder(parent, rt, rb, h, color, x, y, z, segments = 8, opts = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), mat(color, 0.88));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  if (opts.collide && opts.island) {
    const r = Math.max(rt, rb);
    registerCollider(opts.island.x + x, opts.island.z + z, r * 2, r * 2, opts.pad ?? 0.4);
  }
  return m;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeSpriteBadge(text, subtext, x, y, z, parent, accent = "#df8050", scaleX = 7.3, scaleY = 1.85) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(255,255,250,.97)";
  roundRect(ctx, 12, 20, 488, 88, 44);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(57, 64, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 22px Arial";
  ctx.textAlign = "center";
  ctx.fillText(subtext, 57, 71);
  ctx.fillStyle = "#42564d";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(text, 105, 75);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.set(x, y, z);
  sprite.scale.set(scaleX, scaleY, 1);
  parent.add(sprite);
  return sprite;
}

function makeGlowWindow(parent, w, h, d, x, y, z, island) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color: 0x9fc6c1,
      emissive: 0xffc86b,
      emissiveIntensity: 0,
      roughness: 0.4
    })
  );
  m.position.set(x, y, z);
  parent.add(m);
  nightWindowMats.push(m.material);

  const pLight = new THREE.PointLight(0xffbe55, 0, 9);
  pLight.position.set(x, y + 0.4, z + (z >= 0 ? 0.8 : -0.8));
  parent.add(pLight);
  nightPointLights.push(pLight);
  if (island) {
    pLight.position.set(x, y + 0.4, z + (z >= 0 ? 0.8 : -0.8));
  }
  return m;
}

// ------------------------------------------------------------
// Five Floating Islands with Hazard Stripes, Buildings & Lights
// ------------------------------------------------------------
const islandDefs = [
  { id: "taiwan", name: "台灣中央島", label: "學校", num: "01", x: 0, z: 0, color: 0xb9d49a, kind: "school" },
  { id: "yokohama", name: "日本橫濱基地", label: "橫濱鋼彈基地", num: "02", x: 0, z: -19, color: 0xe7d9aa, kind: "gundam" },
  { id: "tokyo", name: "日本東京基地", label: "東京研究所", num: "03", x: 19, z: 0, color: 0xe7d9aa, kind: "palace" },
  { id: "fukuoka", name: "日本福岡基地", label: "淡水老街", num: "04", x: 0, z: 19, color: 0xe7d9aa, kind: "market" },
  { id: "china", name: "中國鋼彈基地", label: "紅磚基地", num: "05", x: -19, z: 0, color: 0xe7d9aa, kind: "china" }
];
const islands = new Map();

function tree(parent, x, z, scale = 1, island = null) {
  cylinder(parent, 0.18 * scale, 0.28 * scale, 0.8 * scale, 0x8d694d, x, 0.65 * scale, z, 7, {
    collide: !!island,
    island,
    pad: 0.35
  });
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.95 * scale, 9, 7), mat(0x83ad72));
  crown.position.set(x, 1.55 * scale, z);
  crown.scale.y = 1.1;
  crown.castShadow = true;
  parent.add(crown);
  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.65 * scale, 8, 6), mat(0xa5c68b));
  crown2.position.set(x - 0.3 * scale, 1.95 * scale, z + 0.1 * scale);
  parent.add(crown2);
}

function lamp(parent, x, z) {
  cylinder(parent, 0.035, 0.05, 1.15, 0x4e5148, x, 0.78, z, 6);
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffe5a2,
    emissive: 0xffb84d,
    emissiveIntensity: 0.15,
    roughness: 0.3
  });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), glowMat);
  glow.position.set(x, 1.4, z);
  parent.add(glow);
  nightLampMats.push(glowMat);
}

function buildIslandStation(g, def) {
  // Place a small station platform & shelter on each island's outer edge
  let sx = 0;
  let sz = 0;
  let rotY = 0;
  if (def.id === "taiwan") { sx = 5.4; sz = 5.4; rotY = 0; }
  if (def.id === "yokohama") { sx = 5.4; sz = -5.6; rotY = 0; }
  if (def.id === "tokyo") { sx = 5.6; sz = 5.4; rotY = Math.PI / 2; }
  if (def.id === "fukuoka") { sx = -5.4; sz = 5.6; rotY = 0; }
  if (def.id === "china") { sx = -5.6; sz = -5.4; rotY = Math.PI / 2; }

  const st = new THREE.Group();
  st.position.set(sx, 0.24, sz);
  st.rotation.y = rotY;
  g.add(st);

  // Station platform deck
  box(st, 3.4, 0.22, 2.2, 0x7b878c, 0, 0.11, 0);
  box(st, 3.45, 0.06, 0.22, 0xf3c84b, 0, 0.24, 1.0);
  // Shelter pillars and roof
  cylinder(st, 0.06, 0.06, 1.6, 0x4b585e, -1.3, 0.9, -0.7, 6);
  cylinder(st, 0.06, 0.06, 1.6, 0x4b585e, 1.3, 0.9, -0.7, 6);
  box(st, 3.2, 0.14, 1.5, 0x3b6c94, 0, 1.75, -0.55);
  makeGlowWindow(st, 2.2, 0.12, 0.4, 0, 1.66, -0.55, def);
  makeSpriteBadge(`${def.name}車站`, "站", 0, 2.75, -0.5, st, "#3b6c94", 5.6, 1.4);
  lamp(st, 1.3, 0.65);

  return {
    worldX: def.x + sx,
    worldZ: def.z + sz,
    name: `${def.name}車站`
  };
}

const stations = [];

function decorateIsland(g, def) {
  const kind = def.kind;
  if (kind === "school") {
    box(g, 7.2, 2.8, 4.6, 0xe8dfc7, 0, 1.75, -2.4, { collide: true, island: def, pad: 0.55 });
    box(g, 7.8, 0.55, 5.2, 0xe9a45e, 0, 3.35, -2.4);
    box(g, 6.6, 0.22, 4.6, 0xffc47c, 0, 3.72, -2.4);
    for (let i = 0; i < 4; i++) {
      makeGlowWindow(g, 0.72, 0.95, 0.14, -2.7 + i * 1.8, 1.8, -0.05, def);
    }
    box(g, 1.05, 1.7, 0.16, 0x936c4d, 0, 1.25, 0.01);
    tree(g, -6.2, -5.2, 1.05, def);
    tree(g, 6.2, -5.2, 1.0, def);
    tree(g, -6.2, 5.5, 0.85, def);
    box(g, 1.8, 0.18, 0.55, 0x9b7653, -3.5, 0.55, 4.5, { collide: true, island: def, pad: 0.3 });
    lamp(g, -6.8, 1.5);
    lamp(g, 6.8, -4.5);
  }
  if (kind === "gundam") {
    box(g, 7.4, 2.5, 5.8, 0xc94d2e, 0.4, 1.55, -1.2, { collide: true, island: def, pad: 0.55 });
    box(g, 7.9, 0.5, 6.3, 0xe16c43, 0.4, 3.0, -1.2);
    box(g, 2.5, 1.0, 2.1, 0x763d2d, 0.4, 3.75, -1.2);
    box(g, 2.0, 0.12, 1.7, 0xf0a15c, 0.4, 4.3, -1.2);
    box(g, 1.1, 1.5, 0.15, 0x573b31, -0.9, 1.05, 1.75);
    for (let i = 0; i < 3; i++) {
      makeGlowWindow(g, 0.6, 0.85, 0.14, -2.3 + i * 1.5, 1.8, 1.76, def);
    }
    cylinder(g, 0.045, 0.045, 1.8, 0x776f5a, 4.8, 1.1, -4.8, 6, { collide: true, island: def, pad: 0.25 });
    const flag = box(g, 0.9, 0.48, 0.05, 0x4c83a3, 5.25, 2.0, -4.8);
    flag.rotation.y = 0.15;
    box(g, 3.0, 0.35, 2.2, 0x8e8d79, -5, 0.42, 4.8, { collide: true, island: def, pad: 0.35 });
    lamp(g, -3.5, 4.5);
    lamp(g, 4.5, 4.5);
  }
  if (kind === "palace") {
    box(g, 7.2, 2.4, 5.0, 0xf2e9d7, 0, 1.5, -1.2, { collide: true, island: def, pad: 0.55 });
    box(g, 7.8, 0.55, 5.6, 0xe7a66d, 0, 2.95, -1.2);
    box(g, 7.2, 0.2, 5.1, 0xffc98a, 0, 3.32, -1.2);
    for (let i = 0; i < 4; i++) {
      makeGlowWindow(g, 0.65, 1.15, 0.16, -2.5 + i * 1.65, 1.55, 1.35, def);
    }
    tree(g, 5.2, 4.8, 1.1, def);
    tree(g, -5.2, 5.0, 0.85, def);
    box(g, 2, 0.2, 0.65, 0x9b7653, -5, 0.5, -5, { collide: true, island: def, pad: 0.3 });
    lamp(g, 6.8, 0);
    lamp(g, -6.5, 0);
  }
  if (kind === "market") {
    for (let i = 0; i < 3; i++) {
      const x = -5 + i * 5;
      box(g, 4.2, 2.3, 3.4, 0xb75f3e, x, 1.45, -1.8, { collide: true, island: def, pad: 0.5 });
      box(g, 4.5, 0.38, 3.7, i === 1 ? 0x6e6554 : 0xe18b55, x, 2.8, -1.8);
      makeGlowWindow(g, 3.6, 0.24, 0.16, x, 2.1, -0.05, def);
      for (let j = 0; j < 2; j++) {
        makeGlowWindow(g, 0.85, 0.8, 0.14, x - 1.1 + j * 2.2, 1.65, -0.06, def);
      }
      box(g, 1.1, 0.7, 0.8, 0xe8c47c, x, 1.0, 0.45, { collide: true, island: def, pad: 0.3 });
    }
    for (let i = 0; i < 4; i++) {
      lamp(g, -7 + i * 4, 5.4);
    }
    tree(g, 7, -5, 0.8, def);
  }
  if (kind === "china") {
    box(g, 7.2, 3.3, 5.6, 0xb84932, 0, 1.95, -1.2, { collide: true, island: def, pad: 0.55 });
    box(g, 7.6, 0.45, 6.0, 0x8d382a, 0, 3.8, -1.2);
    box(g, 6.9, 0.18, 5.4, 0xc85b3e, 0, 4.12, -1.2);
    box(g, 1.1, 1.7, 0.15, 0x5b4036, 0, 1.05, 1.65);
    for (let i = 0; i < 3; i++) {
      makeGlowWindow(g, 0.65, 0.95, 0.16, -2.4 + i * 2.4, 2.0, 1.66, def);
    }
    tree(g, -6, 5, 0.9, def);
    tree(g, 6, 5, 0.9, def);
    cylinder(g, 0.05, 0.05, 2, 0x776e5c, 5, 1, -5, 6, { collide: true, island: def, pad: 0.25 });
    box(g, 1, 0.55, 0.06, 0xd8bd7e, 5.5, 2, -5);
    lamp(g, -6.5, -4.5);
    lamp(g, 6.5, 2.5);
  }

  stations.push(buildIslandStation(g, def));
}

function createPlatform(def) {
  const g = new THREE.Group();
  g.position.set(def.x, 0, def.z);
  scene.add(g);

  box(g, 17.8, 1.15, 17.8, 0x9d936e, 0, -0.65, 0);
  box(g, 17.8, 0.18, 17.8, 0xf0d98f, 0, -0.03, 0);
  box(g, 17.2, 0.22, 17.2, def.color, 0, 0.13, 0);

  for (let i = 0; i < 22; i++) {
    const p = -8.35 + i * 0.78;
    for (const z of [-8.92, 8.92]) {
      const stripe = box(g, 0.58, 0.78, 0.13, i % 2 ? 0xf4c943 : 0x252b28, p, -0.57, z);
      stripe.rotation.y = -0.58;
    }
    for (const x of [-8.92, 8.92]) {
      const stripe = box(g, 0.58, 0.78, 0.13, i % 2 ? 0xf4c943 : 0x252b28, x, -0.57, p);
      stripe.rotation.y = Math.PI / 2 - 0.58;
    }
  }

  box(g, 17.95, 0.1, 0.12, 0xf5e7b7, 0, 0.23, -8.9);
  box(g, 17.95, 0.1, 0.12, 0xf5e7b7, 0, 0.23, 8.9);
  box(g, 0.12, 0.1, 17.95, 0xf5e7b7, -8.9, 0.23, 0);
  box(g, 0.12, 0.1, 17.95, 0xf5e7b7, 8.9, 0.23, 0);

  decorateIsland(g, def);
  makeSpriteBadge(def.label, def.num, 0, 6.2, 0, g, "#df8050", 7.3, 1.85);
  islands.set(def.id, g);
  return g;
}

islandDefs.forEach(createPlatform);

// ------------------------------------------------------------
// Bridges Connecting the Five Islands
// ------------------------------------------------------------
const bridgeSegments = [];

function createBridge(a, b, style = "cable") {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const bridge = new THREE.Group();
  bridge.position.set((a.x + b.x) / 2, 0.08, (a.z + b.z) / 2);
  bridge.rotation.y = Math.atan2(dx, dz);
  scene.add(bridge);

  box(bridge, 2.25, 0.34, len, 0x9b9a83, 0, 0, 0);
  box(bridge, 1.95, 0.12, len, 0xd9c994, 0, 0.22, 0);
  for (const side of [-1, 1]) {
    box(bridge, 0.13, 0.52, len, 0x777e70, side * 1.08, 0.45, 0);
    for (let z = -len / 2 + 1; z < len / 2; z += 2.2) {
      box(bridge, 0.16, 0.55, 0.16, 0x6d786d, side * 1.08, 0.55, z);
    }
  }
  if (style === "cable") {
    for (const side of [-1, 1]) {
      box(bridge, 0.22, 5, 0.22, 0xf0e6c8, side * 0.68, 2.75, 0);
      for (let i = -5; i <= 5; i++) {
        const wire = box(bridge, 0.045, Math.max(0.6, 3.5 - Math.abs(i) * 0.48), 0.045, 0xf7f0d9, side * 0.68, 4.4, i * 1.15);
        wire.rotation.z = side * 0.12;
      }
    }
  } else {
    for (let z = -len / 2 + 2; z < len / 2; z += 3.5) {
      box(bridge, 2.5, 0.12, 0.16, 0x788275, 0, 0.8, z);
    }
  }

  bridgeSegments.push({
    x1: a.x,
    z1: a.z,
    x2: b.x,
    z2: b.z,
    halfWidth: 0.85
  });
}

const center = islandDefs[0];
createBridge(center, islandDefs[1], "cable");
createBridge(center, islandDefs[2], "normal");
createBridge(center, islandDefs[3], "cable");
createBridge(center, islandDefs[4], "normal");

// ------------------------------------------------------------
// Square Railway Loop, 5 Island Stops (5s dwell) & Train
// ------------------------------------------------------------
const railHalfSize = 31.5;
const railCorners = [
  new THREE.Vector3(-railHalfSize, 0.06, -railHalfSize),
  new THREE.Vector3(railHalfSize, 0.06, -railHalfSize),
  new THREE.Vector3(railHalfSize, 0.06, railHalfSize),
  new THREE.Vector3(-railHalfSize, 0.06, railHalfSize)
];

const railGroup = new THREE.Group();
scene.add(railGroup);
const railMat = mat(0x525d63, 0.5);
const sleeperMat = mat(0x7c5e46, 0.9);

// Build 4 straight rail sides and sleepers along the square perimeter
for (let i = 0; i < 4; i++) {
  const a = railCorners[i];
  const b = railCorners[(i + 1) % 4];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const sideLen = Math.hypot(dx, dz);
  const segGroup = new THREE.Group();
  segGroup.position.set((a.x + b.x) / 2, 0.06, (a.z + b.z) / 2);
  segGroup.rotation.y = Math.atan2(dx, dz);
  railGroup.add(segGroup);

  box(segGroup, 0.14, 0.14, sideLen, 0x525d63, 0, 0.04, -0.35);
  box(segGroup, 0.14, 0.14, sideLen, 0x525d63, 0, 0.04, 0.35);

  const count = Math.floor(sideLen / 1.4);
  for (let k = 0; k <= count; k++) {
    const zPos = -sideLen / 2 + (k / count) * sideLen;
    box(segGroup, 1.15, 0.08, 0.24, 0x7c5e46, 0, -0.02, zPos);
  }
}

// Parameterize square loop t in [0, 4) where each integer is a corner
function getSquareRailPoint(t) {
  const wrapped = ((t % 4) + 4) % 4;
  const edge = Math.floor(wrapped);
  const frac = wrapped - edge;
  const a = railCorners[edge];
  const b = railCorners[(edge + 1) % 4];
  const pos = new THREE.Vector3().lerpVectors(a, b, frac);
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  return { pos, dir };
}

// Five island stop triggers along the square track (each stops 5 seconds)
const railStops = [
  { t: 0.5, label: "橫濱基地站", islandId: "yokohama" },
  { t: 1.25, label: "東京研究所站", islandId: "tokyo" },
  { t: 1.5, label: "中央島轉運站", islandId: "taiwan" },
  { t: 2.5, label: "淡水老街站", islandId: "fukuoka" },
  { t: 3.5, label: "紅磚基地站", islandId: "china" }
];

// Place visual platform markers along the square track next to each island
railStops.forEach((st) => {
  const pt = getSquareRailPoint(st.t);
  const plat = new THREE.Group();
  plat.position.set(pt.pos.x, 0.08, pt.pos.z);
  plat.rotation.y = Math.atan2(pt.dir.x, pt.dir.z);
  scene.add(plat);
  box(plat, 1.8, 0.16, 4.2, 0x8e9b97, 1.25, 0.08, 0);
  box(plat, 1.8, 0.06, 0.24, 0xf3c84b, 0.42, 0.17, 0);
  makeSpriteBadge(st.label, "停靠5s", 1.25, 2.35, 0, plat, "#df8050", 5.2, 1.3);
  st.worldPos = pt.pos.clone();
});

const train = new THREE.Group();
scene.add(train);
box(train, 1.35, 0.95, 3.2, 0x2f5e8a, 0, 0.65, 0);
box(train, 1.42, 0.22, 3.3, 0xf3c84b, 0, 1.18, 0);
makeGlowWindow(train, 1.4, 0.35, 2.2, 0, 0.78, 0, null);
const trainHeadlight = new THREE.Mesh(
  new THREE.BoxGeometry(0.55, 0.22, 0.1),
  new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd25a, emissiveIntensity: 1.5 })
);
trainHeadlight.position.set(0, 0.55, 1.62);
train.add(trainHeadlight);

let trainT = 0.05;
let trainStopTimer = 0;
let currentStopIndex = -1;
let ridingTrain = false;

// ------------------------------------------------------------
// Characters, Outfits & Walking Animation
// ------------------------------------------------------------
const outfits = [
  { name: "暖陽探險裝", shirt: 0xe2a45e, pants: 0x35464b },
  { name: "鋼彈學院藍", shirt: 0x467fa6, pants: 0x2c3d49 },
  { name: "赤紅組裝師", shirt: 0xc95848, pants: 0x383436 },
  { name: "森林工坊綠", shirt: 0x6c9a6e, pants: 0x36473b }
];

function createPerson(shirtColor = 0x477d9c, pantsColor = 0x35464b) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const skin = mat(0xd9a77f);
  const shirt = mat(shirtColor);
  const pants = mat(pantsColor);
  const hair = mat(0x44352c);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.48, 3, 6), shirt);
  torso.position.y = 1.15;
  torso.castShadow = true;
  rig.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 9, 7), skin);
  head.position.y = 1.85;
  head.castShadow = true;
  rig.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), hair);
  hairCap.position.y = 1.98;
  rig.add(hairCap);

  const arms = [];
  const legs = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.38, 1.48, 0);
    rig.add(arm);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.38, 3, 5), shirt);
    upper.position.y = -0.25;
    upper.rotation.z = s * 0.12;
    arm.add(upper);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 7, 6), skin);
    hand.position.set(0, -0.53, 0.02);
    arm.add(hand);
    arms.push(arm);

    const leg = new THREE.Group();
    leg.position.set(s * 0.15, 0.83, 0);
    rig.add(leg);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.42, 3, 5), pants);
    thigh.position.y = -0.28;
    leg.add(thigh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.12, 0.34), mat(0x66564b));
    shoe.position.set(0, -0.55, 0.08);
    leg.add(shoe);
    legs.push(leg);
  }

  return {
    root,
    rig,
    shirtMat: shirt,
    pantsMat: pants,
    arms,
    legs,
    phase: Math.random() * Math.PI * 2,
    target: null,
    speed: 0.65 + Math.random() * 0.3
  };
}

const npcColors = [0x497e9b, 0xc66e58, 0x6d9368, 0xa17d9a];
const npcNames = ["組裝博士", "提示小幫手", "零件專家", "提示小幫手"];
const npcs = [];

for (const def of islandDefs) {
  for (let i = 0; i < 4; i++) {
    const p = createPerson(npcColors[i]);
    const spawnOffsets = [
      { x: -4.2, z: 2.2 },
      { x: 3.4, z: 2.2 },
      { x: -4.5, z: 5.5 },
      { x: 3.2, z: 5.5 }
    ];
    const sp = spawnOffsets[i];
    p.root.position.set(def.x + sp.x, 0.25, def.z + sp.z);
    p.island = def.id;
    p.index = i;
    p.name = npcNames[i];
    scene.add(p.root);
    npcs.push(p);
  }
}

const player = createPerson(outfits[0].shirt, outfits[0].pants);
player.root.position.set(0, 0.25, 2.2);
scene.add(player.root);

function applyOutfit(idx) {
  const o = outfits[idx] || outfits[0];
  player.shirtMat.color.setHex(o.shirt);
  player.pantsMat.color.setHex(o.pants);
}

function animatePerson(p, dt, moving = true) {
  p.phase += dt * (moving ? 9 : 2.2);
  const s = Math.sin(p.phase) * 0.42;
  p.arms[0].rotation.x = s;
  p.arms[1].rotation.x = -s;
  p.legs[0].rotation.x = -s;
  p.legs[1].rotation.x = s;
  p.rig.position.y = Math.abs(Math.sin(p.phase * 2)) * 0.025;
}

// ------------------------------------------------------------
// Walkable Island & Bridge Validation + Building Collision
// ------------------------------------------------------------
function distToSegmentXZ(px, pz, x1, z1, x2, z2) {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const wx = px - x1;
  const wz = pz - z1;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? THREE.MathUtils.clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  const projX = x1 + t * vx;
  const projZ = z1 + t * vz;
  return Math.hypot(px - projX, pz - projZ);
}

function isOnIslandDeck(x, z) {
  for (const d of islandDefs) {
    if (Math.abs(x - d.x) <= 7.85 && Math.abs(z - d.z) <= 7.85) {
      return true;
    }
  }
  return false;
}

function isOnBridge(x, z) {
  for (const b of bridgeSegments) {
    if (distToSegmentXZ(x, z, b.x1, b.z1, b.x2, b.z2) <= b.halfWidth) {
      return true;
    }
  }
  return false;
}

function hitsCollider(x, z, radius = 0.36) {
  for (const c of colliders) {
    if (
      x + radius > c.minX &&
      x - radius < c.maxX &&
      z + radius > c.minZ &&
      z - radius < c.maxZ
    ) {
      return true;
    }
  }
  return false;
}

function canWalkTo(x, z, radius = 0.36) {
  if (!isOnIslandDeck(x, z) && !isOnBridge(x, z)) return false;
  if (hitsCollider(x, z, radius)) return false;
  return true;
}

// ------------------------------------------------------------
// Sound Effect Helper
// ------------------------------------------------------------
let soundEnabled = false;
let audioCtx = null;

function playTone(freq = 660, duration = 0.12) {
  if (!soundEnabled) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.035;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (_) {}
}

// ------------------------------------------------------------
// NPC Quests, Hints & Gundam Statue (Non-Overlapping Plaza)
// ------------------------------------------------------------
const questions = {
  yokohama: [
    { q: "組裝模型前，第一步應該做什麼？", a: ["先確認說明書與零件清單", "直接黏合所有零件", "先把零件上色"], correct: 0, hint: "先認識零件與組裝順序。" },
    { q: "剪下模型零件時，哪種方式較適合？", a: ["用手硬折", "使用模型剪鉗並保留小段水口", "用力扭轉"], correct: 1, hint: "避免拉扯，使用適合的工具。" }
  ],
  tokyo: [
    { q: "如何辨認形狀相似的模型零件？", a: ["只看顏色", "比對零件編號與說明書", "隨機試裝"], correct: 1, hint: "零件編號是重要線索。" },
    { q: "發現零件方向裝反時怎麼辦？", a: ["停止並確認說明書", "強壓到定位", "直接用膠水固定"], correct: 0, hint: "確認卡榫方向，不要勉強施力。" }
  ],
  fukuoka: [
    { q: "模型關節組裝時最重要的是？", a: ["確保方向正確且活動順暢", "把關節全部黏死", "忽略卡榫位置"], correct: 0, hint: "關節需要正確定位並保留活動性。" },
    { q: "完成一個部位後，應該怎麼做？", a: ["直接進入下一步", "檢查接合與活動狀態", "重新拆掉"], correct: 1, hint: "分段檢查能及早發現問題。" }
  ],
  china: [
    { q: "零件表面有水口時，應該怎麼處理？", a: ["使用適當工具修整", "用牙齒咬掉", "用力刮除"], correct: 0, hint: "修整時要分段、輕柔處理。" },
    { q: "模型基本組裝完成後應檢查什麼？", a: ["零件是否齊全及接合穩固", "外盒是否完整", "只看顏色"], correct: 0, hint: "完成度與結構穩定都很重要。" }
  ]
};

const solved = new Set();
const questEl = document.querySelector("#quest");

function addChat(text, system = true) {
  const el = document.createElement("div");
  el.className = system ? "sys" : "";
  el.textContent = text;
  const log = document.querySelector("#chatLog");
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

function showQuest(title, text, answers = [], callback = null, tag = "MODEL CHALLENGE") {
  document.querySelector("#questTag").textContent = tag;
  document.querySelector("#questTitle").textContent = title;
  document.querySelector("#questText").textContent = text;
  document.querySelector("#feedback").textContent = "";
  const holder = document.querySelector("#answers");
  holder.innerHTML = "";
  answers.forEach((answer, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = answer;
    b.onclick = () => callback?.(i);
    holder.appendChild(b);
  });
  questEl.classList.remove("hidden");
}

let gundam = null;
function unlockGundam() {
  if (gundam) return;
  const g = new THREE.Group();
  const white = mat(0xe7edf0);
  const blue = mat(0x315e9c);
  const red = mat(0xc95045);
  const yellow = mat(0xf0c94c);
  const dark = mat(0x3c4850);

  const part = (w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    g.add(o);
  };

  part(1.45, 1.8, 0.8, white, 0, 3.0, 0);
  part(1.05, 0.8, 0.8, blue, 0, 4.3, 0);
  part(0.5, 0.42, 0.45, yellow, 0, 4.82, 0.15);
  part(0.16, 1.0, 0.16, yellow, -0.62, 5.25, 0);
  part(0.16, 1.0, 0.16, yellow, 0.62, 5.25, 0);
  part(0.48, 0.55, 0.25, red, 0, 2.35, 0.48);

  for (const s of [-1, 1]) {
    part(0.8, 0.7, 0.7, blue, s * 1.0, 3.75, 0);
    part(0.56, 1.1, 0.55, white, s * 1.05, 2.85, 0);
    part(0.62, 0.48, 0.7, white, s * 1.05, 2.05, 0);
    part(0.5, 1.25, 0.5, white, s * 0.43, 1.0, 0);
    part(0.65, 0.3, 0.8, blue, s * 0.43, 0.25, 0.08);
    part(0.23, 0.2, 0.25, dark, s * 1.05, 1.65, 0.08);
  }

  const gx = -2.2;
  const gz = 4.6;
  g.scale.setScalar(1.05);
  g.position.set(gx, 0.25, gz);
  scene.add(g);
  gundam = g;
  registerCollider(gx, gz, 2.2, 1.7, 0.55);

  playTone(880, 0.25);
  addChat("系統：八道組裝任務全數完成！中央島廣場鋼彈立像正式登場！");
  const glow = new THREE.PointLight(0xffd982, 2.2, 13);
  glow.position.set(0, 5, 0);
  g.add(glow);
}

function interact(npc) {
  if (npc.island === "taiwan") {
    showQuest(
      "中央島｜基地導覽",
      "這裡是群島的中央學校基地。四座外島各有兩道組裝題目，題目 NPC 頭上會有橘色標記，附近的提示 NPC 能提供線索。完成八題後，中央島前方的廣場會出現鋼彈立像！",
      ["開始探索"],
      () => questEl.classList.add("hidden"),
      "ISLAND GUIDE"
    );
    return;
  }

  const index = (npc.index === 0 || npc.index === 2) ? (npc.index === 0 ? 0 : 1) : null;
  if (index === null) {
    const q = questions[npc.island][npc.index === 1 ? 0 : 1];
    showQuest("NPC 提示", q.hint, ["知道了"], () => questEl.classList.add("hidden"), "HINT");
    return;
  }

  const key = `${npc.island}_${index}`;
  const q = questions[npc.island][index];
  if (solved.has(key)) {
    showQuest("任務已完成", "你已經完成這道組裝題目！", ["返回島嶼"], () => questEl.classList.add("hidden"), "COMPLETED");
    return;
  }

  showQuest(`組裝任務 ${index + 1} / 2`, q.q, q.a, (choice) => {
    const fb = document.querySelector("#feedback");
    if (choice === q.correct) {
      solved.add(key);
      playTone(784, 0.14);
      fb.textContent = "答對了！已取得一枚組裝徽章。";
      document.querySelector("#progress").textContent = `集章進度 ${solved.size} / 8`;
      if (solved.size === 8) unlockGundam();
      setTimeout(() => questEl.classList.add("hidden"), 750);
    } else {
      playTone(330, 0.14);
      fb.textContent = "再想一想！附近的提示 NPC 可以幫助你。";
    }
  });
}

const markerSprites = [];
function makeMarker(npc) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.strokeStyle = "#df8a4e";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(64, 64, 37, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#f5bd54";
  ctx.beginPath();
  ctx.arc(64, 64, 8, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.position.set(0, 2.9, 0);
  sp.scale.set(1.1, 1.1, 1);
  npc.root.add(sp);
  markerSprites.push(sp);
}

npcs.filter(n => n.island !== "taiwan" && (n.index === 0 || n.index === 2)).forEach(makeMarker);

// ------------------------------------------------------------
// Train Boarding / Alighting onto Island
// ------------------------------------------------------------
function getNearestStation(pos) {
  return stations.reduce((best, st) => {
    const dd = Math.hypot(pos.x - st.worldX, pos.z - st.worldZ);
    return dd < best.dd ? { st, dd } : best;
  }, { st: stations[0], dd: Infinity });
}

function toggleTrainRide() {
  if (!document.querySelector("#join").classList.contains("hidden")) return;
  if (!ridingTrain) {
    ridingTrain = true;
    playTone(587, 0.14);
    addChat(`系統：${playerName} 登上正方形環島火車！火車會在各島車站停靠 5 秒。`);
  } else {
    ridingTrain = false;
    const nearestRailStop = railStops.reduce((best, s) => {
      const dd = Math.hypot(train.position.x - s.worldPos.x, train.position.z - s.worldPos.z);
      return dd < best.dd ? { s, dd } : best;
    }, { s: railStops[0], dd: Infinity }).s;

    const island = islandDefs.find(d => d.id === nearestRailStop.islandId) || islandDefs[0];
    const st = stations.find(s => s.worldX !== undefined && s.name.startsWith(island.name));
    const candidates = [
      st ? { x: st.worldX, z: st.worldZ } : null,
      { x: island.x, z: island.z + 5.6 },
      { x: island.x, z: island.z - 5.6 },
      { x: island.x + 5.6, z: island.z },
      { x: island.x - 5.6, z: island.z }
    ].filter(Boolean);

    const safeSpot = candidates.find(pt => canWalkTo(pt.x, pt.z)) || { x: island.x, z: island.z + 4.8 };
    player.root.position.set(safeSpot.x, 0.25, safeSpot.z);
    playTone(740, 0.14);
    addChat(`系統：${playerName} 已在「${island.name}」下車！`);
  }
}

// ------------------------------------------------------------
// Player Movement, Collision & Camera Controls
// ------------------------------------------------------------
const keys = {};
const hintEl = document.querySelector("#interactHint");

window.addEventListener("keydown", (e) => {
  if (document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  keys[e.code] = true;

  if (e.code === "KeyT") {
    toggleTrainRide();
  }

  if (e.code === "KeyE" && !ridingTrain && document.querySelector("#join").classList.contains("hidden") && questEl.classList.contains("hidden")) {
    let nearest = null;
    let dist = 3.6;
    for (const npc of npcs) {
      const d = npc.root.position.distanceTo(player.root.position);
      if (d < dist) {
        dist = d;
        nearest = npc;
      }
    }
    if (nearest) interact(nearest);
  }
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

function updatePlayer(dt) {
  const canMove = document.querySelector("#join").classList.contains("hidden") && questEl.classList.contains("hidden");

  if (ridingTrain) {
    player.root.position.set(train.position.x, 0.85, train.position.z);
    player.root.rotation.y = train.rotation.y;
    animatePerson(player, dt, false);
    const stopInfo = currentStopIndex >= 0
      ? `停靠「${railStops[currentStopIndex].label}」中（剩餘 ${Math.max(0, trainStopTimer).toFixed(1)}s）`
      : "環島行駛中";
    hintEl.textContent = `搭乘火車：${stopInfo}｜按 T 下車`;
    hintEl.classList.remove("hidden");
    return;
  }

  let x = 0;
  let z = 0;
  if (canMove) {
    if (keys.KeyW || keys.ArrowUp) z -= 1;
    if (keys.KeyS || keys.ArrowDown) z += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
  }

  const moving = !!(x || z);
  if (moving) {
    const dir = new THREE.Vector3(x, 0, z).normalize();
    const step = 5.6 * dt;
    const curX = player.root.position.x;
    const curZ = player.root.position.z;

    const nextX = curX + dir.x * step;
    const nextZ = curZ + dir.z * step;

    if (canWalkTo(nextX, curZ)) {
      player.root.position.x = nextX;
    }
    if (canWalkTo(player.root.position.x, nextZ)) {
      player.root.position.z = nextZ;
    }

    player.root.rotation.y = Math.atan2(x, z);
  }
  animatePerson(player, dt, moving);

  let nearNpc = null;
  let nearDist = 3.6;
  for (const npc of npcs) {
    const d = npc.root.position.distanceTo(player.root.position);
    if (d < nearDist) {
      nearDist = d;
      nearNpc = npc;
    }
  }

  const nearStation = getNearestStation(player.root.position);

  if (canMove && nearNpc) {
    hintEl.textContent = `按 E 與「${nearNpc.name}」對話`;
    hintEl.classList.remove("hidden");
  } else if (canMove && nearStation.dd < 3.6) {
    hintEl.textContent = `「${nearStation.st.name}」｜按 T 搭乘正方形環島火車`;
    hintEl.classList.remove("hidden");
  } else {
    hintEl.classList.add("hidden");
  }
}

let azimuth = Math.PI / 4;
let elevation = THREE.MathUtils.degToRad(48);
let distance = 58;
let dragging = false;
let lastX = 0;
let lastY = 0;

renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.button === 0) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.domElement.setPointerCapture(e.pointerId);
  }
});

renderer.domElement.addEventListener("pointerup", () => {
  dragging = false;
});

renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  azimuth -= (e.clientX - lastX) * 0.005;
  elevation = THREE.MathUtils.clamp(elevation - (e.clientY - lastY) * 0.003, THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(65));
  lastX = e.clientX;
  lastY = e.clientY;
});

renderer.domElement.addEventListener("wheel", (e) => {
  distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.025, 28, 95);
  elevation = THREE.MathUtils.clamp(elevation - e.deltaY * 0.0002, THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(65));
}, { passive: true });

function updateCamera() {
  const target = player.root.position.clone();
  target.y += 0.5;
  const h = distance * Math.cos(elevation);
  camera.position.set(
    target.x + h * Math.sin(azimuth),
    target.y + distance * Math.sin(elevation),
    target.z + h * Math.cos(azimuth)
  );
  camera.lookAt(target);
}

// ------------------------------------------------------------
// HUD Controls: Outfit, Join, Chat, Day/Night, Sound, Train
// ------------------------------------------------------------
let playerName = "探索者";
let selectedOutfit = 0;

document.querySelectorAll(".outfit-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".outfit-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedOutfit = Number(btn.dataset.outfit) || 0;
    applyOutfit(selectedOutfit);
  });
});

function enterIsland(rawName) {
  const cleaned = (rawName || "").trim();
  playerName = cleaned || "探索者";
  applyOutfit(selectedOutfit);
  document.querySelector("#join").classList.add("hidden");
  playTone(660, 0.12);
  addChat(`系統：${playerName}（${outfits[selectedOutfit].name}）登入群島`);
}

const joinForm = document.querySelector("#joinForm");
const playerNameInput = document.querySelector("#playerName");

joinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  e.stopPropagation();
  enterIsland(playerNameInput.value);
});

document.querySelector("#joinBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  enterIsland(playerNameInput.value);
});

document.querySelector("#chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  e.stopPropagation();
  const input = document.querySelector("#chatInput");
  const value = input.value.trim();
  if (!value) return;
  addChat(`${playerName}：${value}`, false);
  input.value = "";
});

document.querySelector("#trainBtn").addEventListener("click", toggleTrainRide);

let night = false;
document.querySelector("#dayNight").addEventListener("click", () => {
  night = !night;
  scene.background.set(night ? 0x1e2e40 : 0xc6ddd4);
  scene.fog.color.set(night ? 0x1e2e40 : 0xc6ddd4);
  hemi.intensity = night ? 0.45 : 2.15;
  sun.intensity = night ? 0.25 : 3.1;
  sea.material.color.set(night ? 0x3b5363 : 0xc6ddd4);

  nightWindowMats.forEach((m) => {
    m.emissiveIntensity = night ? 1.45 : 0;
  });
  nightLampMats.forEach((m) => {
    m.emissiveIntensity = night ? 1.8 : 0.15;
  });
  nightPointLights.forEach((l) => {
    l.intensity = night ? 1.4 : 0;
  });

  document.querySelector("#dayNight").textContent = night ? "切換白天" : "切換夜景";
});

document.querySelector("#sound").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  document.querySelector("#sound").textContent = `音效：${soundEnabled ? "開" : "關"}`;
  if (soundEnabled) playTone(660, 0.12);
});

document.querySelector("#closeQuest").addEventListener("click", () => {
  questEl.classList.add("hidden");
});

// ------------------------------------------------------------
// Animation Loop & Resize
// ------------------------------------------------------------
const clock = new THREE.Clock();

function updateTrain(dt) {
  if (trainStopTimer > 0) {
    trainStopTimer -= dt;
    if (trainStopTimer <= 0) {
      trainStopTimer = 0;
      trainT = (trainT + 0.03) % 4;
      currentStopIndex = -1;
    }
  } else {
    const prevT = trainT;
    const speed = 0.24; // square-t units per second
    const nextT = (prevT + speed * dt) % 4;

    // Check if train reaches any of the 5 island stops
    for (let i = 0; i < railStops.length; i++) {
      const stopT = railStops[i].t;
      const crossed = prevT <= nextT
        ? (prevT < stopT && nextT >= stopT)
        : (prevT < stopT || nextT >= stopT);
      if (crossed) {
        trainT = stopT;
        trainStopTimer = 5.0;
        currentStopIndex = i;
        playTone(523, 0.1);
        addChat(`系統：火車抵達「${railStops[i].label}」，停靠 5 秒。`);
        break;
      }
    }

    if (trainStopTimer <= 0) {
      trainT = nextT;
    }
  }

  const pt = getSquareRailPoint(trainT);
  train.position.set(pt.pos.x, 0.12, pt.pos.z);
  train.rotation.y = Math.atan2(pt.dir.x, pt.dir.z);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);

  updateTrain(dt);
  updatePlayer(dt);

  for (const npc of npcs) {
    npc.phase += dt * 2.5;
    if (!npc.target || npc.root.position.distanceTo(npc.target) < 0.6) {
      const def = islandDefs.find(d => d.id === npc.island);
      const candX = def.x + (Math.random() - 0.5) * 11;
      const candZ = def.z + (Math.random() - 0.5) * 11;
      npc.target = canWalkTo(candX, candZ)
        ? new THREE.Vector3(candX, 0.25, candZ)
        : new THREE.Vector3(def.x, 0.25, def.z + 4.8);
    }
    const dir = npc.target.clone().sub(npc.root.position);
    dir.y = 0;
    if (dir.length() > 0.15) {
      dir.normalize();
      const step = npc.speed * dt;
      const nx = npc.root.position.x + dir.x * step;
      const nz = npc.root.position.z + dir.z * step;
      if (canWalkTo(nx, nz)) {
        npc.root.position.x = nx;
        npc.root.position.z = nz;
      } else {
        npc.target = null;
      }
      npc.root.rotation.y = Math.atan2(dir.x, dir.z);
    }
    animatePerson(npc, dt, true);
  }

  if (gundam) {
    gundam.rotation.y = Math.sin(clock.elapsedTime * 0.35) * 0.12;
  }
  markerSprites.forEach((m, i) => {
    m.position.y = 2.9 + Math.sin(clock.elapsedTime * 2 + i) * 0.12;
  });

  updateCamera();
  renderer.render(scene, camera);
}

updateCamera();
animate();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});