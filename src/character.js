import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Original plush-style characters. These are NOT official Chiikawa designs.
// Models are sculpted by tools/gen_characters.py and stored in public/models/.

export const CHARACTERS = {
  mochi: { label: 'Mochi', file: 'models/mochi.glb', body: 0xfff9f2 },
  calico: { label: 'Calico', file: 'models/calico.glb', body: 0xfff4e6, patch: 0xd9a06a },
  bunny: { label: 'Bunny', file: 'models/bunny.glb', body: 0xf5f0ff },
};

// Soft two-tone ramp for an anime-style toon look.
const gradient = new THREE.DataTexture(new Uint8Array([120, 200, 255]), 3, 1, THREE.RedFormat);
gradient.minFilter = THREE.NearestFilter;
gradient.magFilter = THREE.NearestFilter;
gradient.needsUpdate = true;


const loader = new GLTFLoader();
const cache = new Map();

function loadGLB(file) {
  if (!cache.has(file)) {
    cache.set(
      file,
      loader.loadAsync(`${import.meta.env.BASE_URL}${file}`).then((gltf) => gltf.scene)
    );
  }
  return cache.get(file);
}

// Part colours, chosen by node name so they don't depend on the GLB's colour data.
const colorFor = (name, bodyColor, patchColor) => {
  if (name.startsWith('earin')) return 0xffa8c4;
  if (name.startsWith('eye')) return 0x2b2024;
  if (name.startsWith('cheek')) return 0xff7fa6;
  if (name.startsWith('patch')) return patchColor;
  return bodyColor;
};

// Clone the loaded scene and colour each part with a toon material.
function prepare(scene, { body, patch }) {
  const clone = scene.clone(true);
  const meshes = [];
  clone.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) {
    o.castShadow = true;
    o.receiveShadow = false;
    // Some exported meshes have no normals; without them the toon shader renders black.
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.material = new THREE.MeshToonMaterial({
      color: colorFor(o.name, body, patch),
      gradientMap: gradient,
    });
  }
  return clone;
}

export async function makeCharacter(key = 'mochi') {
  const def = CHARACTERS[key] ?? CHARACTERS.mochi;
  const source = await loadGLB(def.file);
  if (!source) throw new Error(`The ${def.label} model file did not contain a scene.`);
  const model = prepare(source, { body: def.body, patch: def.patch });
  if (!model.children.length) throw new Error(`The ${def.label} model has no visible mesh parts.`);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(model);

  const find = (name) => model.getObjectByName(name);
  const arms = [find('arm_L'), find('arm_R')];
  const feet = [find('foot_L'), find('foot_R')];

  return { root, body, arms, feet, label: def.label };
}
