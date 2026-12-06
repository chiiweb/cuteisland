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
      bubble: [260, 680, 0.34], dash: [520, 115, 0.22], splash: [420, 170, 0.28],
    };
    const [from, to, duration] = presets[kind] || presets.tap;
    const osc = sfxContext.createOscillator();
    const gain = sfxContext.createGain();
    osc.type = kind === 'run' || kind === 'dash' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === 'run' ? 0.035 : kind === 'bubble' ? 0.055 : 0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(sfxContext.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {}
}

// ---------- Quality presets ----------
const QUALITY = {
  high: { pixelRatio: 2, shadowSize: 4096, trees: 520, stars: 14, antialias: true },
  medium: { pixelRatio: 1.25, shadowSize: 1024, trees: 200, stars: 12, antialias: true },
  low: { pixelRatio: 1, shadowSize: 512, trees: 110, stars: 10, antialias: false },
};

const DEFAULTS = { quality: 'high', mode: 'explore', character: 'chiikawa' };
const menuEl = document.getElementById('menu');
const hudEl = document.getElementById('hud');
const statusEl = document.getElementById('status');
const app = document.getElementById('app');
const characterPicker = document.getElementById('character-picker');
const modeHelpEl = document.getElementById('mode-help');
const modeOptions = menuEl.querySelectorAll('[data-group="mode"] .opt');
const MODE_HELP = {
  explore: 'explore the islands: wander between all five islands, cross the bridges, climb to the lookout decks, visit the houses and caves, and look for tucked-away scenery. use wasd / arrow keys or the joystick to move, space to jump, shift to run, and drag to look around.',
  stars: 'starfall rescue: find and collect all 14 drifting starlights scattered around the main island. they bob and drift, so look around the paths, gardens and raised areas. move with wasd / arrows or the joystick, jump with space, and hold shift to run.',
  shells: 'shell beachcomber: explore the sandy shoreline and collect all 12 pastel shells. follow the coast and check around the bends rather than staying in one spot. use wasd / arrows or the joystick, space to jump, and shift to run.',
  caves: 'crystal cave quest: start right outside the first cave entrance, then explore the cave entrances on the islands and collect all 12 glowing crystals around them. use wasd / arrows or the joystick, space to jump, and shift to run.',
  swim: "hachiware's deep sea: guide hachiware around the underwater reef, shipwreck, kelp garden and sunken ruins. move with wasd / arrows or the joystick, hold ctrl or tap dive to descend, hold space or tap up to rise, and press shift or dash to burst forward. explore at different depths to see the whole seabed."
};
function syncModeHelp() {
  if (modeHelpEl) modeHelpEl.textContent = MODE_HELP[choose('mode') ?? DEFAULTS.mode];
}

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
modeOptions.forEach((btn) => btn.addEventListener('click', () => { syncCharacterPicker(); syncModeHelp(); }));
// Initialise defaults
for (const [g, v] of Object.entries(DEFAULTS)) {
  menuEl.querySelector(`[data-group="${g}"] [data-value="${v}"]`)?.classList.add('on');
}
syncCharacterPicker();
syncModeHelp();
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
    if (document.pointerLockElement) return;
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
  renderer.physicallyCorrectLights = true;
  renderer.setClearColor(0x9bdcf8, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  app.appendChild(renderer.domElement);

  const SKY = 0x9bdcf8;
  const swimming = mode === 'swim';
  let swimDepth = -6.2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(swimming ? 0x07547c : SKY);
  scene.fog = new THREE.Fog(swimming ? 0x167da0 : SKY, swimming ? 18 : 105, swimming ? 125 : 310);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 700);

  scene.add(new THREE.HemisphereLight(0xeaf7ff, 0x718b57, 1.65));
  const fillLight = new THREE.DirectionalLight(0xc9e8ff, 0.65);
  fillLight.position.set(-35, 22, -30);
  scene.add(fillLight);
  const sun = new THREE.DirectionalLight(0xfff4df, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 190 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  const world = buildWorld(scene, {
    trees: Q.trees,
    starCount: mode === 'stars' ? 14 : 0,
    mode,
  });

  const hero = swimming ? await makeFishCharacter() : await makeCharacter(character);
  // The swim expedition is a separate offshore zone, far beyond every island.
  const swimSpawn = new THREE.Vector3(245, -6.2, 320);
  if (swimming) swimDepth = swimSpawn.y;
  hero.root.position.copy(swimming ? swimSpawn : mode === 'caves' ? world.caveSpawn : world.spawn);
  scene.add(hero.root);
  hero.root.traverse((o) => o.isMesh && (o.castShadow = true));

  // Input
  const keys = new Set();
  const touchMove = { x: 0, y: 0 };
  let jumpQueued = false;
  let dashPressed = false;
  let dashCooldown = 0;
  let dashTime = 0;
  let yaw = 0;
  let pitch = 0.42;
  let dragging = false;
  let lx = 0;
  let ly = 0;
  const onKeyDown = (e) => {
    if (e.code === 'Space' && !keys.has('Space')) jumpQueued = true;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'ControlLeft' || e.code === 'ControlRight') e.preventDefault();
  };
  const onKeyUp = (e) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  const onDown = (e) => {
    if (e.pointerType === 'mouse' && !document.pointerLockElement) {
      renderer.domElement.requestPointerLock?.();
    }
    if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.42) return;
    dragging = true;
    lx = e.clientX;
    ly = e.clientY;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
  };
  const onUp = () => (dragging = false);
  const onMove = (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      yaw -= (e.movementX || 0) * 0.0025;
      pitch = THREE.MathUtils.clamp(pitch + (e.movementY || 0) * 0.002, 0.12, 1.15);
      return;
    }
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.005;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - ly) * 0.004, 0.12, 1.15);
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
    ${swimming ? '<div id="depth-controls"><button id="surface-button" type="button">up</button><button id="dive-button" type="button">dive</button></div>' : '<button id="jump-button" type="button">jump</button>'}
    <button id="dash-button" type="button">dash</button>`;
  app.appendChild(touchControls);
  const movePad = touchControls.querySelector('#move-pad');
  const moveKnob = touchControls.querySelector('#move-knob');
  const jumpButton = touchControls.querySelector('#jump-button');
  const surfaceButton = touchControls.querySelector('#surface-button');
  const diveButton = touchControls.querySelector('#dive-button');
  const dashButton = touchControls.querySelector('#dash-button');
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
  const joystickMoveHandler = (e) => {
    if (e.pointerId === joystickPointer) updateJoystick(e);
  };
  const joystickUpHandler = (e) => {
    if (e.pointerId === joystickPointer) resetJoystick();
  };
  window.addEventListener('pointermove', joystickMoveHandler);
  window.addEventListener('pointerup', joystickUpHandler);
  window.addEventListener('pointercancel', resetJoystick);
  if (jumpButton) jumpButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jumpQueued = true;
    try { jumpButton.setPointerCapture(e.pointerId); } catch {}
  });
  const depthPointers = new Set();
  const bindDepthButton = (button, direction) => {
    if (!button) return;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      depthPointers.add(e.pointerId + ':' + direction);
      try { button.setPointerCapture(e.pointerId); } catch {}
    });
    const release = (e) => depthPointers.delete(e.pointerId + ':' + direction);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  };
  bindDepthButton(surfaceButton, 'up');
  bindDepthButton(diveButton, 'down');
  dashButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dashPressed = true;
    try { dashButton.setPointerCapture(e.pointerId); } catch {}
  });
  const releaseDash = () => { dashPressed = false; };
  dashButton.addEventListener('pointerup', releaseDash);
  dashButton.addEventListener('pointercancel', releaseDash);
  dashButton.addEventListener('lostpointercapture', releaseDash);

  // State
  const GRAVITY = -24;
  const JUMP = 9;
  const SPEED = swimming ? 7.2 : 6;
  let dist = 9;
  const vel = new THREE.Vector3();
  const planarVelocity = new THREE.Vector3();
  const desiredVelocity = new THREE.Vector3();
  let grounded = true;
  let facing = 0;
  let walkT = 0;
  let lastRunSound = 0;
  let lastBubbleSound = 0;
  let lastWaterSound = 0;
  let wasGrounded = true;
  let collected = 0;
  let startedAt = performance.now();
  let finished = false;
  const camTarget = new THREE.Vector3();
  const desired = new THREE.Vector3();
  let lastT = performance.now();
  let elapsed = 0;

  function hud() {
    const lockHint = document.pointerLockElement === renderer.domElement ? ' · mouse locked (Esc to unlock)' : ' · click game to lock mouse';
    if (swimming) {
      const swimX = hero.root.position.x, swimZ = hero.root.position.z;
      const swimZone = Math.hypot(swimX - 320, swimZ - 320) < 25 ? 'shipwreck cove'
        : Math.hypot(swimX - 355, swimZ - 345) < 24 ? 'sunken ruins'
        : Math.hypot(swimX - 385, swimZ - 285) < 28 ? 'coral arch'
        : Math.hypot(swimX - 270, swimZ - 365) < 32 ? 'kelp garden' : 'open reef';
      statusEl.textContent = `hachiware's deep sea · ${swimZone} · depth ${Math.abs(swimDepth).toFixed(1)}m · wasd / arrows to swim · space up · ctrl dive · shift dash`;
    } else if (mode === 'stars' || mode === 'shells' || mode === 'caves') {
      const secs = finished ? finishedAt : (performance.now() - startedAt) / 1000;
      const objectiveName = mode === 'stars' ? 'starlights' : mode === 'shells' ? 'sea shells' : 'cave crystals';
      const total = mode === 'stars' ? world.stars.length : (world.objectives?.length || 0);
      statusEl.textContent = `${objectiveName} ${collected} / ${total}   Time ${secs.toFixed(1)}s`;
    } else {
      statusEl.textContent = `Explore mode · ${CHARACTERS[character].label} · ${quality} quality` + lockHint;
    }
  }
  let finishedAt = 0;

  function update(dt) {
    const t = elapsed;
    if (swimming && t - lastBubbleSound > 2.1 + Math.random() * 1.3) {
      playSfx('bubble');
      lastBubbleSound = t;
    }
    if (!swimming && t - lastWaterSound > 5.5) {
      playSfx('splash');
      lastWaterSound = t;
    }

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
    const moveSpeed = swimming ? SPEED : SPEED * (sprinting ? 1.65 : 1);
    dashCooldown = Math.max(0, dashCooldown - dt);
    dashTime = Math.max(0, dashTime - dt);
    if (swimming && (dashPressed || keys.has('ShiftLeft') || keys.has('ShiftRight')) && dashCooldown <= 0) {
      dashTime = 0.32;
      dashCooldown = 1.05;
      playSfx('dash');
    }

    const burst = swimming && dashTime > 0 ? 2.35 : 1;
    desiredVelocity.set(dir.x * moveSpeed * burst, 0, dir.z * moveSpeed * burst);
    const accelerating = moving ? (swimming ? 15 : 22) : (swimming ? 8 : 16);
    const blend = 1 - Math.exp(-accelerating * dt);
    planarVelocity.lerp(desiredVelocity, blend);
    if (!moving && planarVelocity.lengthSq() < 0.0025) planarVelocity.set(0, 0, 0);

    const nx = p.x + planarVelocity.x * dt;
    const nz = p.z + planarVelocity.z * dt;
    if (swimming) {
      p.x = THREE.MathUtils.clamp(nx, 205, 435);
      p.z = THREE.MathUtils.clamp(nz, 205, 435);
    } else {
      // Resolve each axis independently so the player can slide along shorelines and props.
      if (world.heightAt(nx, p.z) > -0.35) p.x = nx;
      else planarVelocity.x = 0;
      if (world.heightAt(p.x, nz) > -0.35) p.z = nz;
      else planarVelocity.z = 0;
    }

    const actualMoving = planarVelocity.lengthSq() > 0.04;
    if (actualMoving) {
      const targetFacing = Math.atan2(planarVelocity.x, planarVelocity.z);
      let dAng = targetFacing - facing;
      dAng = Math.atan2(Math.sin(dAng), Math.cos(dAng));
      facing += dAng * (1 - Math.exp(-14 * dt));
    }

    if (swimming) {
      const depthInput = (keys.has('ControlLeft') || keys.has('ControlRight') || [...depthPointers].some((v) => v.endsWith(':down')) ? -1 : 0)
        + (keys.has('Space') || [...depthPointers].some((v) => v.endsWith(':up')) ? 1 : 0);
      swimDepth = THREE.MathUtils.clamp(swimDepth + depthInput * 5.2 * dt, -14.8, -4.4);
      p.y = swimDepth + Math.sin(t * 2.4) * 0.09;
      grounded = true;
      hero.root.rotation.x = moving ? Math.sin(t * 5) * 0.08 : 0;
    } else {
      if (jumpQueued && grounded) {
        playSfx('jump');
        vel.y = JUMP;
        grounded = false;
      }
      jumpQueued = false;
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
    const animationMoving = actualMoving && (grounded || swimming);
    if (animationMoving) walkT += dt * (swimming ? 11 : sprinting ? 15 : 9);
    const stride = animationMoving ? Math.sin(walkT) : 0;
    if (hero.mixer) {
      hero.mixer.update(dt);
      const desiredAction = swimming ? (hero.actions.swim || hero.actions.idle) : sprinting && animationMoving ? (hero.actions.run || hero.actions.walk || hero.actions.idle) : animationMoving ? (hero.actions.walk || hero.actions.idle) : hero.actions.idle;
      if (desiredAction && desiredAction !== hero.activeAction) {
        desiredAction.reset().fadeIn(0.18).play();
        hero.activeAction?.fadeOut(0.18);
        hero.activeAction = desiredAction;
      }
    }
    if (sprinting && animationMoving && grounded && elapsed - lastRunSound > 0.34) {
      playSfx('run');
      lastRunSound = elapsed;
    }
    const stepBounce = animationMoving ? Math.abs(Math.sin(walkT * 2)) * (sprinting ? 0.13 : 0.095) : 0;
    hero.body.position.y = swimming ? 0 : stepBounce;
    if (!hero.mixer) {
      const idleBreath = Math.sin(t * 2.1) * 0.018;
      hero.body.scale.set(1 + idleBreath * 0.35, 1 + idleBreath, 1 + idleBreath * 0.35);
      hero.body.rotation.z = animationMoving ? Math.sin(walkT) * (sprinting ? 0.075 : 0.045) : Math.sin(t * 1.35) * 0.012;
      hero.body.rotation.x = sprinting && animationMoving ? -0.045 : 0;
    }
    if (hero.arms[0]) hero.arms[0].rotation.x = stride * 0.6;
    if (hero.arms[1]) hero.arms[1].rotation.x = -stride * 0.6;
    if (!hero.mixer && hero.armBones?.length) hero.armBones.forEach((bone, i) => {
      bone.rotation.x = (hero.armRest?.get(bone) ?? 0) + Math.sin(walkT + (i % 2) * Math.PI) * (moving ? (swimming ? 0.5 : sprinting ? 0.55 : 0.34) : 0.025);
    });
    if (!hero.mixer && hero.legBones?.length) hero.legBones.forEach((bone, i) => {
      bone.rotation.x = (hero.legRest?.get(bone) ?? 0) + Math.sin(walkT + (i % 2) * Math.PI) * (moving ? (swimming ? 0.3 : sprinting ? 0.58 : 0.38) : 0.02);
    });
    if (hero.feet[0]) hero.feet[0].position.z = 0.05 + stride * 0.08;
    if (hero.feet[1]) hero.feet[1].position.z = 0.05 - stride * 0.08;

    // Give jumps a readable pose instead of only translating the whole character.
    const airborne = !grounded && !swimming;
    if (airborne) {
      const rising = vel.y > 0;
      const airAmount = THREE.MathUtils.clamp(Math.abs(vel.y) / JUMP, 0, 1);
      hero.body.scale.set(0.97, 1.055 + airAmount * 0.035, 0.97);
      hero.body.rotation.z = rising ? -0.085 : 0.075;
      hero.body.rotation.x = rising ? -0.055 : 0.045;
      if (hero.armBones?.length) hero.armBones.forEach((bone) => {
        bone.rotation.x = (hero.armRest?.get(bone) ?? 0) - 0.72;
      });
      if (hero.legBones?.length) hero.legBones.forEach((bone) => {
        bone.rotation.x = (hero.legRest?.get(bone) ?? 0) + 0.42;
      });
    } else if (hero.mixer) {
      // Reset the temporary jump pose after landing, including on animated GLB models.
      hero.body.scale.set(1, 1, 1);
      hero.body.rotation.set(0, 0, 0);
    } else {
      hero.body.rotation.x = 0;
    }

    // Each island minigame has its own collectible type and objective layout.
    if (!swimming && ['stars', 'shells', 'caves'].includes(mode) && !finished) {
      const targets = mode === 'stars' ? world.stars : (world.objectives || []);
      for (const target of targets) {
        if (target.taken) continue;
        if (target.mesh.position.distanceTo(p.clone().add(new THREE.Vector3(0, 0.8, 0))) < 1.65) {
          target.taken = true;
          target.mesh.visible = false;
          collected++;
          playSfx('collect');
        }
      }
      if (targets.length > 0 && collected === targets.length) {
        finished = true;
        finishedAt = (performance.now() - startedAt) / 1000;
        playSfx('start');
      }
    }

    // Camera
    camTarget.set(p.x, p.y + (swimming ? 0.15 : 1.2), p.z);
    const cosP = Math.cos(pitch);
    desired.set(Math.sin(yaw) * cosP, Math.sin(pitch), Math.cos(yaw) * cosP).multiplyScalar(dist);
    desired.add(camTarget);
    if (!swimming) desired.y = Math.max(desired.y, 1.5);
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
    sun.position.set(camTarget.x + 30, 55, camTarget.z + 20);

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

  camera.position.copy(hero.root.position).add(new THREE.Vector3(0, swimming ? 1.2 : 4, dist));
  if (swimming) {
    yaw = Math.PI;
    pitch = 0.28;
    dist = 10;
  }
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
      window.removeEventListener('pointermove', joystickMoveHandler);
      window.removeEventListener('pointerup', joystickUpHandler);
      window.removeEventListener('pointercancel', resetJoystick);
      document.exitPointerLock?.();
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
