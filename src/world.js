import * as THREE from 'three';

const gradient = new THREE.DataTexture(new Uint8Array([120, 200, 255]), 3, 1, THREE.RedFormat);
gradient.minFilter = THREE.NearestFilter;
gradient.magFilter = THREE.NearestFilter;
gradient.needsUpdate = true;
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: gradient });

// Builds the island. Returns handles the game loop needs.
// The seed is fixed, so the layout is the same every time.
export function buildWorld(scene, { trees = 300, starCount = 0, mode = 'explore' } = {}) {
  const group = new THREE.Group();
  scene.add(group);

  let seed = 1234;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const islands = [
    { x: 108, z: 5, radius: 43, height: 8.2, name: 'sunny isle', grass: 0x9bdc72, sand: 0xffe3a0, rock: 0xd5b17d, tree: 0xffd36e },
    { x: -101, z: -52, radius: 40, height: 7.5, name: 'flower isle', grass: 0xa5df9a, sand: 0xffc9dd, rock: 0xc6b4c9, tree: 0xffa6cf },
    { x: 8, z: 126, radius: 45, height: 9.0, name: 'cloud isle', grass: 0xb8d9ef, sand: 0xe9f2ff, rock: 0xaebed3, tree: 0xc6dcff },
    { x: 188, z: -70, radius: 38, height: 8.4, name: 'starlight isle', grass: 0xa9d7c9, sand: 0xf4e3c5, rock: 0x9eabb7, tree: 0xd9c2ff },
    { x: -184, z: 92, radius: 39, height: 8.8, name: 'tidepool isle', grass: 0x8fd3c6, sand: 0xffd9c6, rock: 0x91b8bd, tree: 0xffb7a8 },
  ];
  const bridges = [
    { ax: 48, az: 0, bx: 86, bz: 3 },
    { ax: -39, az: -21, bx: -82, bz: -43 },
    { ax: 2, az: 42, bx: 5, bz: 98 },
    { ax: 142, az: -8, bx: 165, bz: -45 },
    { ax: -119, az: -21, bx: -166, bz: 61 },
  ];
  function localHeight(x, z, radius, peak) {
    const r = Math.hypot(x, z);
    const falloff = Math.max(0, 1 - r / radius);
    const bumps = 0.8 * Math.sin(x * 0.18) * Math.cos(z * 0.16) +
      0.45 * Math.sin(x * 0.43 + z * 0.37);
    return Math.max(-3, (1 - r / radius) * peak + falloff * bumps - 1);
  }
  function segmentDistance(x, z, bridge) {
    const dx = bridge.bx - bridge.ax;
    const dz = bridge.bz - bridge.az;
    const t = THREE.MathUtils.clamp(((x - bridge.ax) * dx + (z - bridge.az) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(x - (bridge.ax + dx * t), z - (bridge.az + dz * t));
  }
  function heightAt(x, z) {
    const main = localHeight(x, z, 62, 8);
    let height = main;
    for (const island of islands) {
      const h = localHeight(x - island.x, z - island.z, island.radius, island.height);
      if (h > height) height = h;
    }
    for (const bridge of bridges) {
      if (segmentDistance(x, z, bridge) < 2.8) height = Math.max(height, 0.55);
    }
    return height;
  }

  // ---------- Terrain ----------
  const SAND = new THREE.Color(0xf7e6a6);
  const GRASS_A = new THREE.Color(0x9ddc74);
  const GRASS_B = new THREE.Color(0x7fc965);
  const ROCK = new THREE.Color(0xc9b08c);

  const terrainGeo = new THREE.PlaneGeometry(180, 180, 200, 200);
  terrainGeo.rotateX(-Math.PI / 2);
  const tp = terrainGeo.attributes.position;
  const colors = new Float32Array(tp.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const h = heightAt(tp.getX(i), tp.getZ(i));
    tp.setY(i, h);
    if (h < 0.4) c.copy(SAND);
    else if (h < 3.2) c.copy(GRASS_A);
    else if (h < 5) c.copy(GRASS_B);
    else c.copy(ROCK);
    const surfaceVariation = 0.94 + 0.11 * (0.5 + 0.5 * Math.sin(tp.getX(i) * 0.43 + tp.getZ(i) * 0.31) * Math.cos(tp.getZ(i) * 0.27));
    c.multiplyScalar(surfaceVariation);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient })
  );
  terrain.receiveShadow = true;
  group.add(terrain);

  // ---------- Water (vertex-animated waves) ----------
  const waterGeo = new THREE.PlaneGeometry(900, 900, 180, 180);
  waterGeo.rotateX(-Math.PI / 2);
  const baseX = new Float32Array(waterGeo.attributes.position.count);
  const baseZ = new Float32Array(waterGeo.attributes.position.count);
  for (let i = 0; i < baseX.length; i++) {
    baseX[i] = waterGeo.attributes.position.getX(i);
    baseZ[i] = waterGeo.attributes.position.getZ(i);
  }
  const DEEP = new THREE.Color(0x2f9fe0);
  const SHALLOW = new THREE.Color(0x8ff0e6);
  const wc = new Float32Array(waterGeo.attributes.position.count * 3);
  for (let i = 0; i < baseX.length; i++) {
    const depth = heightAt(baseX[i], baseZ[i]);
    const t = THREE.MathUtils.smoothstep(-depth, 0, 2.5);
    const col = DEEP.clone().lerp(SHALLOW, t);
    wc.set([col.r, col.g, col.b], i * 3);
  }
  waterGeo.setAttribute('color', new THREE.BufferAttribute(wc, 3));
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      reflectivity: 0.8,
      transparent: false,
      side: THREE.DoubleSide,
    })
  );
  water.position.y = -0.04;
  water.receiveShadow = true;
  group.add(water);

  // ---------- Scenery ----------
  const trunkMat = toon(0x9a6b3f);
  const leafMats = [0x7fd17a, 0x6cc46a, 0x86d98a].map(toon);
  const leafLight = toon(0xb4ef9c);
  const rockMat = toon(0xc7c2b6);
  const petalMats = [0xffa6cf, 0xfff07a, 0xffffff].map(toon);
  const stemMat = toon(0x6fbf55);
  const houseMats = [0xffd1dc, 0xc8e7ff, 0xfff0b3].map(toon);
  const roofMat = toon(0xf08a8a);
  const doorMat = toon(0x7a5a46);
  const caveMat = toon(0x59677b);
  const caveInner = toon(0x253e59);
  const windObjects = [];

  const makeTree = (s) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.6, 8), trunkMat);
    trunk.position.y = 0.8;
    const leaf = leafMats[Math.floor(rand() * leafMats.length)];
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), leaf);
    crown.position.y = 2.15;
    const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 1), leafLight);
    crown2.position.set(0.48, 2.72, 0.18);
    const crown3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 1), leaf);
    crown3.position.set(-0.48, 2.58, -0.18);
    const crown4 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), leafLight);
    crown4.position.set(0.05, 3.18, -0.12);
    trunk.castShadow = crown.castShadow = crown2.castShadow = crown3.castShadow = crown4.castShadow = true;
    g.add(trunk, crown, crown2, crown3, crown4);
    g.scale.setScalar(s);
    g.userData.windPhase = rand() * Math.PI * 2;
    windObjects.push(g);
    return g;
  };

  const makeTuft = () => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5 + rand() * 0.2, 4), stemMat);
      blade.position.set((rand() - 0.5) * 0.3, 0.25, (rand() - 0.5) * 0.3);
      blade.rotation.z = (rand() - 0.5) * 0.4;
      g.add(blade);
    }
    g.userData.windPhase = rand() * Math.PI * 2;
    windObjects.push(g);
    return g;
  };

  const makeFlower = () => {
    const g = new THREE.Group();
    if (rand() < 0.5) {
      const daisy = new THREE.Group();
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toon(0xffd84a));
      daisy.add(center);
      for (let k = 0; k < 6; k++) {
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), petalMats[2]);
        petal.scale.set(1.4, 0.5, 0.9);
        petal.position.set(Math.cos((k / 6) * Math.PI * 2) * 0.12, 0, Math.sin((k / 6) * Math.PI * 2) * 0.12);
        daisy.add(petal);
      }
      daisy.position.y = 0.55;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), stemMat);
      st.position.y = 0.25;
      g.add(st, daisy);
      g.userData.windPhase = rand() * Math.PI * 2;
      windObjects.push(g);
      return g;
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), stemMat);
    stem.position.y = 0.25;
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 8),
      petalMats[Math.floor(rand() * petalMats.length)]
    );
    bloom.position.y = 0.55;
    g.add(stem, bloom);
    g.userData.windPhase = rand() * Math.PI * 2;
    windObjects.push(g);
    return g;
  };

  const makeRock = () => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), rockMat);
    rock.position.y = 0.2;
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    rock.scale.set(1 + rand() * 0.6, 0.6 + rand() * 0.4, 1 + rand() * 0.6);
    rock.castShadow = true;
    return rock;
  };

  const glassMat = toon(0xbfeaff);
  const boxMat = toon(0xffffff);
  const chimneyMat = toon(0xb7847a);
  const makeHouse = (mat) => {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.75, 2.2), mat);
    walls.position.y = 0.94;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.38, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.38;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.05), doorMat);
    door.position.set(0, 0.45, 1.13);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.05), glassMat);
    win.position.set(0.6, 1.0, 1.13);
    const win2 = win.clone();
    win2.position.x = -0.6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.14), boxMat);
    box.position.set(0.6, 0.78, 1.2);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.8, 8), chimneyMat);
    chimney.position.set(0.55, 2.4, -0.4);
    walls.castShadow = roof.castShadow = chimney.castShadow = true;
    const porch = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.16, 0.72), toon(0xe7c79d));
    porch.position.set(0, 0.16, 1.28);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 0.42), toon(0xc6a17c));
    step.position.set(0, 0.08, 1.72);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), toon(0xffd36e));
    knob.position.set(0.16, 0.48, 1.17);
    const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.18), toon(0x9b6b56));
    flowerBox.position.set(0.6, 0.73, 1.2);
    const flowerHeads = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), petalMats[i]);
      bloom.position.set(0.42 + i * 0.18, 0.9, 1.23);
      flowerHeads.add(bloom);
    }
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.12, 2.34), toon(0xffe3b5));
    roofTrim.position.set(0, 0.18, 0);
    g.add(walls, roof, door, win, win2, box, chimney, porch, step, knob, flowerBox, flowerHeads, roofTrim);
    return g;
  };

  // Each destination gets a discoverable cave entrance, boulders and a little grove.
  let caveSpawn = null;
  for (const island of islands) {
    const baseY = localHeight(0, 0, island.radius, island.height);
    const cave = new THREE.Group();
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.72, 8, 18, Math.PI), caveMat);
    arch.rotation.z = Math.PI;
    arch.position.y = 2.1;
    const darkness = new THREE.Mesh(new THREE.CircleGeometry(2.0, 18), caveInner);
    darkness.position.set(0, 1.65, -0.12);
    const tunnel = new THREE.Mesh(
      new THREE.CylinderGeometry(1.95, 1.95, 7, 16, 1, true, 0, Math.PI),
      caveInner
    );
    tunnel.rotation.x = Math.PI / 2;
    tunnel.rotation.z = Math.PI / 2;
    tunnel.position.set(0, 1.65, -2.8);
    const caveFloor = new THREE.Mesh(new THREE.CircleGeometry(1.85, 18), toon(0x65768a));
    caveFloor.rotation.x = -Math.PI / 2;
    caveFloor.position.set(0, 0.12, -2.6);
    cave.add(arch, darkness, tunnel, caveFloor);
    cave.position.set(island.x + island.radius * 0.52, Math.max(0.5, baseY - 1.8), island.z - 2);
    cave.rotation.y = -0.55;
    if (!caveSpawn) {
      const entranceForward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), cave.rotation.y);
      const spawnX = cave.position.x + entranceForward.x * 6.2;
      const spawnZ = cave.position.z + entranceForward.z * 6.2;
      caveSpawn = new THREE.Vector3(spawnX, Math.max(0, heightAt(spawnX, spawnZ)) + 0.12, spawnZ);
    }
    group.add(cave);
    // Raised lookout terraces make each destination feel like a little vertical adventure.
    for (let terrace = 0; terrace < 3; terrace++) {
      const angle = terrace * Math.PI * 2 / 3 + 0.4;
      const tx = island.x + Math.cos(angle) * island.radius * 0.34;
      const tz = island.z + Math.sin(angle) * island.radius * 0.34;
      const base = Math.max(1.2, localHeight(tx - island.x, tz - island.z, island.radius, island.height));
      const topY = base + 4.2 + terrace * 0.55;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.8, topY - base, 9), caveMat);
      pillar.position.set(tx, base + (topY - base) / 2, tz);
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.9, 0.75, 12), toon(island.grass));
      deck.position.set(tx, topY, tz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.16, 6, 24), toon(island.sand));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(tx, topY + 0.42, tz);
      group.add(pillar, deck, rim);
      // Curved stepping stones lead up to the lookout instead of leaving it as an unreachable prop.
      for (let stepIndex = 0; stepIndex < 8; stepIndex++) {
        const progress = (stepIndex + 1) / 9;
        const stepAngle = angle + 0.62;
        const stepRadius = island.radius * 0.34 * (1 - progress) + 4.2 * progress;
        const stepX = island.x + Math.cos(stepAngle) * stepRadius;
        const stepZ = island.z + Math.sin(stepAngle) * stepRadius;
        const stepY = base + (topY - base) * progress;
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 1.25), toon(island.sand));
        stair.position.set(stepX, stepY, stepZ);
        stair.rotation.y = -stepAngle;
        stair.castShadow = stair.receiveShadow = true;
        group.add(stair);
      }
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), toon(island.tree));
      beacon.position.set(tx, topY + 1.0, tz);
      group.add(beacon);
    }
    for (let k = 0; k < 9; k++) {
      const boulder = makeRock();
      const a = k * Math.PI * 2 / 9;
      boulder.position.set(island.x + Math.cos(a) * island.radius * 0.66, 0.25, island.z + Math.sin(a) * island.radius * 0.66);
      boulder.scale.multiplyScalar(1.2 + rand() * 1.7);
      group.add(boulder);
    }
  }

  const placed = [];
  for (let i = 0, n = 0; n < trees && i < trees * 4; i++) {
    const x = (rand() - 0.5) * 126;
    const z = (rand() - 0.5) * 126;
    const h = heightAt(x, z);
    if (h < 1.0 || h > 5.0) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 2.2)) continue;
    placed.push({ x, z });
    n++;
    const roll = rand();
    let obj;
    if (roll < 0.42) obj = makeTree(0.8 + rand() * 0.6);
    else if (roll < 0.62) obj = makeTuft();
    else if (roll < 0.85) obj = makeFlower();
    else obj = makeRock();
    obj.position.set(x, h, z);
    obj.rotation.y = rand() * Math.PI * 2;
    group.add(obj);
  }

  [
    [-6, -4, 0],
    [8, 5, 1],
    [-10, 9, 2],
  ].forEach(([x, z, m]) => {
    const house = makeHouse(houseMats[m]);
    house.position.set(x, heightAt(x, z), z);
    house.rotation.y = rand() * 0.5;
    group.add(house);
  });

  // ---------- Collectible stars (Star Hunt mode) ----------
  const stars = [];
  const objectives = [];
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffe27a,
    emissive: 0xffc93c,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  for (let tries = 0; stars.length < starCount && tries < 5000; tries++) {
    const x = (rand() - 0.5) * 70;
    const z = (rand() - 0.5) * 70;
    const h = heightAt(x, z);
    if (h < 1.2 || h > 4.5 || Math.hypot(x, z) < 6) continue;
    if (stars.some((s) => Math.hypot(s.home.x - x, s.home.z - z) < 6)) continue;
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), starMat);
    const home = new THREE.Vector3(x, h + 1.4, z);
    mesh.position.copy(home);
    group.add(mesh);
    stars.push({ mesh, home, taken: false });
  }

  // Shell beachcomber: shells are placed along the central island's sandy shoreline.
  if (mode === 'shells') {
    const shellMats = [0xffb8cf, 0xffd69b, 0xf7e7ff, 0xffa98f].map((color) => new THREE.MeshToonMaterial({ color, roughness: 0.7 }));
    const shellInner = new THREE.MeshToonMaterial({ color: 0xfff1d7 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.18;
      const r = 48 + (i % 3) * 2.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const shell = new THREE.Group();
      const fan = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), shellMats[i % shellMats.length]);
      fan.scale.set(1.1, 0.42, 0.7);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 6), shellInner);
      inner.position.y = 0.12;
      shell.add(fan, inner);
      shell.position.set(x, Math.max(0.35, heightAt(x, z)) + 0.35, z);
      shell.rotation.y = a;
      group.add(shell);
      objectives.push({ mesh: shell, taken: false, homeY: shell.position.y, phase: rand() * Math.PI * 2, kind: 'shell' });
    }
  }

  // Crystal cave quest: glowing crystals sit in and around each island's cave mouth.
  if (mode === 'caves') {
    const crystalMaterials = [0x9beaff, 0xc7a4ff, 0xffa9cf].map((color) =>
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.72, roughness: 0.28 })
    );
    for (let i = 0; i < 12; i++) {
      const island = islands[i % islands.length];
      const a = Math.floor(i / islands.length) * Math.PI * 0.5 + 0.35;
      // Place the crystals around the cave mouth, so the quest feels like a cave expedition.
      const caveX = island.x + island.radius * 0.52;
      const caveZ = island.z - 2;
      const x = caveX + Math.cos(a) * 4.2;
      const z = caveZ + Math.sin(a) * 4.2;
      const crystal = new THREE.Group();
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.7 + (i % 3) * 0.18, 0), crystalMaterials[i % crystalMaterials.length]);
      shard.scale.y = 1.8;
      const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), toon(0x667b91));
      base.position.y = -0.55;
      crystal.add(shard, base);
      crystal.position.set(x, Math.max(1.2, heightAt(x, z)) + 1.05, z);
      group.add(crystal);
      objectives.push({ mesh: crystal, taken: false, homeY: crystal.position.y, phase: rand() * Math.PI * 2, kind: 'crystal' });
    }
  }


  // ---------- Main island walking paths ----------
  // Broad, softly winding paths make the central island read like a designed game level.
  const pathMat = new THREE.MeshToonMaterial({ color: 0xe8c995, gradientMap: gradient });
  const pathEdgeMat = new THREE.MeshToonMaterial({ color: 0xcaa878, gradientMap: gradient });
  const paths = [
    [[0, 0], [8, 4], [15, 10], [24, 13], [34, 12], [43, 7], [50, 2]],
    [[8, 4], [4, 14], [-2, 23], [-10, 31], [-19, 35]],
    [[15, 10], [18, 20], [25, 29], [31, 38]],
  ];
  for (const coords of paths) {
    const curve = new THREE.CatmullRomCurve3(coords.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const steps = 100;
    const positions = [];
    const indices = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const point = curve.getPoint(u);
      const tangent = curve.getTangent(u).normalize();
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const width = 1.65 + Math.sin(u * Math.PI) * 0.28;
      for (const sign of [-1, 1]) {
        const x = point.x + side.x * width * sign;
        const z = point.z + side.z * width * sign;
        positions.push(x, heightAt(x, z) + 0.14, z);
      }
      if (i < steps) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, pathMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Stone edging and small stepping-stone clusters make path junctions readable.
  for (const [cx, cz] of [[8, 4], [24, 13], [-2, 23], [25, 29]]) {
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const x = cx + Math.cos(a) * (2.5 + (i % 2) * 0.55);
      const z = cz + Math.sin(a) * (2.5 + (i % 2) * 0.55);
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), pathEdgeMat);
      stone.position.set(x, heightAt(x, z) + 0.2, z);
      stone.scale.set(1.25, 0.34, 0.9);
      stone.rotation.y = a;
      group.add(stone);
    }
  }

  // A small central plaza gives the spawn point a deliberate landmark.
  const plaza = new THREE.Group();
  const plazaBase = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.8, 0.28, 12), pathEdgeMat);
  plazaBase.position.y = heightAt(0, 0) + 0.14;
  const plazaTop = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 5.2, 0.12, 12), pathMat);
  plazaTop.position.y = heightAt(0, 0) + 0.34;
  plaza.add(plazaBase, plazaTop);
  plaza.position.set(0, 0, 0);
  group.add(plaza);

  // A small fountain garden and warm path lanterns give the central island a recognizable hub.
  const fountain = new THREE.Group();
  const fountainStone = toon(0xd8c7b2);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.2, 0.55, 16), fountainStone);
  basin.position.y = 0.28;
  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 0.08, 20), new THREE.MeshPhysicalMaterial({
    color: 0x8ce4e8, roughness: 0.16, metalness: 0.08, transparent: true, opacity: 0.88
  }));
  basinWater.position.y = 0.58;
  const fountainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.0, 10), fountainStone);
  fountainStem.position.y = 0.95;
  const fountainTop = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), toon(0xf4d7e3));
  fountainTop.position.y = 1.55;
  fountain.add(basin, basinWater, fountainStem, fountainTop);
  fountain.position.set(18, heightAt(18, -8), -8);
  fountain.rotation.y = 0.2;
  group.add(fountain);

  const lanternMetal = toon(0x8b6b58);
  const lanternGlow = new THREE.MeshBasicMaterial({ color: 0xffe5a6 });
  for (const [x, z] of [[7, 5], [25, 14], [3, 22], [-10, 30], [39, 9], [29, 36]]) {
    const post = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 2.5, 8), lanternMetal);
    pole.position.y = 1.25;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.62), lanternMetal);
    cap.position.y = 2.55;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), lanternGlow);
    lamp.position.y = 2.25;
    post.add(pole, cap, lamp);
    post.position.set(x, heightAt(x, z), z);
    group.add(post);
  }

  for (const [x, z] of [[-16, 12], [-22, 24], [10, 31], [33, 20], [38, -3], [-8, 38]]) {
    const flower = makeFlower();
    flower.position.set(x, heightAt(x, z), z);
    flower.scale.setScalar(1.15 + rand() * 0.45);
    group.add(flower);
  }

  // ---------- Clouds ----------
  const cloudMat = toon(0xffffff);
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + rand() * 0.8, 10, 8), cloudMat);
      puff.position.set(j * 1.6 - 2.4, rand() * 0.5, rand() * 0.8);
      cloud.add(puff);
    }
    cloud.position.set((rand() - 0.5) * 380, 22 + rand() * 8, (rand() - 0.5) * 380);
    clouds.push(cloud);
    group.add(cloud);
  }

  // ---------- Distant island silhouettes ----------
  // Layered low-poly landforms create a horizon so the playable map never feels like a small floating patch.
  const backdrop = new THREE.Group();
  const distantLandMats = [0x83b9b0, 0x91c7bd, 0xa4d4c8].map((color) =>
    new THREE.MeshToonMaterial({ color, gradientMap: gradient, fog: true })
  );
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + 0.12;
    const radius = 142 + (i % 3) * 19;
    const base = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), distantLandMats[i % distantLandMats.length]);
    base.scale.set(19 + rand() * 16, 11 + rand() * 8, 18 + rand() * 15);
    base.position.set(Math.cos(angle) * radius, -1.5, Math.sin(angle) * radius);
    backdrop.add(base);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(15 + rand() * 12, 28 + rand() * 22, 7), distantLandMats[(i + 1) % distantLandMats.length]);
    peak.position.set(base.position.x + Math.cos(angle + 0.7) * 7, 12, base.position.z + Math.sin(angle + 0.7) * 7);
    peak.rotation.y = rand() * Math.PI;
    backdrop.add(peak);
  }
  group.add(backdrop);

  // Extra islands use the same terrain palette and are joined by walkable wooden bridges.
  function addIslandTerrain(island) {
    const size = island.radius * 2.35;
    const geo = new THREE.PlaneGeometry(size, size, 90, 90);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const islandColors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color(island.sand);
    const grass = new THREE.Color(island.grass);
    const rock = new THREE.Color(island.rock);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = localHeight(x, z, island.radius, island.height);
      pos.setY(i, h);
      const col = h < 0.4 ? sand : h < 4.2 ? grass : rock;
      islandColors.set([col.r, col.g, col.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(islandColors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }));
    mesh.position.set(island.x, 0, island.z);
    mesh.receiveShadow = true;
    group.add(mesh);
    for (let n = 0; n < 42; n++) {
      const angle = rand() * Math.PI * 2;
      const radius = Math.sqrt(rand()) * island.radius * 0.72;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const h = localHeight(x, z, island.radius, island.height);
      if (h < 1) continue;
      const choice = rand();
      const tree = choice < 0.62 ? makeTree(0.7 + rand() * 0.65) : (choice < 0.86 ? makeFlower() : makeRock());
      if (tree.children?.[1]?.material?.color) tree.children[1].material = toon(island.tree);
      tree.position.set(island.x + x, h, island.z + z);
      tree.rotation.y = rand() * Math.PI * 2;
      if (tree.isGroup && tree.userData.windPhase === undefined) {
        tree.userData.windPhase = rand() * Math.PI * 2;
        windObjects.push(tree);
      }
      group.add(tree);
    }
    const house = makeHouse(houseMats[Math.floor(rand() * houseMats.length)]);
    house.position.set(island.x, localHeight(0, 0, island.radius, island.height), island.z);
    house.rotation.y = rand() * Math.PI * 2;
    group.add(house);

    // A little landmark garden on each island makes the destinations feel distinct.
    const markerMat = toon(island.name === 'sunny isle' ? 0xffd36e : island.name === 'flower isle' ? 0xffa6cf : 0xb9c9ff);
    const marker = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 8, 24), markerMat);
    marker.position.set(island.x, localHeight(0, 0, island.radius, island.height) + 2.3, island.z + 4.2);
    marker.rotation.x = Math.PI / 2;
    marker.castShadow = true;
    group.add(marker);
    // Distinct landmarks give the two new destinations something memorable to discover.
    if (island.name === 'starlight isle') {
      const lighthouse = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.7, 8.5, 10), toon(0xfff0df));
      tower.position.y = 4.25;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.19, 1.2, 1.35, 10), toon(0xff9fba));
      stripe.position.y = 4.4;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.5, 10), toon(0x6f8199));
      roof.position.y = 9.2;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
      lamp.position.y = 8.1;
      lighthouse.add(tower, stripe, roof, lamp);
      lighthouse.position.set(island.x + 9, localHeight(9, 0, island.radius, island.height), island.z - 5);
      group.add(lighthouse);
    }
    if (island.name === 'tidepool isle') {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(7, 32), new THREE.MeshPhysicalMaterial({
        color: 0x74d9dc, roughness: 0.18, transparent: true, opacity: 0.82, side: THREE.DoubleSide
      }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(island.x + 7, localHeight(7, 0, island.radius, island.height) + 0.16, island.z + 4);
      group.add(pool);
      for (let i = 0; i < 9; i++) {
        const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + rand() * 0.35, 0), toon([0xffa6b8, 0xf4d18c, 0xa6c8e8][i % 3]));
        const a = i / 9 * Math.PI * 2;
        pebble.position.set(island.x + 7 + Math.cos(a) * 7.2, localHeight(7 + Math.cos(a) * 7.2, Math.sin(a) * 7.2, island.radius, island.height) + 0.25, island.z + 4 + Math.sin(a) * 7.2);
        group.add(pebble);
      }
    }
    const sign = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.5, 8), trunkMat);
    post.position.y = 0.75;
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 0.18), houseMats[islands.indexOf(island) % houseMats.length]);
    board.position.y = 1.45;
    sign.add(post, board);
    sign.position.set(island.x - 5, localHeight(-5, 0, island.radius, island.height), island.z - 3);
    group.add(sign);
  }
  for (const island of islands) addIslandTerrain(island);

  // ---------- Sea foam and visible ocean currents ----------
  // Soft whitewater traces the island edges, with long curling current lines offshore.
  const foamGroup = new THREE.Group();
  const foamMaterials = [
    new THREE.MeshBasicMaterial({ color: 0xf4ffff, transparent: true, opacity: 0.82, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xbdf7f2, transparent: true, opacity: 0.58, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false }),
  ];
  const foamCurves = [];
  const foamCenters = [{ x: 0, z: 0, radius: 62 }, ...islands.map((i) => ({ x: i.x, z: i.z, radius: i.radius }))];
  for (const shore of foamCenters) {
    const shoreRadius = shore.radius * 0.89;
    for (let band = 0; band < 3; band++) {
      const points = [];
      const steps = 120;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const ripple = Math.sin(a * 9 + band * 2.1) * 0.7 + Math.sin(a * 17 - band) * 0.28;
        const radius = shoreRadius + band * 1.15 + ripple;
        points.push(new THREE.Vector3(
          shore.x + Math.cos(a) * radius,
          0.075 + band * 0.012 + Math.sin(a * 5 + band) * 0.018,
          shore.z + Math.sin(a) * radius
        ));
      }
      const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.22);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, band === 0 ? 0.19 : 0.11, 5, true), foamMaterials[band]);
      mesh.renderOrder = 3;
      foamGroup.add(mesh);
      foamCurves.push({ mesh, phase: band * 1.7 + shore.x * 0.01 });
    }
    // scattered rounded foam clusters break up the perfect ring and resemble surf wash
    for (let i = 0; i < 34; i++) {
      const a = rand() * Math.PI * 2;
      const radius = shoreRadius + (rand() - 0.5) * 4.2;
      const blob = new THREE.Mesh(
        new THREE.SphereGeometry(0.32 + rand() * 0.68, 8, 6),
        foamMaterials[i % foamMaterials.length]
      );
      blob.scale.y = 0.12;
      blob.position.set(shore.x + Math.cos(a) * radius, 0.1, shore.z + Math.sin(a) * radius);
      blob.rotation.y = rand() * Math.PI * 2;
      foamGroup.add(blob);
      foamCurves.push({ mesh: blob, phase: rand() * Math.PI * 2, blob: true });
    }
  }

  // Curled current trails form broad, looping ribbons across the open water.
  const currentMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8fffb, transparent: true, opacity: 0.34, depthWrite: false,
    side: THREE.DoubleSide
  });
  const currentTrails = [];
  for (let i = 0; i < 9; i++) {
    const cx = (rand() - 0.5) * 260;
    const cz = (rand() - 0.5) * 260;
    const points = [];
    const direction = rand() * Math.PI * 2;
    const length = 18 + rand() * 28;
    for (let j = 0; j <= 32; j++) {
      const u = j / 32;
      const bend = Math.sin(u * Math.PI * 2 + i) * (3 + i % 4);
      points.push(new THREE.Vector3(
        cx + Math.cos(direction) * (u - 0.5) * length + Math.cos(direction + Math.PI / 2) * bend,
        0.11 + Math.sin(u * Math.PI * 5 + i) * 0.025,
        cz + Math.sin(direction) * (u - 0.5) * length + Math.sin(direction + Math.PI / 2) * bend
      ));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const ribbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.16 + rand() * 0.13, 5, false), currentMaterial);
    ribbon.renderOrder = 3;
    foamGroup.add(ribbon);
    currentTrails.push({ mesh: ribbon, phase: rand() * Math.PI * 2, homeX: cx, homeZ: cz });
  }
  group.add(foamGroup);


  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xb98555, roughness: 0.86 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe8c79a, roughness: 0.8 });
  for (const bridge of bridges) {
    const dx = bridge.bx - bridge.ax, dz = bridge.bz - bridge.az;
    const length = Math.hypot(dx, dz);
    const angle = Math.atan2(-dz, dx);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(length, 0.42, 5.6), bridgeMat);
    deck.position.set((bridge.ax + bridge.bx) / 2, 0.48, (bridge.az + bridge.bz) / 2);
    deck.rotation.y = angle;
    deck.castShadow = deck.receiveShadow = true;
    group.add(deck);
    for (const side of [-2.55, 2.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.55, 0.22), railMat);
      rail.position.set((bridge.ax + bridge.bx) / 2, 0.9, (bridge.az + bridge.bz) / 2);
      rail.rotation.y = angle;
      rail.position.x += Math.sin(angle) * side;
      rail.position.z += Math.cos(angle) * side;
      group.add(rail);
    }
  }

  // Small colorful fish schools swim close to the surface so they can be spotted from the islands.
  const fishSchools = [];
  // Underwater scenery: a broken ship, coral gardens, boulders and drifting bubble columns.
  const underwaterDecor = new THREE.Group();

  // A clearly visible sandy ocean floor fills the whole swim basin.
  const seabedMat = new THREE.MeshToonMaterial({ color: 0xcdb987, gradientMap: gradient });
  const seabed = new THREE.Mesh(new THREE.CircleGeometry(104, 96), seabedMat);
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(320, -15.5, 320);
  seabed.scale.set(1.12, 1, 0.92);
  underwaterDecor.add(seabed);

  // Broad overlapping sand banks create a natural, uneven seabed rather than a flat dark disc.
  const sandMats = [0xe4cf9a, 0xd8c18b, 0xcab17c, 0xf0dba8].map((color) =>
    new THREE.MeshToonMaterial({ color, gradientMap: gradient })
  );
  const sandBanks = [
    { x: 320, z: 320, r: 43, sx: 1.45, sz: 1.12 },
    { x: 286, z: 337, r: 24, sx: 1.35, sz: 0.82 },
    { x: 354, z: 300, r: 27, sx: 1.5, sz: 0.9 },
    { x: 362, z: 353, r: 22, sx: 1.2, sz: 0.95 },
    { x: 287, z: 286, r: 19, sx: 1.35, sz: 0.8 },
  ];
  for (let i = 0; i < sandBanks.length; i++) {
    const bank = sandBanks[i];
    const dune = new THREE.Mesh(new THREE.CircleGeometry(bank.r, 48), sandMats[i % sandMats.length]);
    dune.rotation.x = -Math.PI / 2;
    dune.position.set(bank.x, -15.28 + i * 0.012, bank.z);
    dune.scale.set(bank.sx, bank.sz, 1);
    underwaterDecor.add(dune);
  }

  // Fine curved ripple lines make the sand read as a textured seabed at normal play distance.
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xf4dfae, transparent: true, opacity: 0.42, depthWrite: false });
  for (let i = 0; i < 34; i++) {
    const x = 278 + rand() * 84;
    const z = 278 + rand() * 84;
    const length = 2.5 + rand() * 7;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x - length, -15.18, z),
      new THREE.Vector3(x, -15.17, z + (rand() - 0.5) * 1.4),
      new THREE.Vector3(x + length, -15.18, z + (rand() - 0.5) * 0.8)
    );
    const ripple = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.055, 5, false), rippleMat);
    underwaterDecor.add(ripple);
  }

  // Shells, pebbles and low sand ripples give Hachiware a visible foreground floor.
  const shellMats = [0xffe8cf, 0xf6c6b5, 0xfff4dc].map((color) =>
    new THREE.MeshToonMaterial({ color, gradientMap: gradient })
  );
  for (let i = 0; i < 52; i++) {
    const a = rand() * Math.PI * 2;
    const radius = 5 + Math.sqrt(rand()) * 78;
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.22 + rand() * 0.3, 9, 6), shellMats[i % shellMats.length]);
    shell.position.set(320 + Math.cos(a) * radius, -15.02, 320 + Math.sin(a) * radius);
    shell.scale.set(1.35, 0.42, 0.9);
    shell.rotation.y = rand() * Math.PI * 2;
    underwaterDecor.add(shell);
  }

  // Layered rock shelves and boulders frame the basin instead of leaving it as an empty square.
  const reefRockMats = [0x456b7c, 0x547d88, 0x6b8790].map((c) => new THREE.MeshToonMaterial({ color: c, gradientMap: gradient }));
  for (let i = 0; i < 44; i++) {
    const a = rand() * Math.PI * 2;
    const radius = 48 + rand() * 55;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + rand() * 4.2, 1), reefRockMats[i % reefRockMats.length]);
    rock.position.set(320 + Math.cos(a) * radius, -13.5 + rand() * 2.5, 320 + Math.sin(a) * radius);
    rock.scale.set(1.2 + rand(), 0.65 + rand() * 0.55, 1 + rand());
    rock.rotation.set(rand() * 0.5, rand() * Math.PI, rand() * 0.35);
    rock.castShadow = true;
    underwaterDecor.add(rock);
  }

  // Tall swaying kelp and soft glowing anemones add height and color around Hachiware.
  const kelp = [];
  const kelpMats = [0x3b9b83, 0x58b69b, 0x79c6a6].map((c) =>
    new THREE.MeshToonMaterial({ color: c, gradientMap: gradient, side: THREE.DoubleSide })
  );
  for (let i = 0; i < 38; i++) {
    const plant = new THREE.Group();
    const height = 3.5 + rand() * 5.5;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, height, 7), kelpMats[i % kelpMats.length]);
    stem.position.y = height / 2;
    plant.add(stem);
    for (let leaf = 0; leaf < 5; leaf++) {
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.58, 8, 6), kelpMats[(i + leaf) % kelpMats.length]);
      blade.scale.set(0.38, 1.55, 0.12);
      blade.position.set((leaf % 2 ? 1 : -1) * (0.35 + leaf * 0.12), height * (0.25 + leaf * 0.13), 0);
      blade.rotation.z = (leaf % 2 ? -1 : 1) * (0.45 + leaf * 0.08);
      plant.add(blade);
    }
    plant.position.set(320 + (rand() - 0.5) * 150, -15.2, 320 + (rand() - 0.5) * 145);
    plant.userData = { phase: rand() * Math.PI * 2 };
    kelp.push(plant);
    underwaterDecor.add(plant);
  }

  const glowMats = [0xff8dbb, 0x9ce9e0, 0xc4a5ff].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8, roughness: 0.4 })
  );
  for (let i = 0; i < 24; i++) {
    const flower = new THREE.Group();
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowMats[i % glowMats.length]);
    center.scale.y = 0.7;
    flower.add(center);
    for (let p = 0; p < 6; p++) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), glowMats[i % glowMats.length]);
      petal.scale.set(1, 0.45, 0.7);
      petal.position.set(Math.cos(p * Math.PI / 3) * 0.38, 0, Math.sin(p * Math.PI / 3) * 0.38);
      flower.add(petal);
    }
    flower.position.set(320 + (rand() - 0.5) * 130, -14.8, 320 + (rand() - 0.5) * 125);
    underwaterDecor.add(flower);
  }

  // Broken columns and a little sunken shrine create a second exploration landmark.
  const ruinMat = new THREE.MeshToonMaterial({ color: 0x7895a0, gradientMap: gradient });
  for (let i = 0; i < 7; i++) {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 4 + rand() * 3, 10), ruinMat);
    const a = i * Math.PI * 2 / 7;
    column.position.set(320 + Math.cos(a) * 22, -12.8, 320 + Math.sin(a) * 22);
    column.rotation.z = (rand() - 0.5) * 0.5;
    column.rotation.x = (rand() - 0.5) * 0.5;
    underwaterDecor.add(column);
  }
  const shrine = new THREE.Group();
  const shrineBase = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 6), ruinMat);
  shrineBase.position.y = -13.7;
  const shrineTop = new THREE.Mesh(new THREE.BoxGeometry(7, 0.8, 5), ruinMat);
  shrineTop.position.y = -10.9;
  shrine.add(shrineBase, shrineTop);
  for (const x of [-2.7, 2.7]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.6, 8), ruinMat);
    pillar.position.set(x, -12.1, 0);
    shrine.add(pillar);
  }
  shrine.position.set(355, 0, 345);
  underwaterDecor.add(shrine);
  const wreckWood = toon(0x805b49), wreckTrim = toon(0xc89b69);
  const wreck = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(13, 2.4, 4.2), wreckWood);
  hull.position.y = -5.8; hull.rotation.z = -0.16; wreck.add(hull);
  for (let i = 0; i < 7; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.6 + rand() * 2, 0.24), wreckTrim);
    plank.position.set(-4.5 + i * 1.5, -3.2, (rand() - .5) * 2.8);
    plank.rotation.z = (rand() - .5) * .35;
    wreck.add(plank);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(.18,.24,9,8), wreckTrim);
  mast.position.set(-1,-1.2,0); mast.rotation.z=.22; wreck.add(mast);
  wreck.position.set(290,-8,320); wreck.rotation.y=.65; underwaterDecor.add(wreck);
  // A second landmark creates a real destination to swim toward in the offshore zone.
  const underwaterArch = new THREE.Group();
  const archMat = toon(0x5a91a4);
  const archLegGeo = new THREE.CylinderGeometry(0.55, 0.8, 8, 8);
  for (const side of [-4, 4]) {
    const leg = new THREE.Mesh(archLegGeo, archMat);
    leg.position.set(side, -5.5, 0);
    underwaterArch.add(leg);
  }
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(4, 0.65, 8, 24, Math.PI), archMat);
  archTop.rotation.z = Math.PI;
  archTop.position.y = -1.5;
  underwaterArch.add(archTop);
  underwaterArch.position.set(385, 0, 285);
  underwaterDecor.add(underwaterArch);

  // A softly lit surface shimmer and broad sunbeams make the deep sea read as underwater.
  const surfaceGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshBasicMaterial({ color: 0x75dff1, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
  );
  surfaceGlow.rotation.x = -Math.PI / 2;
  surfaceGlow.position.set(320, -1.55, 320);
  underwaterDecor.add(surfaceGlow);
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xa5efff, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 12; i++) {
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.35 + rand() * 0.55, 2.2 + rand() * 1.8, 17, 10, 1, true), rayMat);
    ray.position.set(230 + rand() * 180, -8.2, 230 + rand() * 180);
    ray.rotation.z = (rand() - 0.5) * 0.12;
    underwaterDecor.add(ray);
  }

  // The kelp garden is a recognizable destination with a dense, colorful plant grove.
  for (let i = 0; i < 28; i++) {
    const plant = new THREE.Group();
    const height = 4 + rand() * 6;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, height, 7), kelpMats[i % kelpMats.length]);
    stem.position.y = height / 2;
    plant.add(stem);
    for (let leaf = 0; leaf < 4; leaf++) {
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), kelpMats[(i + leaf) % kelpMats.length]);
      blade.scale.set(0.32, 1.55, 0.13);
      blade.position.set((leaf % 2 ? 1 : -1) * 0.55, height * (0.3 + leaf * 0.14), 0);
      blade.rotation.z = leaf % 2 ? -0.5 : 0.5;
      plant.add(blade);
    }
    plant.position.set(270 + (rand() - 0.5) * 30, -15.2, 365 + (rand() - 0.5) * 34);
    plant.userData = { phase: rand() * Math.PI * 2 };
    kelp.push(plant);
    underwaterDecor.add(plant);
  }
  const pearlMat = new THREE.MeshStandardMaterial({ color: 0xfff0cf, emissive: 0xffd8a1, emissiveIntensity: 0.35, roughness: 0.2 });
  for (let i = 0; i < 11; i++) {
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), pearlMat);
    const a = i / 11 * Math.PI * 2;
    pearl.position.set(270 + Math.cos(a) * 12, -11.5 + Math.sin(i * 2) * 0.7, 365 + Math.sin(a) * 12);
    underwaterDecor.add(pearl);
  }

  // A second, smaller wreck sits beyond the first one to reward swimming farther out.
  const smallWreck = new THREE.Group();
  const smallHull = new THREE.Mesh(new THREE.BoxGeometry(8, 1.8, 3.2), wreckWood);
  smallHull.position.y = -9.2;
  smallHull.rotation.z = 0.12;
  smallWreck.add(smallHull);
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), wreckTrim);
    rib.position.set(-3 + i * 1.5, -7.6, (rand() - 0.5) * 2);
    smallWreck.add(rib);
  }
  smallWreck.position.set(410, 0, 365);
  smallWreck.rotation.y = -0.35;
  underwaterDecor.add(smallWreck);

  const coralMats=[toon(0xff8bb5),toon(0xffc66e),toon(0x9e9bff),toon(0x68d7c0)];
  for(let i=0;i<46;i++){
    const coral=new THREE.Group(), mat=coralMats[i%coralMats.length];
    for(let b=0;b<3+Math.floor(rand()*3);b++){
      const branch=new THREE.Mesh(new THREE.CylinderGeometry(.08,.18,.9+rand()*1.5,6),mat);
      branch.position.set((rand()-.5)*.8,.5+rand()*.45,(rand()-.5)*.8);
      branch.rotation.z=(rand()-.5)*.8; coral.add(branch);
    }
    coral.position.set(320 + (rand()-.5)*95,-8+(rand()-.5)*1.5,320 + (rand()-.5)*95);
    underwaterDecor.add(coral);
  }
  for(let i=0;i<34;i++){
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.1+rand()*1.8,1),toon(0x607f91));
    rock.position.set(320 + (rand()-.5)*120,-10+rand()*2,320 + (rand()-.5)*120);
    rock.scale.y=.65; underwaterDecor.add(rock);
  }
  const bubbles=[];
  const bubbleMat=new THREE.MeshBasicMaterial({color:0xc9f7ff,transparent:true,opacity:.58});
  const bubbleGeo=new THREE.SphereGeometry(.12,8,6);
  for(let i=0;i<65;i++){
    const bubble=new THREE.Mesh(bubbleGeo,bubbleMat);
    bubble.userData={phase:rand()*Math.PI*2,speed:.6+rand()*1.2,baseY:-8-rand()*7};
    bubble.position.set(320 + (rand()-.5)*100,bubble.userData.baseY,320 + (rand()-.5)*100);
    bubbles.push(bubble); underwaterDecor.add(bubble);
  }
  group.add(underwaterDecor);
  const fishColors = [0xff9fb8, 0xffd66e, 0x83d7d1, 0xb7a6f6, 0xffffff];
  const fishBodyGeo = new THREE.SphereGeometry(0.42, 12, 8);
  const fishTailGeo = new THREE.ConeGeometry(0.22, 0.42, 4);
  const fishEyeGeo = new THREE.SphereGeometry(0.055, 8, 6);
  for (let i = 0; i < 7; i++) {
    const school = new THREE.Group();
    const count = 4 + Math.floor(rand() * 4);
    for (let j = 0; j < count; j++) {
      const fish = new THREE.Group();
      const material = new THREE.MeshToonMaterial({ color: fishColors[Math.floor(rand() * fishColors.length)] });
      const body = new THREE.Mesh(fishBodyGeo, material);
      body.scale.set(1.25, 0.72, 0.72);
      const tail = new THREE.Mesh(fishTailGeo, material);
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -0.52;
      const eye = new THREE.Mesh(fishEyeGeo, new THREE.MeshBasicMaterial({ color: 0x263445 }));
      eye.position.set(0.28, 0.13, 0.25);
      fish.add(body, tail, eye);
      fish.position.set((rand() - 0.5) * 5, (rand() - 0.5) * 0.18, (rand() - 0.5) * 3);
      school.add(fish);
    }
    school.position.set(320 + (rand() - 0.5) * 115, -5.2 - rand() * 3.5, 320 + (rand() - 0.5) * 115);
    school.userData = { phase: rand() * Math.PI * 2, speed: 1.2 + rand() * 1.1, radius: 5 + rand() * 9, homeX: school.position.x, homeZ: school.position.z };
    fishSchools.push(school);
    group.add(school);
  }

  // Spawn on clear ground beside the plaza, not on top of the raised spawn landmark.
  const spawn = new THREE.Vector3(0, Math.max(heightAt(0, -10), 0) + 0.12, -10);

  function update(t, dt) {
    const pa = waterGeo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = baseX[i];
      const z = baseZ[i];
      pa.setY(
        i,
        Math.sin(x * 0.35 + t * 1.1) * 0.18 +
          Math.cos(z * 0.28 - t * 0.9) * 0.14 +
          Math.sin((x + z) * 0.6 + t * 1.7) * 0.05
      );
    }
    pa.needsUpdate = true;
    waterGeo.computeVertexNormals();

    for (const item of foamCurves) {
      const pulse = 0.88 + Math.sin(t * 1.7 + item.phase) * 0.12;
      if (item.blob) item.mesh.scale.x = (0.32 + 0.68 * pulse) * (item.mesh.userData.baseScale || 1);
      item.mesh.material.opacity = (item.blob ? 0.42 : 0.82) * pulse;
    }
    for (const trail of currentTrails) {
      trail.mesh.position.x = Math.sin(t * 0.12 + trail.phase) * 1.8;
      trail.mesh.position.z = Math.cos(t * 0.1 + trail.phase) * 1.8;
      trail.mesh.material.opacity = 0.22 + (Math.sin(t * 1.1 + trail.phase) + 1) * 0.07;
    }
    for (const cl of clouds) {
      cl.position.x += dt * 1.5;
      if (cl.position.x > 200) cl.position.x = -200;
    }
    for (const plant of windObjects) {
      plant.rotation.z = Math.sin(t * 1.15 + plant.userData.windPhase) * 0.035;
      plant.rotation.x = Math.cos(t * 0.82 + plant.userData.windPhase) * 0.022;
    }
    for (const school of fishSchools) {
      const data = school.userData;
      const angle = t * data.speed * 0.12 + data.phase;
      school.position.x = data.homeX + Math.cos(angle) * data.radius;
      school.position.z = data.homeZ + Math.sin(angle) * data.radius;
      school.rotation.y = -angle + Math.PI / 2;
      school.children.forEach((fish, i) => {
        fish.position.y = Math.sin(t * 4 + i) * 0.12;
        fish.children[1].rotation.y = Math.sin(t * 9 + i) * 0.28;
      });
    }
    for (const plant of kelp) {
      plant.rotation.z = Math.sin(t * 1.1 + plant.userData.phase) * 0.12;
      plant.rotation.x = Math.cos(t * 0.85 + plant.userData.phase) * 0.07;
    }
    for (const bubble of bubbles) {
      const d=bubble.userData;
      bubble.position.y=d.baseY+((t*d.speed+ d.phase)%10);
      bubble.position.x += Math.sin(t*1.3+d.phase)*dt*.12;
    }
    for (const s of stars) {
      if (s.taken) continue;
      const phase = s.home.x * 0.07 + s.home.z * 0.05;
      s.mesh.position.x = s.home.x + Math.sin(t * 0.9 + phase) * 0.55;
      s.mesh.position.z = s.home.z + Math.cos(t * 0.8 + phase) * 0.55;
      s.mesh.position.y = s.home.y + Math.sin(t * 2.6 + phase) * 0.48;
      s.mesh.rotation.y += dt * 3.2;
      s.mesh.rotation.z = Math.sin(t * 1.8 + phase) * 0.22;
    }
    for (const objective of objectives) {
      if (objective.taken) continue;
      const mesh = objective.mesh;
      mesh.position.y = objective.homeY + Math.sin(t * (objective.kind === 'crystal' ? 2.2 : 1.7) + objective.phase) * (objective.kind === 'crystal' ? 0.22 : 0.12);
      mesh.rotation.y += dt * (objective.kind === 'crystal' ? 1.35 : 0.65);
      if (objective.kind === 'crystal') mesh.rotation.z = Math.sin(t * 1.5 + objective.phase) * 0.1;
    }
  }

  function dispose() {
    scene.remove(group);
    group.traverse((o) => o.geometry && o.geometry.dispose());
    starMat.dispose();
    fishBodyGeo.dispose();
    fishTailGeo.dispose();
    fishEyeGeo.dispose();
    bubbleGeo.dispose();
    foamGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    foamMaterials.forEach((m) => m.dispose());
    currentMaterial.dispose();
  }

  return { group, heightAt, spawn, caveSpawn, stars, objectives, update, dispose };
}
