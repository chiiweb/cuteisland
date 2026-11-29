import * as THREE from 'three';
import { makeCharacter, makeFishCharacter, CHARACTERS } from './character.js';
import { buildWorld } from './world.js';
import './style.css';
import menuMusicUrl from '../menu.mp3?url';
import gameMusicUrl from '../game.mp3?url';
import swimMusicUrl from '../hachiwareswimaudio.mp3?url';

const menuMusic = new Audio(menuMusicUrl);
const gameMusic = new Audio(gameMusicUrl);
const swimMusic = new Audio(swimMusicUrl);
menuMusic.loop = gameMusic.loop = swimMusic.loop = true;
menuMusic.volume = 0.32;
gameMusic.volume = 0.28;
swimMusic.volume = 0.3;
function stopMusic() { for (const track of [menuMusic, gameMusic, swimMusic]) { track.pause(); track.currentTime = 0; } }
function playMenuMusic() { stopMusic(); menuMusic.play().catch(() => {}); }

let sfxContext;
function playSfx(kind = 'tap') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    sfxContext ??= new AudioCtx();
    if (sfxContext.state === 'suspended') sfxContext.resume();
    const now = sfxContext.currentTime;
    const presets = {
      tap: [520, 760, 0.075], start: [420, 880, 0.16],
      jump: [300, 620, 0.13], land: [180, 120, 0.09],
      collect: [760, 1180, 0.18], run: [130, 95, 0.045],
    };
    const [from, to, duration] = presets[kind] || presets.tap;
    const osc = sfxContext.createOscillator();
    const gain = sfxContext.createGain();
    osc.type = kind === 'run' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === 'run' ? 0.035 : 0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(sfxContext.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {}
}

// ---------- Quality presets ----------
const QUALITY = {
  high: { pixelRatio: 2, shadowSize: 2048, trees: 320, stars: 14, antialias: true },
  medium: { pixelRatio: 1.25, shadowSize: 1024, trees: 200, stars: 12, antialias: true },
  low: { pixelRatio: 1, shadowSize: 512, trees: 110, stars: 10, antialias: false },
};

const DEFAULTS = { quality: 'high', mode: 'explore', character: 'chiikawa' };
const menuEl = document.getElementById('menu');
const hudEl = document.getElementById('hud');
const statusEl = document.getElementById('status');
const app = document.getElementById('app');
const characterPicker = document.getElementById('character-picker');
const modeOptions = menuEl.querySelectorAll('[data-group="mode"] .opt');

function syncCharacterPicker() {
  const swimming = choose('mode') === 'swim';
  characterPicker.hidden = swimming;
  characterPicker.setAttribute('aria-hidden', String(swimming));
}

let running = false;
let game = null;

function choose(group) {
  return menuEl.querySelector(`[data-group="${group}"] .on`)?.dataset.value;
}

// Menu buttons: one selected per group
menuEl.addEventListener('pointerdown', () => {
  if (menuMusic.paused && gameMusic.paused && swimMusic.paused) menuMusic.play().catch(() => {});
}, { once: true });

menuEl.querySelectorAll('.opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    const group = btn.closest('[data-group]');
    group.querySelectorAll('.opt').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
  });
});
modeOptions.forEach((btn) => btn.addEventListener('click', syncCharacterPicker));
// Initialise defaults
for (const [g, v] of Object.entries(DEFAULTS)) {
  menuEl.querySelector(`[data-group="${g}"] [data-value="${v}"]`)?.classList.add('on');
}
syncCharacterPicker();
// Character preview labels
menuEl.querySelectorAll('[data-group="character"] .opt').forEach((b) => {
  b.textContent = CHARACTERS[b.dataset.value].label;
});

menuEl.querySelector('#start').addEventListener('click', () => {
  playSfx('start');
  const q = choose('quality') ?? DEFAULTS.quality;
  const mode = choose('mode') ?? DEFAULTS.mode;
  const character = choose('character') ?? DEFAULTS.character;
  stopMusic();
  (mode === 'swim' ? swimMusic : gameMusic).play().catch(() => {});
  menuEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  startGame({ quality: q, mode, character }).catch((err) => {
    console.error('Cuteisland failed to start:', err);
    statusEl.textContent = `could not start: ${err?.message ?? 'unknown error'}`;
    hudEl.classList.add('hidden');
    menuEl.classList.remove('hidden');
  });
});

// Pressing Esc returns to the menu
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && running) {
    stopGame();
    menuEl.classList.remove('hidden');
    hudEl.classList.add('hidden');
    playMenuMusic();
  }
});

