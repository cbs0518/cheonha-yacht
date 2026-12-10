/* 천하 야추 — 3D 주사위 판 (three.js 그리기 + cannon-es 물리)
 * 주사위는 실제로 컵에서 쏟아져 판 위를 구르고 벽에 부딪힌다. 멈췄을 때 위를 향한 면이 결과다.
 * 잡아 둔 주사위는 판 앞쪽 거치대 구멍에 꽂아 둔다(물리에서 빠진다). */
import * as THREE from './vendor/three.module.min.js';
import * as CANNON from './vendor/cannon-es.js';

const D = 1;                       // 주사위 한 변
const TRAY = { x0: -4.6, x1: 4.6, z0: -3.0, z1: 2.6, wall: 1.1, thick: 0.4 };
const RACK_Z = 3.95;               // 거치대(잡은 주사위 꽂는 곳)
const SLOT_X = [-3.2, -1.6, 0, 1.6, 3.2];
const CUP_HOME = new THREE.Vector3(6.1, 0, -2.6);
// BoxGeometry 면 순서(+x, -x, +y, -y, +z, -z)에 붙일 눈. 마주 보는 면의 합은 7
const FACE_VALUES = [2, 5, 3, 4, 1, 6];
const AXIS = { 2: new THREE.Vector3(1, 0, 0), 5: new THREE.Vector3(-1, 0, 0), 3: new THREE.Vector3(0, 1, 0), 4: new THREE.Vector3(0, -1, 0), 1: new THREE.Vector3(0, 0, 1), 6: new THREE.Vector3(0, 0, -1) };
const UP = new THREE.Vector3(0, 1, 0);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (t) => 1 - Math.pow(1 - t, 3);

/* ───── 텍스처 (캔버스로 직접 그림) ───── */

