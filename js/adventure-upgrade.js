import * as THREE from 'three';

export function installAdventureUpgrade(game) {
  const player = game.player;
  const camera = game.camera;
  const canvas = game.renderer.domElement;
  const touch = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const state = {
    yaw: player.camYaw ?? Math.PI, pitch: player.camPitch ?? 0.32,
    distance: touch ? 9.0 : 8.8, firstPerson: false,
    dragging: false, pointerId: null, lastX: 0, lastY: 0,
    lastPlayerYaw: player.mesh.rotation.y, audio: null, muted: false,
    footstepTimer: 0,
    followTarget: new THREE.Vector3(), followReady: false,
    stick: { active: false, pointerId: null, centerX: 0, centerY: 0, x: 0, y: 0 }
  };

  const joystick = document.createElement('div');
  joystick.id = 'mobile-joystick';
  joystick.innerHTML = '<div class="stick-knob"></div>';
  document.body.appendChild(joystick);
  const knob = joystick.querySelector('.stick-knob');

  const cameraZone = document.createElement('div');
  cameraZone.id = 'mobile-camera-zone';
  document.body.appendChild(cameraZone);

  const actions = document.createElement('div');
  actions.id = 'mobile-action-controls';
  actions.innerHTML = [
    '<button type="button" class="mobile-action" data-action="jump">JUMP</button>',
    '<button type="button" class="mobile-action" data-action="attack">ATTACK</button>',
    '<button type="button" class="mobile-action" data-action="dash">DASH</button>',
    '<button type="button" class="mobile-action" data-action="skill">SKILL</button>',
    '<button type="button" class="mobile-action" data-action="interact">INTERACT</button>',
    '<button type="button" class="mobile-action camera-action" data-action="camera">1P / 3P</button>',
    '<button type="button" class="mobile-action audio-action" data-action="audio">SOUND ON</button>'
  ].join('');
  document.body.appendChild(actions);
  const compactStats = document.createElement('div');
  compactStats.id = 'mobile-compact-stats';
  compactStats.innerHTML = '<span id="mobile-hp">HP 100</span><span id="mobile-stamina">STA 100</span><span id="mobile-berries">B 500 · LV 1</span>';
  document.body.appendChild(compactStats);
  const hudToggle = document.createElement('button');
  hudToggle.id = 'mobile-hud-toggle';
  hudToggle.type = 'button';
  hudToggle.textContent = 'HUD';
  hudToggle.setAttribute('aria-expanded', 'false');
  hudToggle.setAttribute('aria-label', 'Toggle full stats and quest panel');
  hudToggle.addEventListener('click', () => {
    const expanded = document.body.classList.toggle('mobile-hud-expanded');
    hudToggle.setAttribute('aria-expanded', String(expanded));
    hudToggle.textContent = expanded ? 'CLOSE' : 'HUD';
  });
  document.body.appendChild(hudToggle);

  function unlockAudio() {
    if (state.audio) {
      if (state.audio.context.state === 'suspended') state.audio.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = state.muted ? 0 : 0.2;
    master.connect(context.destination);
    const ambientGain = context.createGain();
    ambientGain.gain.value = 0.012;
    ambientGain.connect(master);
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * 0.2;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 360;
    source.connect(filter);
    filter.connect(ambientGain);
    source.start();
    state.audio = { context, master };
  }

  function tone(frequency, duration, type = 'sine', volume = 0.12, change = 0) {
    unlockAudio();
    if (!state.audio || state.muted) return;
    const context = state.audio.context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(35, frequency), context.currentTime);
    if (change) oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, frequency + change), context.currentTime + duration);
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(state.audio.master);
    oscillator.start();
    oscillator.stop(context.currentTime + duration);
  }

  function playAction(name) {
    if (name === 'jump') tone(185, 0.16, 'triangle', 0.1, 140);
    if (name === 'attack') { tone(130, 0.1, 'sawtooth', 0.1, -65); tone(470, 0.08, 'triangle', 0.055, -180); }
    if (name === 'dash') tone(275, 0.2, 'sawtooth', 0.09, -190);
    if (name === 'skill') { tone(120, 0.23, 'triangle', 0.13, 390); tone(680, 0.16, 'sine', 0.07, -360); }
    if (name === 'interact') tone(590, 0.12, 'sine', 0.09, 180);
  }

  function toggleCamera() {
    state.firstPerson = !state.firstPerson;
    player.mesh.visible = !state.firstPerson;
    game.showBanner?.(state.firstPerson ? 'First-person camera' : 'Third-person camera');
  }

  function performAction(name) {
    unlockAudio();
    if (name === 'jump') {
      game.keys.Space = true;
      window.setTimeout(() => { game.keys.Space = false; }, 140);
      playAction('jump');
    } else if (name === 'attack') {
      if (!game.dlg && !game.isSailing) player.performMeleeCombo(game.enemies);
      playAction('attack');
    } else if (name === 'dash') {
      if (!game.isSailing) player.dodge(game.keys);
      playAction('dash');
    } else if (name === 'skill') {
      if (!game.isSailing) player.useGomuPistol(game.enemies, game.world);
      playAction('skill');
    } else if (name === 'interact') {
      game.interact();
      playAction('interact');
    } else if (name === 'camera') {
      toggleCamera();
    } else if (name === 'audio') {
      state.muted = !state.muted;
      if (state.audio) state.audio.master.gain.setTargetAtTime(state.muted ? 0 : 0.2, state.audio.context.currentTime, 0.08);
      const button = actions.querySelector('[data-action="audio"]');
      if (button) button.textContent = state.muted ? 'SOUND OFF' : 'SOUND ON';
    }
  }

  actions.querySelectorAll('button').forEach(button => {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      event.stopPropagation();
      performAction(button.dataset.action);
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
  });

  function updateStick(event) {
    const dx = event.clientX - state.stick.centerX;
    const dy = event.clientY - state.stick.centerY;
    const radius = joystick.clientWidth * 0.34;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    const x = dx * scale;
    const y = dy * scale;
    state.stick.x = x / radius;
    state.stick.y = y / radius;
    knob.style.transform = 'translate(calc(-50% + ' + x + 'px),calc(-50% + ' + y + 'px))';
  }

  joystick.addEventListener('pointerdown', event => {
    event.preventDefault();
    joystick.setPointerCapture(event.pointerId);
    state.stick.active = true;
    state.stick.pointerId = event.pointerId;
    const rect = joystick.getBoundingClientRect();
    state.stick.centerX = rect.left + rect.width / 2;
    state.stick.centerY = rect.top + rect.height / 2;
    updateStick(event);
    unlockAudio();
  });
  joystick.addEventListener('pointermove', event => {
    if (state.stick.active && event.pointerId === state.stick.pointerId) updateStick(event);
  });
  function releaseStick(event) {
    if (event.pointerId !== state.stick.pointerId) return;
    state.stick.active = false;
    state.stick.pointerId = null;
    state.stick.x = 0;
    state.stick.y = 0;
    knob.style.transform = 'translate(-50%,-50%)';
  }
  joystick.addEventListener('pointerup', releaseStick);
  joystick.addEventListener('pointercancel', releaseStick);

  function startOrbit(event) {
    if (event.pointerType === 'mouse' && event.button !== 2) return;
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    if (event.currentTarget?.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId);
    unlockAudio();
  }
  function orbit(event) {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.yaw -= dx * 0.006;
    state.pitch = THREE.MathUtils.clamp(state.pitch + dy * 0.004, -0.12, 0.82);
  }
  function stopOrbit(event) {
    if (event.pointerId !== state.pointerId) return;
    state.dragging = false;
    state.pointerId = null;
  }

  cameraZone.addEventListener('pointerdown', startOrbit);
  cameraZone.addEventListener('pointermove', orbit);
  cameraZone.addEventListener('pointerup', stopOrbit);
  cameraZone.addEventListener('pointercancel', stopOrbit);
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 2) startOrbit(event);
    else if (event.pointerType !== 'mouse') unlockAudio();
  });
  canvas.addEventListener('pointermove', orbit);
  canvas.addEventListener('pointerup', stopOrbit);

  window.addEventListener('keydown', event => {
    if (event.code === 'Tab' && !event.repeat) { event.preventDefault(); toggleCamera(); }
    if (event.code === 'KeyM' && !event.repeat) performAction('audio');
    if (event.code === 'Space' && !event.repeat) playAction('jump');
    if (event.code === 'KeyC' && !event.repeat) playAction('dash');
    if (event.code === 'KeyQ' && !event.repeat) playAction('skill');
    if (event.code === 'KeyF' && !event.repeat) playAction('interact');
    if (event.code.startsWith('Key') || event.code === 'Space') unlockAudio();
  });
  window.addEventListener('mousedown', event => {
    if (event.button === 0 && event.target === canvas) { unlockAudio(); playAction('attack'); }
  });
  window.addEventListener('blur', () => {
    state.stick.active = false;
    state.stick.x = 0;
    state.stick.y = 0;
  });

  const raycaster = new THREE.Raycaster();
  const target = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const collisionMeshes = [];
  game.scene.traverse(object => {
    if (!object.isMesh || !object.visible || object.userData.noCameraCollision) return;
    if (object === game.world.oceanMesh || object.material?.transparent) return;
    let parent = object;
    while (parent) { if (parent === player.mesh) return; parent = parent.parent; }
    collisionMeshes.push(object);
  });

  function getInput(physicalKeys = {}) {
    const merged = { ...physicalKeys };
    for (const key of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
      const touchKey = state.stick.active && (key === 'KeyW' ? state.stick.y < -0.18 : key === 'KeyS' ? state.stick.y > 0.28 : key === 'KeyA' ? state.stick.x < -0.2 : state.stick.x > 0.2);
      merged[key] = !!(physicalKeys[key] || touchKey);
    }
    return merged;
  }

  function updateCamera(dt) {
    const yawChange = Math.atan2(Math.sin(player.mesh.rotation.y - state.lastPlayerYaw), Math.cos(player.mesh.rotation.y - state.lastPlayerYaw));
    if (!state.dragging) state.yaw += yawChange;
    state.lastPlayerYaw = player.mesh.rotation.y;
    const distance = state.firstPerson ? 0.18 : state.distance;
    const height = state.firstPerson ? 2.75 : (touch ? 2.65 : 2.35);
    const anchorY = game.isSailing && game.ship?.mesh
      ? game.ship.mesh.position.y + 2.65
      : player.mesh.position.y + height;
    target.set(player.mesh.position.x, anchorY, player.mesh.position.z);
    const followAlpha = 1 - Math.exp(-8.5 * Math.max(0.001, dt));
    if (!state.followReady) { state.followTarget.copy(target); state.followReady = true; }
    else state.followTarget.lerp(target, followAlpha);
    const follow = state.followTarget;
    const horizontal = Math.cos(state.pitch) * distance;
    desired.set(
      follow.x - Math.sin(state.yaw) * horizontal + (state.firstPerson ? 0 : 0.62),
      follow.y + Math.sin(state.pitch) * distance + (state.firstPerson ? 0 : (touch ? 0.62 : 0.5)),
      follow.z - Math.cos(state.yaw) * horizontal
    );
    if (!state.firstPerson && collisionMeshes.length) {
      direction.subVectors(desired, follow).normalize();
      raycaster.set(follow, direction);
      raycaster.far = distance + 0.2;
      const hits = raycaster.intersectObjects(collisionMeshes, false);
      if (hits.length) desired.copy(follow).addScaledVector(direction, Math.max(1.15, hits[0].distance - 0.35));
    }
    const smoothing = 1 - Math.exp(-8.5 * Math.max(0.001, dt));
    camera.position.lerp(desired, smoothing);
    camera.lookAt(follow);
    player.camYaw = state.yaw;
    player.camPitch = state.pitch;
  }

  function postUpdate(dt) {
    const hp = document.getElementById('mobile-hp');
    const stamina = document.getElementById('mobile-stamina');
    const berries = document.getElementById('mobile-berries');
    if (hp) hp.textContent = 'HP ' + Math.round(player.hp ?? 100);
    if (stamina) stamina.textContent = 'STA ' + Math.round(player.stamina ?? 100);
    if (berries) berries.textContent = 'B ' + Math.round(player.berries ?? 0) + ' · LV ' + (player.level ?? 1);
    if (!state.audio || state.muted) return;
    const moving = player.animationState === 'walk' || player.animationState === 'run';
    if (moving) {
      state.footstepTimer += dt;
      if (state.footstepTimer >= (player.animationState === 'run' ? 0.34 : 0.52)) {
        state.footstepTimer = 0;
        tone(76, 0.045, 'triangle', 0.025, -16);
      }
    } else state.footstepTimer = 0;
  }

  return { getInput, updateCamera, postUpdate, toggleCamera, playAction };
}