// ---------- Game ----------
async function startGame({ quality, mode, character }) {
  stopGame();
  const Q = QUALITY[quality];

  const renderer = new THREE.WebGLRenderer({ antialias: Q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  app.appendChild(renderer.domElement);

  const SKY = 0x9bdcf8;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 95, 220);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 700);

  scene.add(new THREE.HemisphereLight(0xeaf7ff, 0x8cae72, 2.0));
  const sun = new THREE.DirectionalLight(0xfff4df, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  const world = buildWorld(scene, {
    trees: Q.trees,
    starCount: 0,
  });

  const swimming = mode === 'swim';
  const hero = swimming ? await makeFishCharacter() : await makeCharacter(character);
  hero.root.position.copy(swimming ? new THREE.Vector3(48, 0.35, 0) : world.spawn);
  scene.add(hero.root);
  hero.root.traverse((o) => o.isMesh && (o.castShadow = true));

  // Input
  const keys = new Set();
  const touchMove = { x: 0, y: 0 };
  let jumpPressed = false;
  let yaw = 0;
  let pitch = 0.42;
  let dragging = false;
  let lx = 0;
  let ly = 0;
  const onKeyDown = (e) => {
    keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  };
  const onKeyUp = (e) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  const onDown = (e) => {
    // Mouse drag or a right-side touch drag rotates the camera. The left side is reserved for the joystick.
    if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.42) return;
    dragging = true;
    lx = e.clientX;
    ly = e.clientY;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
  };
  const onUp = () => (dragging = false);
  const onMove = (e) => {
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.005;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - ly) * 0.004, 0.15, 1.2);
    lx = e.clientX;
    ly = e.clientY;
  };
  const onWheel = (e) => {
    dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.01, 5, 16);
  };
  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

  // Touch controls are created for phones and tablets; keyboard controls remain available.
  const touchControls = document.createElement('div');
  touchControls.id = 'touch-controls';
  if (swimming) touchControls.classList.add('swimming-controls');
  touchControls.innerHTML = `
    <div id="move-pad" aria-label="movement joystick"><div id="move-knob"></div></div>
    <button id="jump-button" type="button">jump</button>`;
  app.appendChild(touchControls);
  const movePad = touchControls.querySelector('#move-pad');
  const moveKnob = touchControls.querySelector('#move-knob');
  const jumpButton = touchControls.querySelector('#jump-button');
  let joystickPointer = null;
  const updateJoystick = (e) => {
    const rect = movePad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.32;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const length = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, max / length);
    const px = dx * scale;
    const py = dy * scale;
    moveKnob.style.transform = `translate(${px}px, ${py}px)`;
    touchMove.x = px / max;
    touchMove.y = py / max;
  };
  const resetJoystick = () => {
    joystickPointer = null;
    touchMove.x = 0;
    touchMove.y = 0;
    moveKnob.style.transform = 'translate(0px, 0px)';
  };
  movePad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joystickPointer = e.pointerId;
    try { movePad.setPointerCapture(e.pointerId); } catch {}
    updateJoystick(e);
  });
  movePad.addEventListener('pointermove', (e) => {
    if (e.pointerId === joystickPointer) updateJoystick(e);
  });
  movePad.addEventListener('pointerup', (e) => {
    if (e.pointerId === joystickPointer) resetJoystick();
  });
  movePad.addEventListener('pointercancel', resetJoystick);
  jumpButton.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpPressed = true; });
  jumpButton.addEventListener('pointerup', () => { jumpPressed = false; });
  jumpButton.addEventListener('pointercancel', () => { jumpPressed = false; });

  // State
  const GRAVITY = -24;
  const JUMP = 9;
  const SPEED = swimming ? 5.2 : 6;
  let dist = 9;
  const vel = new THREE.Vector3();
  let grounded = true;
  let facing = 0;
  let walkT = 0;
  let lastRunSound = 0;
  let wasGrounded = true;
  let collected = 0;
  let startedAt = performance.now();
  let finished = false;
  const camTarget = new THREE.Vector3();
  const desired = new THREE.Vector3();
  let lastT = performance.now();
  let elapsed = 0;

  function hud() {
    if (swimming) {
      statusEl.textContent = 'Swimming · Fish Hachiware';
    } else if (mode === 'stars') {
      const secs = finished ? finishedAt : (performance.now() - startedAt) / 1000;
      statusEl.textContent = `Stars ${collected} / ${world.stars.length}   Time ${secs.toFixed(1)}s`;
    } else {
      statusEl.textContent = `Explore mode · ${CHARACTERS[character].label} · ${quality} quality`;
    }
  }
  let finishedAt = 0;

  function update(dt) {
    const t = elapsed;

    if (keys.has('KeyQ')) yaw += dt * 1.8;
    if (keys.has('KeyE')) yaw -= dt * 1.8;

    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const inF = Math.max(-1, Math.min(1,
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - touchMove.y));
    const inR = Math.max(-1, Math.min(1,
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + touchMove.x));
    const dir = forward.multiplyScalar(inF).add(right.multiplyScalar(inR));
    const moving = dir.lengthSq() > 0;
    if (moving) dir.normalize();

    const p = hero.root.position;
    const sprinting = !swimming && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    const moveSpeed = swimming ? SPEED : SPEED * (sprinting ? 1.75 : 1);
    if (moving) {
      const nx = p.x + dir.x * moveSpeed * dt;
      const nz = p.z + dir.z * moveSpeed * dt;
      if (swimming) {
        p.x = THREE.MathUtils.clamp(nx, -220, 220);
        p.z = THREE.MathUtils.clamp(nz, -220, 220);
      } else {
        if (world.heightAt(nx, p.z) > 0.2) p.x = nx;
        if (world.heightAt(p.x, nz) > 0.2) p.z = nz;
      }
      let dAng = Math.atan2(dir.x, dir.z) - facing;
      dAng = Math.atan2(Math.sin(dAng), Math.cos(dAng));
      facing += dAng * Math.min(1, dt * 12);
    }

    if (swimming) {
      p.y = 0.35 + Math.sin(t * 2.4) * 0.12;
      grounded = false;
      hero.root.rotation.x = moving ? Math.sin(t * 5) * 0.08 : 0;
    } else {
      if ((keys.has('Space') || jumpPressed) && grounded) {
        playSfx('jump');
        vel.y = JUMP;
        grounded = false;
      }
      vel.y += GRAVITY * dt;
      p.y += vel.y * dt;
      const ground = Math.max(world.heightAt(p.x, p.z), 0);
      if (p.y <= ground) {
        p.y = ground;
        vel.y = 0;
        grounded = true;
        if (!wasGrounded) playSfx('land');
      }
      wasGrounded = grounded;
    }

    // Character animation
    hero.root.rotation.y = facing;
    if (swimming) hero.root.rotation.z = moving ? Math.sin(t * 7) * 0.06 : Math.sin(t * 2) * 0.025;
    if (moving && grounded) walkT += dt * (sprinting ? 17 : 10);
    const stride = moving && grounded ? Math.sin(walkT) : 0;
    if (sprinting && moving && grounded && elapsed - lastRunSound > 0.34) {
      playSfx('run');
      lastRunSound = elapsed;
    }
    hero.body.position.y = swimming ? 0 : (grounded && moving ? Math.abs(Math.sin(walkT)) * 0.07 : 0);
    hero.body.scale.set(1, 1 + Math.sin(t * 2) * 0.02, 1);
    if (hero.arms[0]) hero.arms[0].rotation.x = stride * 0.6;
    if (hero.arms[1]) hero.arms[1].rotation.x = -stride * 0.6;
    if (hero.armBones?.length) hero.armBones.forEach((bone, i) => {
      const side = /left|l_/i.test(bone.name) ? -1 : 1;
      bone.rotation.x = (hero.armRest?.get(bone) ?? 0) + Math.sin(walkT + (i % 2) * Math.PI) * (moving ? (sprinting ? 0.42 : 0.25) : 0.035) * side;
    });
    if (hero.feet[0]) hero.feet[0].position.z = 0.05 + stride * 0.08;
    if (hero.feet[1]) hero.feet[1].position.z = 0.05 - stride * 0.08;

    // Star hunt
    if (!swimming && mode === 'stars' && !finished) {
      for (const s of world.stars) {
        if (s.taken) continue;
        if (s.mesh.position.distanceTo(p.clone().add(new THREE.Vector3(0, 0.8, 0))) < 1.2) {
          s.taken = true;
          s.mesh.visible = false;
          collected++;
          playSfx('collect');
        }
      }
      if (collected === world.stars.length) {
        finished = true;
        finishedAt = (performance.now() - startedAt) / 1000;
      }
    }

    // Camera
    camTarget.set(p.x, p.y + (swimming ? 0.65 : 1.2), p.z);
    const cosP = Math.cos(pitch);
    desired.set(Math.sin(yaw) * cosP, Math.sin(pitch), Math.cos(yaw) * cosP).multiplyScalar(dist);
    desired.add(camTarget);
    desired.y = Math.max(desired.y, 1.5);
    // Pull the camera in toward the target if terrain is in the way.
    for (let k = 1; k <= 12; k++) {
      const f = k / 12;
      const sx = camTarget.x + (desired.x - camTarget.x) * f;
      const sy = camTarget.y + (desired.y - camTarget.y) * f;
      const sz = camTarget.z + (desired.z - camTarget.z) * f;
      if (!swimming && sy < world.heightAt(sx, sz) + 0.6) {
        desired.set(camTarget.x + (desired.x - camTarget.x) * Math.max(0.15, f - 0.08),
                    camTarget.y + (desired.y - camTarget.y) * Math.max(0.15, f - 0.08),
                    camTarget.z + (desired.z - camTarget.z) * Math.max(0.15, f - 0.08));
        break;
      }
    }
    camera.position.lerp(desired, 1 - Math.exp(-dt * 8));
    camera.lookAt(camTarget);

    sun.target.position.copy(camTarget);
    sun.position.set(camTarget.x + 30, 50, camTarget.z + 20);

    world.update(t, dt);
    hud();
  }

  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    elapsed += dt;
    update(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };

  camera.position.copy(world.spawn).add(new THREE.Vector3(0, 4, dist));
  if (import.meta.env.DEV) window.__debug = { world, hero, setDist(v) { dist = v; }, get collected() { return collected; } };
  running = true;
  frame();

  game = {
    stop() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      touchControls.remove();
      renderer.domElement.remove();
      world.dispose();
      renderer.dispose();
      stopMusic();
    },
  };
}

function stopGame() {
  if (game) game.stop();
  game = null;
  running = false;
}
