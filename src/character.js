import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const CHARACTERS = {
  chiikawa: { label: 'Chiikawa', group: 'Chiikawa' },
  hachiware: { label: 'Hachiware', group: 'Hachiware' },
  usagi: { label: 'Usagi', group: 'Usagi' },
};

const loader = new GLTFLoader();
const cache = new Map();
const modelUrls = {
  friends: new URL('/chiikawa_and_friends.glb', window.location.origin).href,
  fish: new URL('/fih_hachiware.glb', window.location.origin).href,
};

function loadScene(file) {
  if (!cache.has(file)) {
    cache.set(file, loader.loadAsync(file).then((gltf) => gltf.scene));
  }
  return cache.get(file);
}

function fitModel(model, targetHeight = 1.8) {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const height = Math.max(size.y, 0.001);
  model.scale.multiplyScalar(targetHeight / height);
  model.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(model);
  model.position.y -= fitted.min.y;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
  });
}

function wrapCharacter(model, label) {
  fitModel(model);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(model);
  return { root, body, arms: [], feet: [], label };
}

export async function makeCharacter(key = 'chiikawa') {
  const def = CHARACTERS[key] ?? CHARACTERS.chiikawa;
  const source = await loadScene(modelUrls.friends);
  const model = source.clone(true);
  const sourceGroup = model.getObjectByName(def.group);
  if (!sourceGroup) throw new Error(`Could not find the ${def.label} group in chiikawa_and_friends.glb.`);
  const rootNode = model.getObjectByName('RootNode');
  if (rootNode) for (const child of [...rootNode.children]) if (child !== sourceGroup) rootNode.remove(child);
  if (!model.children.length) throw new Error(`The ${def.label} model is empty.`);
  return wrapCharacter(model, def.label);
}

export async function makeFishCharacter() {
  const source = await loadScene(modelUrls.fish);
  const model = source.clone(true);
  if (!model.children.length) throw new Error('The fish Hachiware model is empty.');
  return wrapCharacter(model, 'Fish Hachiware');
}
