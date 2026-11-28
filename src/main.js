import * as THREE from 'three';

// ---------- Renderer / scene / camera ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const SKY = 0x9fd8ff;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 70, 170);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xdff3ff, 0x8fbf6a, 1.6));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.position.set(30, 50, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ---------- Island terrain ----------
// Deterministic pseudo-random so the layout is the same on every visit.
let seed = 1234;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const falloff = Math.max(0, 1 - r / 42);
  const bumps =
    1.2 * Math.sin(x * 0.2) * Math.cos(z * 0.17) +
    0.6 * Math.sin(x * 0.7 + z * 0.5) +
    0.4 * Math.cos(z * 0.9 - x * 0.3);
  return Math.max(-3, (1 - r / 42) * 7 + falloff * bumps - 1);
}

const SAND = new THREE.Color(0xf3e2a7);
const GRASS_LOW = new THREE.Color(0x8fd16b);
const GRASS_HIGH = new THREE.Color(0x6fb85a);
const CLIFF = new THREE.Color(0xb9a88c);

const terrainGeo = new THREE.PlaneGeometry(120, 120, 180, 180);
terrainGeo.rotateX(-Math.PI / 2);
const pos = terrainGeo.attributes.position;
const colors = new Float32Array(pos.count * 3);
const c = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i);
  const z = pos.getZ(i);
  const h = heightAt(x, z);
  pos.setY(i, h);
  if (h < 0.4) c.copy(SAND);
  else if (h < 3.5) c.copy(GRASS_LOW);
  else if (h < 5.5) c.copy(GRASS_HIGH);
  else c.copy(CLIFF);
  colors.set([c.r, c.g, c.b], i * 3);
}
terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
terrainGeo.computeVertexNormals();

const terrain = new THREE.Mesh(
  terrainGeo,
  new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
);
terrain.receiveShadow = true;
scene.add(terrain);

// ---------- Water ----------
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x4fb8e8, roughness: 0.2, transparent: true, opacity: 0.85 })
);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
scene.add(water);

// ---------- Scenery helpers ----------
const solid = (color, rough = 0.8) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });

const trunkMat = solid(0x9a6b3f);
const leafMats = [solid(0x3f9e4d), solid(0x4fae5a), solid(0x2f8a45)];
const rockMat = solid(0xb8b4aa);
const petalMats = [0xff9ec7, 0xfff07a, 0xffffff].map((col) => solid(col));
const stemMat = solid(0x4c9a3a);
const houseMats = [0xffd1dc, 0xc8e7ff, 0xfff0b3].map((col) => solid(col));
const roofMat = solid(0xe87a7a);

function makeTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.6, 6), trunkMat);
  trunk.position.y = 0.8;
  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.2, 0),
    leafMats[Math.floor(rand() * leafMats.length)]
  );
  crown.position.y = 2.2;
  trunk.castShadow = crown.castShadow = true;
  g.add(trunk, crown);
  g.scale.setScalar(scale);
  return g;
}

function makeFlower() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), stemMat);
  stem.position.y = 0.25;
  const bloom = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    petalMats[Math.floor(rand() * petalMats.length)]
  );
  bloom.position.y = 0.55;
  g.add(stem, bloom);
  return g;
}

function makeRock() {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), rockMat);
  rock.position.y = 0.2;
  rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  rock.scale.set(1 + rand() * 0.6, 0.6 + rand() * 0.4, 1 + rand() * 0.6);
  rock.castShadow = true;
  return rock;
}

function makeHouse(mat) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), mat);
  walls.position.y = 0.8;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.2, 4), roofMat);
  roof.position.y = 2.2;
  roof.rotation.y = Math.PI / 4;
  walls.castShadow = roof.castShadow = true;
  g.add(walls, roof);
  return g;
}

// Scatter trees, flowers and rocks on land (heights between shore and cliffs).
const placed = [];
for (let i = 0; i < 420; i++) {
  const x = (rand() - 0.5) * 90;
  const z = (rand() - 0.5) * 90;
  const h = heightAt(x, z);
  if (h < 1.0 || h > 5.0) continue;
  if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 2.2)) continue;
  placed.push({ x, z });

  const roll = rand();
  let obj;
  if (roll < 0.5) obj = makeTree(0.8 + rand() * 0.6);
  else if (roll < 0.85) obj = makeFlower();
  else obj = makeRock();
  obj.position.set(x, h, z);
  obj.rotation.y = rand() * Math.PI * 2;
  scene.add(obj);
}

// A few little houses near the middle of the island.
[
  [-6, -4, 0],
  [8, 5, 1],
  [-10, 9, 2],
].forEach(([x, z, m]) => {
  const house = makeHouse(houseMats[m]);
  house.position.set(x, heightAt(x, z), z);
  house.rotation.y = rand() * 0.5;
  scene.add(house);
});

// ---------- Clouds ----------
const clouds = [];
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
for (let i = 0; i < 6; i++) {
  const cloud = new THREE.Group();
  for (let j = 0; j < 4; j++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + rand() * 0.8, 8, 6), cloudMat);
    puff.position.set(j * 1.6 - 2.4, rand() * 0.5, rand() * 0.8);
    cloud.add(puff);
  }
  cloud.position.set((rand() - 0.5) * 200, 22 + rand() * 8, (rand() - 0.5) * 200);
  clouds.push(cloud);
  scene.add(cloud);
}

