import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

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
    cache.set(file, loader.loadAsync(file));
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

function wrapCharacter(model, label, animations = []) {
  fitModel(model);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(model);
  const armBones = [];
  const legBones = [];
  const armRest = new Map();
  const legRest = new Map();
  model.traverse((node) => {
    if ((node.isBone || node.isMesh) && /(arm|shoulder|hand)/i.test(node.name)) {
      armBones.push(node);
      armRest.set(node, node.rotation.x);
    }
    if ((node.isBone || node.isMesh) && /(leg|thigh|foot)/i.test(node.name)) {
      legBones.push(node);
      legRest.set(node, node.rotation.x);
    }
  });
  const mixer = animations.length ? new THREE.AnimationMixer(model) : null;
  const actions = {};
  if (mixer) {
    for (const clip of animations) {
      const name = clip.name.toLowerCase();
      const key = /swim|float/.test(name) ? 'swim' : /run|sprint/.test(name) ? 'run' : /walk|move/.test(name) ? 'walk' : /idle|stand|breath/.test(name) ? 'idle' : null;
      if (key && !actions[key]) actions[key] = mixer.clipAction(clip);
    }
    (actions.idle || Object.values(actions)[0])?.play();
  }
  const usableMixer = Object.keys(actions).length ? mixer : null;
  return { root, body, arms: [], feet: [], armBones, armRest, legBones, legRest, label, mixer: usableMixer, actions, activeAction: actions.idle || Object.values(actions)[0] || null };
}

export async function makeCharacter(key = 'chiikawa') {
  const def = CHARACTERS[key] ?? CHARACTERS.chiikawa;
  const gltf = await loadScene(modelUrls.friends);
  const source = gltf.scene;
  source.updateMatrixWorld(true);
  const sourceGroup = source.getObjectByName(def.group);
  if (!sourceGroup) throw new Error(`Could not find the ${def.label} group in chiikawa_and_friends.glb.`);
  const model = cloneSkinned(sourceGroup);
  sourceGroup.matrixWorld.decompose(model.position, model.quaternion, model.scale);
  return wrapCharacter(model, def.label, gltf.animations || []);
}

export async function makeFishCharacter() {
  const gltf = await loadScene(modelUrls.fish);
  const model = cloneSkinned(gltf.scene);
  if (!model.children.length) throw new Error('The fish Hachiware model is empty.');
  return wrapCharacter(model, 'Fish Hachiware', gltf.animations || []);
}
