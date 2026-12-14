import * as THREE from 'three';

export function installAdventureUpgrade(game) {
  const player = game.player;
  const camera = game.camera;
  const canvas = game.renderer.domElement;
  const state = {
    yaw: player.camYaw ?? Math.PI,
    pitch: 0.27,
    distance: 8.6,
    firstPerson: false,
    dragging: false,
    dragPointer: null,
    lastX: 0,
    lastY: 0,
    lastPlayerYaw: player.mesh.rotation.y,
    raycastFrame: 0,
    audio: null,
    muted: false,
    walkSoundTimer: 0,
    stick: { active: false, pointer: null, x: 0, y: 0, centerX: 0, centerY: 0 },
    keys: game.keys
  };

  const navText = document.getElementById('nav-objective-text');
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
    '<button class="mobile-action" data-action="jump">JUMP</button>',
    '<button class="mobile-action" data-action="attack">ATTACK</button>',
    '<button class="mobile-action" data-action="dash">DASH</button>',
    '<button class="mobile-action" data-action="skill">SKILL</button>',
    '<button class="mobile-action" data-action="interact">INTERACT</button>',
    '<button class="mobile-action camera-action" data-action="camera">1P / 3P</button>',
    '<button class="mobile-action audio-action" data-action="audio">SOUND ON</button>'
  ].join('');
  document.body.appendChild(actions);

  function unlockAudio() {
    if (state.audio) {
      if (state.audio.context.state === 'suspended') state.audio.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0.22;
    master.connect(context.destination);
    const ambientGain = context.createGain();
    ambientGain.gain.value = 0.018;
    ambientGain.connect(master);
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.24;
    const noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    noise.connect(filter);
    filter.connect(ambientGain);
    noise.start();
    state.audio = { context, master, ambientGain, noise };
  }

  function tone(frequency, duration, type = 'sine', volume = 0.16, slide = 0) {
    unlockAudio();
    if (!state.audio || state.muted) return;
    const { context, master } = state.audio;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(35, frequency), context.currentTime);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, frequency + slide), context.currentTime + duration);
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start();
    oscillator.stop(context.currentTime + duration);
  }

  function playAction(name) {
    if (name === 'jump') tone(190, .16, 'triangle', .12, 150);
    if (name === 'attack') { tone(125, .11, 'sawtooth', .12, -65); tone(510, .08, 'triangle', .07, -220); }
    if (name === 'dash') tone(280, .22, 'sawtooth', .1, -210);
    if (name === 'skill') { tone(115, .25, 'triangle', .15, 440); tone(740, .18, 'sine', .08, -430); }
    if (name === 'interact') tone(620, .12, 'sine', .1, 220);
  }

  function toggleCamera() {
    state.firstPerson = !state.firstPerson;
    player.mesh.visible = !state.firstPerson;
    game.showBanner?.(state.firstPerson ? 'First-person view' : 'Third-person view');
  }

  function act(name) {
    unlockAudio();
    if (name === 'jump') { game.keys.Space = true; window.setTimeout(() => { game.keys.Space = false; }, 90); }
    if (name === 'attack') { if (!game.dlg && !game.isSailing) player.performMeleeCombo(game.enemies); playAction('attack'); }
    if (name === 'dash') { player.dodge(game.keys); playAction('dash'); }
    if (name === 'skill') { player.useGomuPistol(game.enemies, game.world); playAction('skill'); }
    if (name === 'interact') { game.interact(); playAction('interact'); }
    if (name === 'camera') toggleCamera();
    if (name === 'audio') {
      state.muted = !state.muted;
      if (state.audio) state.audio.master.gain.setTargetAtTime(state.muted ? 0 : .22, state.audio.context.currentTime, .08);
      const button = actions.querySelector('[data-action="audio"]');
      if (button) button.textContent = state.muted ? 'SOUND OFF' : 'SOUND ON';
    }
  }

  actions.querySelectorAll('button').forEach(button => {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      event.stopPropagation();
      act(button.dataset.action);
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
  });

  joystick.addEventListener('pointerdown', event => {
    event.preventDefault();
    joystick.setPointerCapture(event.pointerId);
    state.stick.active = true;
    state.stick.pointer = event.pointerId;
    const rect = joystick.getBoundingClientRect();
    state.stick.centerX = rect.left + rect.width / 2;
    state.stick.centerY = rect.top + rect.height / 2;
    updateStick(event);
    unlockAudio();
  });
  joystick.addEventListener('pointermove', event => {
    if (state.stick.active && event.pointerId === state.stick.pointer) updateStick(event);
  });
  const releaseStick = event => {
    if (event.pointerId !== state.stick.pointer) return;
    state.stick.active = false;
    state.stick.pointer = null;
    state.stick.x = 0;
    state.stick.y = 0;
    knob.style.transform = 'translate(-50%,-50%)';
  };
  joystick.addEventListener('pointerup', releaseStick);
  joystick.addEventListener('pointercancel', releaseStick);

  function updateStick(event) {
    const dx = event.clientX - state.stick.centerX;
    const dy = event.clientY - state.stick.centerY;
    const radius = joystick.clientWidth * .34;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    const x = dx * scale;
    const y = dy * scale;
    state.stick.x = x / radius;
    state.stick.y = y / radius;
    knob.style.transform = `translate(calc(-50% + ${x}px),calc(-50% + ${y}px))`;
  }

  function beginCameraDrag(event) {
    if (event.pointerType === 'mouse' && event.button !== 2) return;
    state.dragging = true;
    state.dragPointer = event.pointerId;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    cameraZone.setPointerCapture?.(event.pointerId);
    unlockAudio();
  }
  function moveCameraDrag(event) {
    if (!state.dragging || event.pointerId !== state.dragPointer) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.yaw -= dx * .006;
    state.pitch = THREE.MathUtils.clamp(state.pitch + dy * .004, -.12, .85);
  }
  function endCameraDrag(event) {
    if (event.pointerId !== state.dragPointer) return;
    state.dragging = false;
    state.dragPointer = null;
  }
  cameraZone.addEventListener('pointerdown', beginCameraDrag);
  cameraZone.addEventListener('pointermove', moveCameraDrag);
  cameraZone.addEventListener('pointerup', endCameraDrag);
  cameraZone.addEventListener('pointercancel', endCameraDrag);
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 2) beginCameraDrag(event);
    else if (event.pointerType !== 'mouse') unlockAudio();
  });
  canvas.addEventListener('pointermove', moveCameraDrag);
  canvas.addEventListener('pointerup', endCameraDrag);
  window.addEventListener('keydown', event => {
    if (event.code === 'Tab' && !event.repeat) {
      event.preventDefault();
      toggleCamera();
    }
    if (event.code === 'Space' && !event.repeat) playAction('jump');
    if (event.code === 'KeyC' && !event.repeat) playAction('dash');
    if (event.code === 'KeyQ' && !event.repeat) playAction('skill');
    if (event.code === 'KeyF' && !event.repeat) playAction('interact');
    if (event.code === 'KeyM' && !event.repeat) act('audio');
    if (event.code === 'KeyF' || event.code === 'Space' || event.code.startsWith('Key')) unlockAudio();
  });
  window.addEventListener('mousedown', event => {
    if (event.button === 0 && event.target === canvas) {
      unlockAudio();
      playAction('attack');
    }
  });
  window.addEventListener('blur', () => {
    state.stick.active = false;
    game.keys.KeyW = game.keys.KeyS = game.keys.KeyA = game.keys.KeyD = false;
  });

  const raycaster = new THREE.Raycaster();
  const desired = new THREE.Vector3();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const hitObjects = [];
  const originalUpdateCamera = player.updateCamera.bind(player);
  player.updateCamera = (followTarget, distance, dt = .016) => {
    const playerYaw = player.mesh.rotation.y;
    const yawDelta = Math.atan2(Math.sin(playerYaw - state.lastPlayerYaw), Math.cos(playerYaw - state.lastPlayerYaw));
    state.yaw += yawDelta;
    state.lastPlayerYaw = playerYaw;
    const cameraDistance = state.firstPerson ? .24 : state.distance;
    const focusHeight = state.firstPerson ? 2.85 : 2.15;
    target.set(followTarget.x, followTarget.y + focusHeight, followTarget.z);
    const horizontal = Math.cos(state.pitch) * cameraDistance;
    desired.set(
      target.x - Math.sin(state.yaw) * horizontal + (state.firstPerson ? 0 : Math.cos(state.yaw) * .65),
      target.y + Math.sin(state.pitch) * cameraDistance + (state.firstPerson ? 0 : .5),
      target.z - Math.cos(state.yaw) * horizontal - (state.firstPerson ? 0 : Math.sin(state.yaw) * .65)
    );
    if (!state.firstPerson && ++state.raycastFrame % 7 === 0) {
      direction.subVectors(desired, target).normalize();
      raycaster.set(target, direction);
      raycaster.far = cameraDistance;
      hitObjects.length = 0;
      game.scene.traverse(object => {
        if (!object.isMesh || !object.visible || object === game.world.oceanMesh || object.userData.noCameraCollision) return;
        let parent = object;
        while (parent) {
          if (parent === player.mesh) return;
          parent = parent.parent;
        }
        if (object.material?.transparent && object.material.opacity < .8) return;
        hitObjects.push(object);
      });
      const hits = raycaster.intersectObjects(hitObjects, false);
      if (hits.length) {
        const safeDistance = Math.max(1.25, hits[0].distance - .42);
        desired.copy(target).addScaledVector(direction, safeDistance);
      }
    }
    const smooth = 1 - Math.exp(-9 * Math.max(.001, dt));
    camera.position.lerp(desired, smooth);
    camera.lookAt(target);
  };

  function preUpdate() {
    const stick = state.stick;
    if (stick.active) {
      game.keys.KeyW = stick.y < -.18;
      game.keys.KeyS = stick.y > .28;
      game.keys.KeyA = stick.x < -.2;
      game.keys.KeyD = stick.x > .2;
    } else {
      game.keys.KeyW = false;
      game.keys.KeyS = false;
      game.keys.KeyA = false;
      game.keys.KeyD = false;
    }
  }

  function postUpdate() {
    if (navText && game.qm?.quests?.[game.qm.step]) {
      navText.textContent = game.qm.quests[game.qm.step].title || 'Explore the island';
    }
    if (state.audio && !state.muted) {
      const moving = player.animationState === 'walk' || player.animationState === 'run';
      if (moving) {
        state.walkSoundTimer -= game.clock.getDelta ? 0 : 0;
        state.walkSoundTimer += .016;
        if (state.walkSoundTimer > (player.animationState === 'run' ? .32 : .52)) {
          state.walkSoundTimer = 0;
          tone(72, .045, 'triangle', .035, -18);
        }
      } else state.walkSoundTimer = 0;
    }
  }

  return {
    preUpdate,
    postUpdate,
    update: postUpdate,
    toggleCamera,
    playAction,
    get muted() { return state.muted; }
  };
}