// ---------- Character (original chibi creature built from primitives) ----------
function makeCharacter() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.6 });
  const innerEar = new THREE.MeshStandardMaterial({ color: 0xffb7c9, roughness: 0.6 });
  const blush = new THREE.MeshStandardMaterial({ color: 0xff8fb1, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2226, roughness: 0.4 });

  const part = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    body.add(m);
    return m;
  };

  // Head/body blob
  part(new THREE.SphereGeometry(0.5, 24, 18), whiteMat, 0, 0.55, 0, 1, 0.9, 1);

  // Ears (tall, rounded) with inner pink
  for (const side of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.14, 16, 12), whiteMat, side * 0.22, 1.15, 0, 0.6, 2.2, 0.35);
    ear.rotation.z = -side * 0.2;
    part(new THREE.SphereGeometry(0.07, 12, 8), innerEar, side * 0.22, 1.12, 0.05, 0.5, 1.8, 0.2);
  }

  // Eyes, blush, nose
  for (const side of [-1, 1]) {
    part(new THREE.SphereGeometry(0.05, 12, 10), dark, side * 0.18, 0.62, 0.44, 1, 1.3, 0.5);
    part(new THREE.SphereGeometry(0.07, 12, 8), blush, side * 0.3, 0.5, 0.42, 1, 0.6, 0.4);
  }
  part(new THREE.SphereGeometry(0.03, 10, 8), blush, 0, 0.52, 0.49);

  // Arms and legs
  const arms = [];
  for (const side of [-1, 1]) {
    arms.push(part(new THREE.SphereGeometry(0.12, 12, 10), whiteMat, side * 0.5, 0.5, 0.1, 1, 1.4, 1));
    part(new THREE.SphereGeometry(0.15, 12, 10), whiteMat, side * 0.2, 0.08, 0.05, 1, 0.7, 1.2);
  }

  return { root, body, arms };
}

const hero = makeCharacter();
const SPAWN = new THREE.Vector3(0, heightAt(0, 0) + 0.5, 0);
hero.root.position.copy(SPAWN);
scene.add(hero.root);

// ---------- Input ----------
const keys = new Set();
let yaw = 0;
let pitch = 0.45;
let dragging = false;
let lastX = 0;
let lastY = 0;

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointerup', () => (dragging = false));
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw -= (e.clientX - lastX) * 0.005;
  pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * 0.004, 0.15, 1.2);
  lastX = e.clientX;
  lastY = e.clientY;
});

// ---------- Update loop ----------
const GRAVITY = -24;
const JUMP = 9;
const SPEED = 6;
const DIST = 9;

const vel = new THREE.Vector3();
let grounded = true;
let facing = 0;
let walkT = 0;
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
const desired = new THREE.Vector3();

function update(dt) {
  const t = clock.elapsedTime;

  // Camera-relative movement
  if (keys.has('KeyQ')) yaw += dt * 1.8;
  if (keys.has('KeyE')) yaw -= dt * 1.8;

  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const inF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const inR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const dir = forward.multiplyScalar(inF).add(right.multiplyScalar(inR));
  const moving = dir.lengthSq() > 0;
  if (moving) dir.normalize();

  // Horizontal move, blocked by water
  const p = hero.root.position;
  if (moving) {
    const nx = p.x + dir.x * SPEED * dt;
    const nz = p.z + dir.z * SPEED * dt;
    if (heightAt(nx, p.z) > 0.2) p.x = nx;
    if (heightAt(p.x, nz) > 0.2) p.z = nz;
    const targetFacing = Math.atan2(dir.x, dir.z);
    facing = THREE.MathUtils.lerpAngle(facing, targetFacing, Math.min(1, dt * 12));
  }

  // Jump and gravity
  if (keys.has('Space') && grounded) {
    vel.y = JUMP;
    grounded = false;
  }
  vel.y += GRAVITY * dt;
  p.y += vel.y * dt;
  const ground = Math.max(heightAt(p.x, p.z), 0);
  if (p.y <= ground) {
    p.y = ground;
    vel.y = 0;
    grounded = true;
  }

  // Character animation
  hero.root.rotation.y = facing;
  if (moving && grounded) walkT += dt * 10;
  const bob = grounded && moving ? Math.abs(Math.sin(walkT)) * 0.06 : 0;
  const breathe = Math.sin(t * 2) * 0.02;
  hero.body.position.y = bob;
  hero.body.scale.set(1, 1 + breathe, 1);
  hero.arms[0].rotation.x = moving ? Math.sin(walkT) * 0.6 : 0;
  hero.arms[1].rotation.x = moving ? -Math.sin(walkT) * 0.6 : 0;

  // Third-person camera with smooth follow
  camTarget.set(p.x, p.y + 1.2, p.z);
  const cosP = Math.cos(pitch);
  desired.set(Math.sin(yaw) * cosP, Math.sin(pitch), Math.cos(yaw) * cosP).multiplyScalar(DIST);
  desired.add(camTarget);
  desired.y = Math.max(desired.y, 1.5);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 8));
  camera.lookAt(camTarget);

  // Water bob and clouds drift
  water.position.y = Math.sin(t * 1.2) * 0.08;
  for (const cloud of clouds) {
    cloud.position.x += dt * 1.5;
    if (cloud.position.x > 110) cloud.position.x = -110;
  }

  sun.target.position.copy(camTarget);
  sun.position.set(camTarget.x + 30, 50, camTarget.z + 20);
}

function render() {
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(render);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start camera behind the character
camera.position.copy(SPAWN).add(new THREE.Vector3(0, 4, DIST));
render();