function dieFaceTexture(v) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(90, 80, 20, 128, 128, 190);
  grd.addColorStop(0, '#fffdf6');
  grd.addColorStop(0.6, '#f1e5ca');
  grd.addColorStop(1, '#cdb88f');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  // 모서리를 둥글게 깎은 것처럼 가장자리를 어둡게
  const edge = g.createLinearGradient(0, 0, 256, 0);
  g.strokeStyle = 'rgba(120, 90, 50, .35)';
  g.lineWidth = 14;
  g.strokeRect(7, 7, 242, 242);
  void edge;
  const P = { 1: [[128, 128]], 2: [[70, 70], [186, 186]], 3: [[70, 70], [128, 128], [186, 186]], 4: [[70, 70], [186, 70], [70, 186], [186, 186]], 5: [[70, 70], [186, 70], [128, 128], [70, 186], [186, 186]], 6: [[70, 64], [186, 64], [70, 128], [186, 128], [70, 192], [186, 192]] }[v];
  const red = v === 1 || v === 4;     // 동양 주사위처럼 1과 4는 붉은 눈
  const r = v === 1 ? 40 : 23;
  for (const [x, y] of P) {
    const pg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    pg.addColorStop(0, red ? '#ff6a52' : '#4a3a30');
    pg.addColorStop(1, red ? '#9c1208' : '#0e0806');
    g.fillStyle = pg;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noiseTexture(base, amt, size = 128, repeat = 4) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#5a2c16';
  g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(${30 + rnd(0, 30)}, ${12 + rnd(0, 10)}, 4, ${rnd(0.15, 0.4)})`;
    g.lineWidth = rnd(0.5, 2);
    g.beginPath();
    const y = rnd(0, 64);
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + rnd(-6, 6), 170, y + rnd(-6, 6), 256, y + rnd(-4, 4));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ───── 판 ───── */

export class Board {
  constructor(container, { onDieClick, sound } = {}) {
    this.el = container;
    this.onDieClick = onDieClick || (() => {});
    this.sound = sound || (() => {});
    this.values = [1, 1, 1, 1, 1];
    this.state = ['cup', 'cup', 'cup', 'cup', 'cup']; // 'cup' | 'tray' | 'slot'
    this.slotOf = [-1, -1, -1, -1, -1];
    this.tweens = 0;
    this.simulating = false;
    this.dirty = true;

    // 그리기
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

    this.scene.add(new THREE.HemisphereLight(0xffe7c4, 0x2a160c, 0.75));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.1);
    sun.position.set(-4, 11, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 4;
    this.scene.add(sun);
    const warm = new THREE.PointLight(0xff9a50, 0.9, 20);
    warm.position.set(4, 4, 3);
    this.scene.add(warm);

    this.buildTable();
    this.buildDice();
    this.buildCup();
    this.buildPhysics();

    // 주사위 누르기
    this.ray = new THREE.Raycaster();
    r.domElement.addEventListener('pointerdown', (e) => {
      const rect = r.domElement.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.ray.setFromCamera(p, this.camera);
      const hit = this.ray.intersectObjects(this.dice.filter((m) => m.visible), false)[0];
      if (hit) this.onDieClick(this.dice.indexOf(hit.object));
    });

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.simulating) {
        this.world.step(1 / 60, dt, 4);
        this.syncFromPhysics();
        this.dirty = true;
      }
      // 움직이는 게 없으면 그리지 않는다 (휴대폰 발열을 줄이려고)
      if (this.dirty || this.tweens > 0) { r.render(this.scene, this.camera); this.dirty = false; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = this.el.clientWidth || 300;
    const h = this.el.clientHeight || 260;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const cam = this.camera;
    cam.aspect = w / h;
    // 판 전체(컵 포함)가 화면에 들어오도록 거리를 맞춘다
    const vf = THREE.MathUtils.degToRad(cam.fov);
    const hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
    const needW = 13.6;
    const needD = 9.6;
    const dist = Math.max((needW / 2) / Math.tan(hf / 2), (needD / 2) / Math.tan(vf / 2) * 1.05) + 2;
    const dir = new THREE.Vector3(0, 0.84, 0.54).normalize();
    const target = new THREE.Vector3(0.4, 0, 0.7);
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    this.dirty = true;
  }

  buildTable() {
    const s = this.scene;
    // 탁자
    const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ map: noiseTexture('#2b1a10', 18, 128, 10), roughness: 0.8 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.02;
    table.receiveShadow = true;
    s.add(table);
    // 붉은 융단 바닥
    const w = TRAY.x1 - TRAY.x0;
    const d = TRAY.z1 - TRAY.z0;
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: noiseTexture('#7d1d14', 26, 128, 6), roughness: 0.95 }));
    felt.rotation.x = -Math.PI / 2;
    felt.position.set((TRAY.x0 + TRAY.x1) / 2, 0, (TRAY.z0 + TRAY.z1) / 2);
    felt.receiveShadow = true;
    s.add(felt);
    // 옻칠 나무 벽 + 금테
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.45, metalness: 0.05 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9973a, roughness: 0.35, metalness: 0.7 });
    const T = TRAY.thick;
    const H = TRAY.wall;
    const walls = [
      [w + 2 * T, H, T, (TRAY.x0 + TRAY.x1) / 2, TRAY.z0 - T / 2],
      [w + 2 * T, H, T, (TRAY.x0 + TRAY.x1) / 2, TRAY.z1 + T / 2],
      [T, H, d, TRAY.x0 - T / 2, (TRAY.z0 + TRAY.z1) / 2],
      [T, H, d, TRAY.x1 + T / 2, (TRAY.z0 + TRAY.z1) / 2],
    ];
    this.wallDefs = walls;
    for (const [sx, sy, sz, x, z] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wood);
      m.position.set(x, sy / 2, z);
      m.castShadow = m.receiveShadow = true;
      s.add(m);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.02, 0.06, sz + 0.02), gold);
      trim.position.set(x, sy + 0.03, z);
      s.add(trim);
    }
    // 앞쪽 거치대: 나무 받침에 구멍 다섯 개
    const rack = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.5, 1.4), wood);
    rack.position.set(0, 0.25, RACK_Z);
    rack.castShadow = rack.receiveShadow = true;
    s.add(rack);
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x120804, roughness: 1 });
    const ringMat = gold;
    this.slotMarks = SLOT_X.map((x) => {
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), holeMat);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(x, 0.505, RACK_Z);
      s.add(hole);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.507, RACK_Z);
      s.add(ring);
      return ring;
    });
  }

  buildDice() {
    const mats = FACE_VALUES.map((v) => new THREE.MeshStandardMaterial({ map: dieFaceTexture(v), roughness: 0.38, metalness: 0, emissive: 0x000000 }));
    const geo = new THREE.BoxGeometry(D, D, D);
    this.dice = [0, 1, 2, 3, 4].map(() => {
      const m = new THREE.Mesh(geo, mats.map((x) => x.clone()));
      m.castShadow = true;
      m.receiveShadow = true;
      m.visible = false;
      this.scene.add(m);
      return m;
    });
  }

  buildCup() {
    const g = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ map: noiseTexture('#5c2414', 30, 128, 3), roughness: 0.7, side: THREE.DoubleSide });
    const inner = new THREE.MeshStandardMaterial({ color: 0x1a0905, roughness: 1, side: THREE.BackSide });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9973a, roughness: 0.35, metalness: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.78, 2.1, 36, 1, true), leather);
    body.position.y = 1.05;
    body.castShadow = true;
    g.add(body);
    const lining = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.74, 2.05, 36, 1, true), inner);
    lining.position.y = 1.06;
    g.add(lining);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.78, 36), leather);
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = 0.01;
    g.add(bottom);
    for (const [y, r] of [[2.05, 0.95], [0.18, 0.8]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 10, 40), gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    g.position.copy(CUP_HOME);
    this.cup = g;
    this.scene.add(g);
  }

  buildPhysics() {
    const w = new CANNON.World({ gravity: new CANNON.Vec3(0, -32, 0) });
    w.allowSleep = true;
    w.solver.iterations = 14;
    const dieMat = new CANNON.Material('die');
    const floorMat = new CANNON.Material('floor');
    const wallMat = new CANNON.Material('wall');
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.28, restitution: 0.32 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { friction: 0.1, restitution: 0.55 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.15, restitution: 0.45 }));
    const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    w.addBody(floor);
    // 벽은 실제보다 높게 막아 둔다 (주사위가 판 밖으로 튀지 않게)
    for (const [sx, , sz, x, z] of this.wallDefs) {
      const b = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Box(new CANNON.Vec3(sx / 2, 4, sz / 2)) });
      b.position.set(x, 4, z);
      w.addBody(b);
    }
    // 천장: 아주 높이 튀어도 판 안에 머물게
    const lid = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Box(new CANNON.Vec3(8, 0.2, 6)) });
    lid.position.set(0, 7.5, 0);
    w.addBody(lid);
    this.world = w;
    this.bodies = this.dice.map((m, i) => {
      const b = new CANNON.Body({ mass: 1, material: dieMat, shape: new CANNON.Box(new CANNON.Vec3(D / 2, D / 2, D / 2)), linearDamping: 0.12, angularDamping: 0.12 });
      b.sleepSpeedLimit = 0.15;
      b.sleepTimeLimit = 0.25;
      let lastHit = 0;
      b.addEventListener('collide', (e) => {
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        const now = performance.now();
        if (v > 2.2 && now - lastHit > 70) { lastHit = now; this.sound('hit', Math.min(1, v / 14), i); }
      });
      return b;
    });
    this.inWorld = [false, false, false, false, false];
  }

  addBody(i) { if (!this.inWorld[i]) { this.world.addBody(this.bodies[i]); this.inWorld[i] = true; } }
  removeBody(i) { if (this.inWorld[i]) { this.world.removeBody(this.bodies[i]); this.inWorld[i] = false; } }

  syncFromPhysics() {
    this.bodies.forEach((b, i) => {
      if (!this.inWorld[i]) return;
      this.dice[i].position.copy(b.position);
      this.dice[i].quaternion.copy(b.quaternion);
    });
  }

  /** 주사위 윗면의 눈과 얼마나 반듯이 섰는지(1이면 완전히 평평) */
  topOf(q) {
    const inv = new THREE.Quaternion().copy(q).invert();
    const up = UP.clone().applyQuaternion(inv);
    let best = 1;
    let dot = -2;
    for (const v of [1, 2, 3, 4, 5, 6]) {
      const d = up.dot(AXIS[v]);
      if (d > dot) { dot = d; best = v; }
    }
    return { v: best, flat: dot };
  }
  /** v 가 위로 오고 y축으로 yaw 만큼 돈 자세 */
  uprightQuat(v, yaw) {
    const q = new THREE.Quaternion().setFromUnitVectors(AXIS[v], UP);
    return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(q);
  }

  tween(ms, fn) {
    this.tweens++;
    return new Promise((res) => {
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        fn(t);
        this.dirty = true;
        if (t < 1) requestAnimationFrame(step);
        else { this.tweens--; res(); }
      };
      requestAnimationFrame(step);
    });
  }

  /** 새 차례: 모든 주사위를 컵 속으로 (거치대도 비움) */
  async gatherAll() {
    const shown = this.dice.map((m, i) => (m.visible ? i : -1)).filter((i) => i >= 0);
    shown.forEach((i) => this.removeBody(i));
    if (shown.length) await this.flyToCup(shown);
    this.state = this.state.map(() => 'cup');
    this.slotOf = [-1, -1, -1, -1, -1];
    this.setGlow();
  }
  async flyToCup(ids) {
    const mouth = this.cup.localToWorld(new THREE.Vector3(0, 2.2, 0));
    const from = ids.map((i) => this.dice[i].position.clone());
    await this.tween(320, (t) => {
      const e = ease(t);
      ids.forEach((i, k) => {
        this.dice[i].position.lerpVectors(from[k], mouth, e);
        this.dice[i].position.y += Math.sin(t * Math.PI) * 1.2;
        this.dice[i].scale.setScalar(1 - 0.5 * e);
      });
    });
    ids.forEach((i) => { this.dice[i].visible = false; this.dice[i].scale.setScalar(1); this.state[i] = 'cup'; });
  }

  /** ids 주사위를 컵에 담아 흔들고 판에 쏟는다. 멈춘 뒤 values 를 돌려준다 */
  async throwDice(ids) {
    // 판에 남아 있던 것(잡지 않은 것)은 먼저 컵으로
    const onTray = ids.filter((i) => this.state[i] === 'tray');
    onTray.forEach((i) => this.removeBody(i));
    if (onTray.length) await this.flyToCup(onTray);

    // 컵을 들어 흔든다
    const cup = this.cup;
    const home = CUP_HOME.clone();
    this.sound('shake');
    await this.tween(260, (t) => { cup.position.y = home.y + ease(t) * 1.6; });
    await this.tween(720, (t) => {
      const a = Math.sin(t * Math.PI * 9);
      cup.rotation.z = a * 0.22;
      cup.rotation.x = Math.cos(t * Math.PI * 7) * 0.12;
      cup.position.x = home.x + a * 0.18;
      cup.position.y = home.y + 1.6 + Math.abs(a) * 0.25;
    });
    // 판 쪽으로 기울여 쏟는다
    this.sound('throw');
    await this.tween(200, (t) => {
      const e = ease(t);
      cup.rotation.set(0, 0, e * 1.95);
      cup.position.set(home.x - e * 0.6, home.y + 1.6 + e * 0.6, home.z + e * 0.4);
    });
    const mouth = cup.localToWorld(new THREE.Vector3(0, 1.9, 0));
    ids.forEach((i, k) => {
      const b = this.bodies[i];
      b.position.set(mouth.x - 0.3 - k * 0.25 + rnd(-0.2, 0.2), Math.max(1.6, mouth.y) + rnd(-0.2, 0.4), mouth.z + rnd(-0.6, 0.6));
      b.quaternion.setFromEuler(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3));
      b.velocity.set(rnd(-11, -7), rnd(-1, 2), rnd(-1.5, 2.5));
      b.angularVelocity.set(rnd(-18, 18), rnd(-18, 18), rnd(-18, 18));
      b.wakeUp();
      this.addBody(i);
      this.dice[i].visible = true;
      this.state[i] = 'tray';
    });
    this.syncFromPhysics();
    this.simulating = true;
    // 컵은 제자리로
    const back = this.tween(420, (t) => {
      const e = ease(t);
      cup.rotation.set(0, 0, 1.95 * (1 - e));
      cup.position.set(home.x - 0.6 * (1 - e), home.y + 2.2 * (1 - e), home.z + 0.4 * (1 - e));
    });
    await this.settle(ids);
    await back;
    this.simulating = false;
    ids.forEach((i) => { this.values[i] = this.topOf(this.dice[i].quaternion).v; });
    return this.values.slice();
  }

  /** 모두 멈출 때까지. 벽에 기대 비스듬히 선 주사위는 살짝 쳐서 다시 굴린다 */
  async settle(ids) {
    const t0 = performance.now();
    for (;;) {
      await sleep(80);
      const moving = ids.some((i) => {
        const b = this.bodies[i];
        return b.sleepState !== CANNON.Body.SLEEPING && (b.velocity.lengthSquared() > 0.02 || b.angularVelocity.lengthSquared() > 0.05);
      });
      if (moving && performance.now() - t0 < 6000) continue;
      const cocked = ids.filter((i) => this.topOf(this.bodies[i].quaternion).flat < 0.96);
      if (!cocked.length || performance.now() - t0 > 9000) break;
      for (const i of cocked) {
        const b = this.bodies[i];
        b.wakeUp();
        b.velocity.set(rnd(-1.5, 1.5), 5, rnd(-1.5, 1.5));
        b.angularVelocity.set(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8));
      }
    }
    // 아주 조금 기운 것은 반듯하게 눕혀 둔다
    for (const i of ids) {
      const b = this.bodies[i];
      const { v } = this.topOf(b.quaternion);
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().copy(b.quaternion), 'YXZ');
      const q = this.uprightQuat(v, 0);
      const yaw = new THREE.Quaternion().setFromAxisAngle(UP, e.y);
      const fixed = yaw.multiply(q);
      // yaw 는 그대로 두고 윗면만 평평하게: 현재 자세와 가장 가까운 것으로
      const cur = new THREE.Quaternion().copy(b.quaternion);
      const alt = [0, 1, 2, 3].map((k) => new THREE.Quaternion().setFromAxisAngle(UP, (k * Math.PI) / 2).multiply(fixed));
      let best = alt[0];
      for (const a of alt) if (Math.abs(a.dot(cur)) > Math.abs(best.dot(cur))) best = a;
      if (this.topOf(best).v === v) b.quaternion.set(best.x, best.y, best.z, best.w);
      b.position.y = D / 2;
      b.velocity.setZero(); b.angularVelocity.setZero();
      b.sleep();
    }
    this.syncFromPhysics();
    this.dirty = true;
  }

  /** 판의 주사위를 거치대 구멍에 꽂는다 */
  async hold(i) {
    if (this.state[i] !== 'tray') return;
    const slot = [0, 1, 2, 3, 4].find((s) => !this.slotOf.includes(s));
    this.slotOf[i] = slot;
    this.state[i] = 'slot';
    this.removeBody(i);
    this.sound('hold');
    const m = this.dice[i];
    const p0 = m.position.clone();
    const q0 = m.quaternion.clone();
    const p1 = new THREE.Vector3(SLOT_X[slot], 0.5 + D / 2 - 0.28, RACK_Z);
    const q1 = this.uprightQuat(this.values[i], 0);
    await this.tween(330, (t) => {
      const e = ease(t);
      m.position.lerpVectors(p0, p1, e);
      m.position.y += Math.sin(t * Math.PI) * 1.4;
      m.quaternion.slerpQuaternions(q0, q1, e);
    });
    this.setGlow();
  }
  /** 거치대에서 빼서 판 위 빈 곳에 내려놓는다 */
  async unhold(i) {
    if (this.state[i] !== 'slot') return;
    this.slotOf[i] = -1;
    this.state[i] = 'tray';
    this.sound('hold');
    const m = this.dice[i];
    const spot = this.freeSpot(i);
    const p0 = m.position.clone();
    const q0 = m.quaternion.clone();
    const p1 = new THREE.Vector3(spot.x, D / 2, spot.z);
    const q1 = this.uprightQuat(this.values[i], rnd(-0.6, 0.6));
    await this.tween(330, (t) => {
      const e = ease(t);
      m.position.lerpVectors(p0, p1, e);
      m.position.y += Math.sin(t * Math.PI) * 1.4;
      m.quaternion.slerpQuaternions(q0, q1, e);
    });
    const b = this.bodies[i];
    b.position.set(p1.x, p1.y, p1.z);
    b.quaternion.set(q1.x, q1.y, q1.z, q1.w);
    b.velocity.setZero(); b.angularVelocity.setZero();
    this.addBody(i);
    b.sleep();
    this.setGlow();
  }
  freeSpot(self) {
    for (let k = 0; k < 60; k++) {
      const x = rnd(TRAY.x0 + 0.9, TRAY.x1 - 0.9);
      const z = rnd(TRAY.z0 + 0.9, TRAY.z1 - 0.9);
      const ok = this.dice.every((m, j) => j === self || this.state[j] !== 'tray' || Math.hypot(m.position.x - x, m.position.z - z) > 1.5);
      if (ok) return { x, z };
    }
    return { x: 0, z: 0 };
  }
  /** 거치대에 꽂힌 주사위는 금빛으로 은은하게 */
  setGlow() {
    this.dice.forEach((m, i) => {
      for (const mat of m.material) mat.emissive.setHex(this.state[i] === 'slot' ? 0x3a2600 : 0x000000);
    });
    this.dirty = true;
  }
}
