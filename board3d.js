/* 천하 야추 — 3D 주사위 판 (three.js 그리기 + cannon-es 물리)
 * 주사위는 컵에서 쏟아져 판 위를 실제로 구르고 벽에 부딪힌다. 멈췄을 때 위를 향한 면이 결과다.
 * 잡아 둔 주사위는 판 앞쪽 거치대의 네모난 홈에 꽂아 둔다(물리에서 빠진다).
 * 카메라는 화면 크기에 맞춰 주사위판과 거치대가 가장 크게 보이도록 거리를 잡는다. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as CANNON from './vendor/cannon-es.js';

const D = 1;                                   // 주사위 한 변
const TRAY = { x0: -4.4, x1: 4.4, z0: -2.9, z1: 2.5, wall: 0.95, frame: 0.55 };
const RACK = { z: 3.75, w: 10.0, d: 1.45, h: 0.5, hole: 1.14, floor: 0.1 };
const SLOT_X = [-3.4, -1.7, 0, 1.7, 3.4];
const CUP_S = 1.45;   // 컵 굵기 배율
const CUP_H = 1.1;    // 컵 높이 배율
const CUP_FLOAT = 1.7; // 판 위에 떠 있는 높이
const DIE_IN_CUP = 0.7;
// 컵 안에서 주사위가 놓이는 자리 (컵 기준 좌표): 바닥에 셋(삼각형), 그 위에 둘 — 서로 겹치지 않게
const CUP_SPOTS = [[0, 0.45, 0.6], [-0.52, 0.45, -0.3], [0.52, 0.45, -0.3], [-0.55, 1.3, 0.12], [0.55, 1.3, -0.12]];
// BoxGeometry 면 순서(+x, -x, +y, -y, +z, -z)에 붙는 눈. 마주 보는 면의 합은 7
const AXIS = { 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 1, 0], 4: [0, -1, 0], 1: [0, 0, 1], 6: [0, 0, -1] };
for (const k in AXIS) AXIS[k] = new THREE.Vector3(...AXIS[k]);
const UP = new THREE.Vector3(0, 1, 0);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (t) => 1 - Math.pow(1 - t, 3);

/* ───── 캔버스 질감 ───── */

function canvasTex(w, h, draw, { repeat = 1, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, amt) {
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}
/** 옻칠한 자단목: 짙은 적갈색에 결 */
const woodTex = (base = '#4a1c10', rep = 1) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * h;
    g.strokeStyle = `rgba(${10 + Math.random() * 30}, ${3 + Math.random() * 8}, 0, ${0.12 + Math.random() * 0.3})`;
    g.lineWidth = 0.6 + Math.random() * 2.4;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x / 90 + i) * 5 + (Math.random() - 0.5) * 3);
    g.stroke();
  }
  speckle(g, w, h, 10);
}, { repeat: rep });
/** 융단: 촘촘한 털 + 가운데 희미한 금빛 문양 */
const feltTex = () => canvasTex(1024, 640, (g, w, h) => {
  const bg = g.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.62);
  bg.addColorStop(0, '#9a2418'); bg.addColorStop(1, '#5a0f0a');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 22);
  g.save();
  g.translate(w / 2, h / 2);
  g.strokeStyle = 'rgba(232, 182, 90, .22)';
  g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, 170, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, 0, 186, 0, Math.PI * 2); g.stroke();
  for (let k = 0; k < 8; k++) {
    g.rotate(Math.PI / 4);
    g.beginPath(); g.moveTo(0, -150); g.lineTo(10, -170); g.lineTo(0, -190); g.lineTo(-10, -170); g.closePath(); g.stroke();
  }
  g.fillStyle = 'rgba(232, 182, 90, .2)';
  g.font = '900 150px "Noto Serif KR", "Batang", serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('天下', 0, 8);
  g.restore();
  g.strokeStyle = 'rgba(232, 182, 90, .28)'; g.lineWidth = 3;
  g.strokeRect(22, 22, w - 44, h - 44);
});
/** 주사위 눈: 움푹 파인 모양(위쪽 그늘, 아래쪽 반사) */
function pipTex(red) {
  return canvasTex(128, 128, (g) => {
    const c = 64;
    const base = g.createRadialGradient(c, c - 10, 6, c, c, 62);
    base.addColorStop(0, red ? '#6e0a04' : '#0d0806');
    base.addColorStop(0.75, red ? '#a3170b' : '#2b1d16');
    base.addColorStop(1, red ? '#c9301c' : '#55423a');
    g.fillStyle = base;
    g.beginPath(); g.arc(c, c, 62, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 6;
    g.beginPath(); g.arc(c, c, 59, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    g.strokeStyle = red ? 'rgba(255,170,140,.55)' : 'rgba(255,240,220,.35)'; g.lineWidth = 3;
    g.beginPath(); g.arc(c, c, 58, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
  });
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
    this.cupHome = new THREE.Vector3(6.3, 0, -1.6);
    this.cupAway = new THREE.Vector3(16, 0, -1.6);   // 안 쓸 때는 화면 밖
    this.cupIn = false;
    this.wantCup = false;

    const small = Math.min(innerWidth, innerHeight) < 600;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    container.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);

    // 은은한 실내 반사 (옻칠·주사위 광택이 살아난다)
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.scene.add(new THREE.HemisphereLight(0xffe2b8, 0x1a0c06, 0.35));
    const key = new THREE.DirectionalLight(0xffe6c4, 2.6);
    key.position.set(-5, 13, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 35 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff8a50, 0.7);
    rim.position.set(7, 5, -8);
    this.scene.add(rim);

    this.buildTable();
    this.buildTray();
    this.buildRack();
    this.buildDice();
    this.buildCup();
    this.buildPhysics();
    // 처음에는 다섯 개 모두 컵 안에
    this.cupSpot = [];
    this.dice.forEach((m, i) => {
      this.cupTilt.add(m);
      m.visible = true;
      m.scale.setScalar(DIE_IN_CUP);
      m.rotation.set(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3));
      this.cupSpot[i] = i;
      this.placeInCup(i, i);
    });

    this.ray = new THREE.Raycaster();
    this.hopping = [0, 0, 0, 0, 0];
    this.rowPos = [];
    // 날아가는 중인 주사위는 누를 수 없다 (뒤 주사위가 대신 잡히지 않게)
    this.pickable = () => this.dice.filter((m, i) => m.visible && !this.hopping[i] && this.state[i] !== 'flying');
    this.canGrab = () => false;
    this.onSpawn = () => {};      // 게임이 정한다: 지금 컵을 잡아 던질 수 있는지
    this.onThrow = () => {};
    const ndc = (e) => {
      const rect = r.domElement.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    };
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(CUP_FLOAT + 0.8));
    const onPlane = (e) => {
      this.ray.setFromCamera(ndc(e), this.camera);
      const p = new THREE.Vector3();
      return this.ray.ray.intersectPlane(plane, p) ? p : null;
    };
    r.domElement.addEventListener('pointerdown', (e) => {
      this.ray.setFromCamera(ndc(e), this.camera);
      if (this.okOn && this.okBtn.visible && !this.drag && this.ray.intersectObject(this.okBtn, true).length) {
        this.sound('click', 0.6);
        const g = this.okBtn;
        this.tween(160, (t) => { g.scale.setScalar(0.8 * (1 - Math.sin(t * Math.PI) * 0.12)); });
        this.onConfirm();
        return;
      }
      const hit = this.ray.intersectObjects(this.pickable(), true)[0];
      if (hit && !this.drag) {
        let o = hit.object;
        while (o && !this.dice.includes(o)) o = o.parent;
        if (o && this.state[this.dice.indexOf(o)] !== 'cup') { if (this.lock) this.lock.visible = false; this.onDieClick(this.dice.indexOf(o)); return; }
      }
      // 컵(또는 그 언저리)을 누르면 컵을 집어 든다
      if (!this.canGrab() || this.drag) return;
      const p = onPlane(e);
      if (!p) return;
      const onCup = this.ray.intersectObject(this.cup, true).length > 0;
      const near = Math.hypot(p.x - this.cup.position.x, p.z - this.cup.position.z) < 2.7;
      if (!onCup && !near) return;
      try { r.domElement.setPointerCapture(e.pointerId); } catch (err) { /* 합성 이벤트 */ }
      this.startDrag(p, e.pointerId);
    });
    this.canHold = () => false;
    r.domElement.addEventListener('pointermove', (e) => {
      if (!this.drag && e.pointerType !== 'touch') this.hover(ndc(e));
      if (!this.drag || e.pointerId !== this.drag.id) return;
      const p = onPlane(e);
      if (p) this.moveDrag(p);
    });
    const up = (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.endDrag();
    };
    r.domElement.addEventListener('pointerup', up);
    r.domElement.addEventListener('pointercancel', up);

    this.buildConfirm();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.simulating) {
        this.world.step(1 / 150, dt * 1.15, 12);
        if (this.spreadQueue.length) this.applySpread();
        this.syncFromPhysics();
        this.dirty = true;
      }
      if (this.okBtn && this.okBtn.visible) {
        const g = this.okBtn;
        g.position.set(0, 1.5 + Math.sin(now / 520) * 0.08, TRAY.z0 + 1.35);
        g.quaternion.copy(this.camera.quaternion);
        g.children[0].material.emissive = g.children[0].material.emissive || new THREE.Color();
        g.children[0].material.emissive.setRGB(0.25, 0.17, 0.04).multiplyScalar((this.okHover ? 1.2 : 0.4) + Math.sin(now / 300) * 0.25);
        this.dirty = true;
      }
      if (this.cupRing.visible) { this.cupRing.position.x = this.cup.position.x; this.cupRing.position.z = this.cup.position.z; }
      {
        const lean = this.cupIn && !this.cupBusy && !this.drag && !this.catching ? 0.38 : 0;
        const dx = lean - this.cup.rotation.x;
        if (Math.abs(dx) > 0.002) { this.cup.rotation.x += dx * 0.18; this.dirty = true; }
      }
      if (this.cupIn && !this.cupBusy && !this.drag && !this.cupMove && !this.catching) {
        this.cup.position.y = this.cupHome.y + Math.sin(now / 520) * 0.12;
        this.cupTilt.rotation.z = Math.sin(now / 830) * 0.03;
        this.dirty = true;
      }
      // 마우스를 올린 주사위의 네모 테두리가 커졌다 작아졌다
      if (this.lock && this.lock.visible) {
        const k = 1 + 0.09 * Math.sin(now / 140);
        this.lock.scale.set(k, k, k);
        this.lock.material.opacity = 0.75 + 0.25 * Math.sin(now / 140);
        this.dirty = true;
      }
      if (this.dirty || this.tweens > 0) { r.render(this.scene, this.camera); this.dirty = false; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* 화면 비율에 맞춰 컵 자리와 카메라를 잡는다: 판이 화면을 꽉 채우게 */
  resize() {
    const w = Math.max(50, this.el.clientWidth);
    const h = Math.max(50, this.el.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const aspect = w / h;
    // 가로로 넓은 화면: 컵은 판 오른쪽 옆 / 세로 화면: 판 뒤쪽 오른편
    const wide = aspect > 1.3;
    // 판 위에 겹친 라운드·차례 칸 높이만큼 위를 비운다
    this.insetTop = wide ? Math.min(48, h * 0.13) : Math.min(26, h * 0.06);
    // 컵은 쓸 때만 판 뒤쪽 오른편 모서리로 들어온다
    // 컵은 판 위 공중에 떠서 들어온다
    // 컵은 판 바깥 한자리에 고정: 가로 화면은 오른쪽, 세로 화면은 뒤쪽 오른편 (좌우 폭이 모자라서)
    // 쉬는 자리: 가로 화면은 판 오른쪽 바깥(옆이 남는다), 세로 화면은 판 뒤쪽 오른편 모서리 위(판을 크게)
    // 컵은 굴릴 때만 판 뒤쪽 오른편 모서리 위로 들어온다 (카메라 맞춤에는 넣지 않는다: 판이 밀리지 않게)
    this.cupHome.set(TRAY.x1 - 1.55, CUP_FLOAT, TRAY.z0 + 1.45);
    this.cupAway.set(this.cupHome.x + 12, CUP_FLOAT + 1.5, this.cupHome.z);
    if (!this.cupBusy && !this.cupMove && !this.drag) { this.cup.position.copy(this.cupIn ? this.cupHome : this.cupAway); this.aimCup(); if (this.cupIn) this.placeCupBody(); }

    const cam = this.camera;
    cam.aspect = aspect;
    cam.clearViewOffset();
    const elev = THREE.MathUtils.degToRad(wide ? 62 : 63);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const pts = [];
    for (const x of [TRAY.x0 - TRAY.frame, TRAY.x1 + TRAY.frame]) {
      for (const z of [TRAY.z0 - TRAY.frame, RACK.z + RACK.d / 2]) for (const y of [0, TRAY.wall]) pts.push(new THREE.Vector3(x, y, z));
    }
    // 컵이 들어왔을 때도 잘리지 않게 컵 윗부분까지 화면에 넣는다
    if (false) {
      const cr = 1.05 * CUP_S;
      for (const a of [0, 1.57, 3.14, 4.71]) pts.push(new THREE.Vector3(this.cupHome.x + Math.cos(a) * cr, CUP_FLOAT + 2.25 * CUP_H + 0.2, this.cupHome.z + Math.sin(a) * cr), new THREE.Vector3(this.cupHome.x + Math.cos(a) * cr, 0, this.cupHome.z + Math.sin(a) * cr));
    }
    const target = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
    target.y = 0.3;
    const span = () => {
      let mnX = 9, mxX = -9, mnY = 9, mxY = -9;
      for (const p of pts) { const v = p.clone().project(cam); mnX = Math.min(mnX, v.x); mxX = Math.max(mxX, v.x); mnY = Math.min(mnY, v.y); mxY = Math.max(mxY, v.y); }
      return { mnX, mxX, mnY, mxY };
    };
    const place = (d) => { cam.position.copy(target).addScaledVector(dir, d); cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
    // 모든 점이 화면 안에 들어오는 가장 가까운 거리 (위쪽은 겹쳐 놓은 정보 칸만큼 비운다)
    const topN = (2 * (this.insetTop || 0)) / h;
    const room = 1.94 - topN;
    let lo = 4, hi = 80;
    for (let it = 0; it < 28; it++) {
      const d = (lo + hi) / 2;
      place(d);
      const s = span();
      if (s.mxX - s.mnX < 1.94 && s.mxY - s.mnY < room) hi = d; else lo = d;
    }
    place(hi);
    // 치우친 만큼 화면을 밀어 (위 여백을 뺀) 가운데로
    const s = span();
    const cy = (s.mnY + s.mxY) / 2 + topN / 2;
    cam.setViewOffset(w, h, ((s.mnX + s.mxX) / 2) * w / 2, -cy * h / 2, w, h);
    cam.updateProjectionMatrix();
    this.dirty = true;
  }

  buildTable() {
    const alpha = canvasTex(256, 256, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, w * 0.12, w / 2, h / 2, w * 0.5);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, '#777'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, { srgb: false });
    const table = new THREE.Mesh(new THREE.PlaneGeometry(30, 24), new THREE.MeshStandardMaterial({ map: woodTex('#2a140b', 3), alphaMap: alpha, transparent: true, roughness: 0.55, envMapIntensity: 0.4 }));
    table.rotation.x = -Math.PI / 2;
    table.position.set(0.5, -0.01, 0.2);
    table.receiveShadow = true;
    this.scene.add(table);
  }

  static rrect(path, x0, z0, x1, z1, r) {
    path.moveTo(x0 + r, z0);
    path.lineTo(x1 - r, z0); path.quadraticCurveTo(x1, z0, x1, z0 + r);
    path.lineTo(x1, z1 - r); path.quadraticCurveTo(x1, z1, x1 - r, z1);
    path.lineTo(x0 + r, z1); path.quadraticCurveTo(x0, z1, x0, z1 - r);
    path.lineTo(x0, z0 + r); path.quadraticCurveTo(x0, z0, x0 + r, z0);
    return path;
  }
  /** 위에서 본 모양(x,z)을 높이 h 만큼 세운 판재 (윗모서리는 둥글게) */
  static slab(shape, h, bevel = 0.06) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(Math.PI / 2);
    g.translate(0, h - bevel, 0);
    return g;
  }
  static flatRing(outer, holes) {
    const shape = outer;
    shape.holes.push(...holes);
    const g = new THREE.ShapeGeometry(shape, 10);
    g.rotateX(Math.PI / 2);
    // ShapeGeometry 는 +z 쪽을 향하므로, 눕히면 아래를 본다 → 뒤집는다
    g.scale(1, -1, 1);
    return g;
  }

  buildTray() {
    const s = this.scene;
    const lacquer = new THREE.MeshPhysicalMaterial({ map: woodTex('#5a1d10'), roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18, envMapIntensity: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a24c, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.4, side: THREE.DoubleSide });
    this.lacquer = lacquer;
    this.gold = gold;
    const F = TRAY.frame;
    const outer = Board.rrect(new THREE.Shape(), TRAY.x0 - F, TRAY.z0 - F, TRAY.x1 + F, TRAY.z1 + F, 0.5);
    outer.holes.push(Board.rrect(new THREE.Path(), TRAY.x0, TRAY.z0, TRAY.x1, TRAY.z1, 0.22));
    const frame = new THREE.Mesh(Board.slab(outer, TRAY.wall), lacquer);
    frame.castShadow = frame.receiveShadow = true;
    s.add(frame);
    // 위쪽 금 상감선
    const line = new THREE.Mesh(Board.flatRing(
      Board.rrect(new THREE.Shape(), TRAY.x0 - F * 0.56, TRAY.z0 - F * 0.56, TRAY.x1 + F * 0.56, TRAY.z1 + F * 0.56, 0.4),
      [Board.rrect(new THREE.Path(), TRAY.x0 - F * 0.44, TRAY.z0 - F * 0.44, TRAY.x1 + F * 0.44, TRAY.z1 + F * 0.44, 0.34)],
    ), gold);
    line.position.y = TRAY.wall + 0.004;
    s.add(line);
    for (const [x, z] of [[TRAY.x0 - F / 2, TRAY.z0 - F / 2], [TRAY.x1 + F / 2, TRAY.z0 - F / 2], [TRAY.x0 - F / 2, TRAY.z1 + F / 2], [TRAY.x1 + F / 2, TRAY.z1 + F / 2]]) {
      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.08, 24), gold);
      stud.position.set(x, TRAY.wall + 0.04, z);
      stud.castShadow = true;
      s.add(stud);
    }
    const felt = new THREE.Mesh(
      new THREE.PlaneGeometry(TRAY.x1 - TRAY.x0, TRAY.z1 - TRAY.z0),
      new THREE.MeshPhysicalMaterial({ map: feltTex(), roughness: 0.92, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xff6a4a), envMapIntensity: 0.25 }),
    );
    felt.rotation.x = -Math.PI / 2;
    felt.position.set((TRAY.x0 + TRAY.x1) / 2, 0.002, (TRAY.z0 + TRAY.z1) / 2);
    felt.receiveShadow = true;
    s.add(felt);
  }

  buildRack() {
    const s = this.scene;
    const R = RACK;
    const hh = R.hole / 2;
    const shape = Board.rrect(new THREE.Shape(), -R.w / 2, R.z - R.d / 2, R.w / 2, R.z + R.d / 2, 0.35);
    for (const x of SLOT_X) shape.holes.push(Board.rrect(new THREE.Path(), x - hh, R.z - hh, x + hh, R.z + hh, 0.14));
    const body = new THREE.Mesh(Board.slab(shape, R.h, 0.05), this.lacquer);
    body.castShadow = body.receiveShadow = true;
    s.add(body);
    const dark = new THREE.MeshStandardMaterial({ color: 0x140705, roughness: 1 });
    for (const x of SLOT_X) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(R.hole, R.hole), dark);
      f.rotation.x = -Math.PI / 2;
      f.position.set(x, R.floor, R.z);
      f.receiveShadow = true;
      s.add(f);
      const ring = new THREE.Mesh(Board.flatRing(
        Board.rrect(new THREE.Shape(), x - hh - 0.08, R.z - hh - 0.08, x + hh + 0.08, R.z + hh + 0.08, 0.2),
        [Board.rrect(new THREE.Path(), x - hh, R.z - hh, x + hh, R.z + hh, 0.14)],
      ), this.gold);
      ring.position.y = R.h + 0.004;
      s.add(ring);
    }
  }

  buildDice() {
    const geo = new RoundedBoxGeometry(D, D, D, 5, 0.13);
    const pipGeo = new THREE.CircleGeometry(1, 28);
    const pipMat = new THREE.MeshPhysicalMaterial({ map: pipTex(false), roughness: 0.45, clearcoat: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    const redMat = new THREE.MeshPhysicalMaterial({ map: pipTex(true), roughness: 0.4, clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    const L = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]] };
    this.dice = [0, 1, 2, 3, 4].map(() => {
      const body = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xf4ead4, roughness: 0.3, clearcoat: 0.75, clearcoatRoughness: 0.12, envMapIntensity: 0.9, emissive: 0x000000 }));
      body.castShadow = true;
      body.receiveShadow = true;
      const g = new THREE.Group();
      g.add(body);
      g.userData.body = body;
      for (const v of [1, 2, 3, 4, 5, 6]) {
        const n = AXIS[v];
        const u = Math.abs(n.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
        const vv = new THREE.Vector3().crossVectors(n, u).normalize();
        const red = v === 1 || v === 4;
        const rad = v === 1 ? 0.17 : 0.088;
        for (const [a, b] of L[v]) {
          const pip = new THREE.Mesh(pipGeo, red ? redMat : pipMat);
          pip.scale.setScalar(rad);
          pip.position.copy(n).multiplyScalar(D / 2 + 0.0015).addScaledVector(u, a * 0.25).addScaledVector(vv, b * 0.25);
          pip.lookAt(pip.position.clone().add(n));
          g.add(pip);
        }
      }
      g.visible = false;
      this.scene.add(g);
      return g;
    });
  }

  buildCup() {
    const g = new THREE.Group();
    const prof = [[0, 0], [0.82, 0], [0.86, 0.06], [0.84, 0.3], [0.9, 1.2], [0.98, 2.05], [1.04, 2.14], [1.0, 2.22], [0.93, 2.16]];
    const leather = new THREE.MeshPhysicalMaterial({ map: canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#5b1a10'; c.fillRect(0, 0, w, h); speckle(c, w, h, 30); }), roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.8 });
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 48), leather);
    body.castShadow = true;
    g.add(body);
    g.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.78, 0.08), new THREE.Vector2(0.92, 2.14)], 48), new THREE.MeshStandardMaterial({ color: 0x120604, roughness: 1, side: THREE.BackSide })));
    for (const [y, r] of [[0.32, 0.86], [1.9, 0.98]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 12, 56), this.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.924, 0.886, 0.5, 48, 1, true), new THREE.MeshStandardMaterial({
      map: canvasTex(1024, 128, (c, w, h) => {
        c.fillStyle = '#5b1a10'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#d9a64e';
        c.font = '900 84px "Noto Serif KR", "Batang", serif';
        c.textBaseline = 'middle';
        const words = ['天', '下', '骰', '◆'];
        for (let i = 0; i < 12; i++) c.fillText(words[i % 4], i * 85 + 8, h / 2 + 4);
      }), roughness: 0.4, metalness: 0.2,
    }));
    band.position.y = 1.15;
    g.add(band);
    // 굴릴 수 있을 때 컵 밑에 켜지는 금빛 고리
    this.cupRing = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.1, 56), new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    this.cupRing.rotation.x = -Math.PI / 2;
    this.cupRing.position.y = 0.02;
    this.cupRing.visible = false;
    g.scale.set(CUP_S, CUP_H, CUP_S);
    this.cupTilt = new THREE.Group();
    this.cupTilt.add(g);
    this.cup = new THREE.Group();
    this.cup.add(this.cupTilt);
    this.scene.add(this.cupRing);
    this.scene.add(this.cup);
  }
  /** 마우스를 올린 주사위 위에 자물쇠(잠그기/풀기)를 띄운다 */
  hover(p) {
    if (!this.lock) {
      // 주사위를 둘러싼 둥근 네모 테두리 (바닥에 눕힌 금빛 띠)
      const sq = (w, r) => {
        const p = new THREE.Shape();
        const h = w / 2;
        p.moveTo(-h + r, -h); p.lineTo(h - r, -h); p.quadraticCurveTo(h, -h, h, -h + r);
        p.lineTo(h, h - r); p.quadraticCurveTo(h, h, h - r, h); p.lineTo(-h + r, h);
        p.quadraticCurveTo(-h, h, -h, h - r); p.lineTo(-h, -h + r); p.quadraticCurveTo(-h, -h, -h + r, -h);
        return p;
      };
      const shape = sq(1.55, 0.28);
      shape.holes.push(sq(1.3, 0.2));
      this.lock = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      this.lock.rotation.x = -Math.PI / 2;
      this.lock.renderOrder = 5;
      this.lock.visible = false;
      this.scene.add(this.lock);
    }
    let target = -1;
    if (this.canHold()) {
      this.ray.setFromCamera(p, this.camera);
      const hit = this.ray.intersectObjects(this.pickable(), true)[0];
      if (hit) {
        let o = hit.object;
        while (o && !this.dice.includes(o)) o = o.parent;
        const i = this.dice.indexOf(o);
        if (i >= 0 && (this.state[i] === 'tray' || this.state[i] === 'slot')) target = i;
      }
    }
    const was = this.lock.visible ? this.lockFor : -1;
    if (this.okOn && this.okBtn.visible) {
      this.ray.setFromCamera(p, this.camera);
      this.okHover = this.ray.intersectObject(this.okBtn, true).length > 0;
      if (this.okHover && target < 0) { this.renderer.domElement.style.cursor = 'pointer'; if (was >= 0) { this.lock.visible = false; this.dirty = true; } return; }
    } else this.okHover = false;
    if (target < 0) {
      if (was >= 0) { this.lock.visible = false; this.dirty = true; }
      this.renderer.domElement.style.cursor = this.canGrab() ? 'grab' : '';
      return;
    }
    this.renderer.domElement.style.cursor = 'pointer';
    this.lockFor = target;
    // 거치대에 꽂힌 것(풀기)은 흰빛, 판 위(잡기)는 금빛
    this.lock.material.color.set(this.state[target] === 'slot' ? 0xfff3dc : 0xffd27a);
    const dp = this.dice[target].position;
    this.lock.position.set(dp.x, this.state[target] === 'slot' ? RACK.h + 0.03 : 0.03, dp.z);
    this.lock.rotation.z = 0;
    this.lock.visible = true;
    this.dirty = true;
  }

  /** 컵이 제자리에 서 있을 때만 충돌체를 둔다 (그 안에 주사위가 있으면 두지 않는다) */
  placeCupBody() {
    if (!this.world || !this.cupBody) return;
    const p = this.cupHome;
    this.cupBody.position.set(p.x, p.y + 1.1 * CUP_H, p.z);
    const inside = this.bodies && this.bodies.some((b, i) => this.inWorld[i] && Math.hypot(b.position.x - p.x, b.position.z - p.z) < 1.0 * CUP_S + 0.75 && b.position.y > p.y - 0.6);
    if (!inside && !this.cupBodyOn) { this.world.addBody(this.cupBody); this.cupBodyOn = true; }
  }
  liftCupBody() { if (this.cupBodyOn) { this.world.removeBody(this.cupBody); this.cupBodyOn = false; } }

  /** 판 위에 떠 있는 3D 확정 패 */
  buildConfirm() {
    const g = new THREE.Group();
    const plaque = new THREE.Mesh(new RoundedBoxGeometry(3.1, 1.05, 0.28, 4, 0.12), new THREE.MeshStandardMaterial({ color: 0x7a1010, roughness: 0.32, metalness: 0.15, envMapIntensity: 0.9 }));
    const rim = new THREE.Mesh(new RoundedBoxGeometry(3.3, 1.25, 0.2, 4, 0.14), new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.28, metalness: 0.85 }));
    rim.position.z = -0.05;
    const tex = canvasTex(512, 170, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.font = '700 104px "Noto Serif KR", "Nanum Myeongjo", serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 8; c.shadowOffsetY = 4;
      const gr = c.createLinearGradient(0, 30, 0, 140); gr.addColorStop(0, '#fff1c4'); gr.addColorStop(1, '#e0aa48');
      c.fillStyle = gr;
      c.fillText('확 정', w / 2, h / 2 + 6);
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    label.position.z = 0.15;
    g.add(rim, plaque, label);
    plaque.castShadow = rim.castShadow = true;
    g.visible = false;
    g.scale.setScalar(0.001);
    this.scene.add(g);
    this.okBtn = g;
    this.okOn = false;
    this.okHover = false;
    this.onConfirm = () => {};
  }
  setConfirm(on) {
    if (on === this.okOn) return;
    this.okOn = on;
    // 확정은 화면 위 2D 버튼으로 (3D 패는 쓰지 않는다)
    if (this.onConfirmShow) { this.onConfirmShow(on); return; }
    const g = this.okBtn;
    const s0 = g.scale.x;
    if (on) g.visible = true;
    this.tween(on ? 320 : 200, (t) => {
      const e = on ? 1 - Math.pow(1 - t, 3) * Math.cos(t * 4) : t;
      g.scale.setScalar(Math.max(0.001, on ? s0 + (0.8 - s0) * e : s0 * (1 - e)));
    }).then(() => { if (!this.okOn) g.visible = false; });
  }
  /** 확정: 컵이 오른쪽에서 들어와 판 위 주사위를 쓸어 담는다 */
  /** 판 위 한 점의 화면 좌표 (캔버스 기준 px) */
  screenOf(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const c = this.renderer.domElement;
    return { x: (v.x + 1) / 2 * c.clientWidth, y: (1 - v.y) / 2 * c.clientHeight };
  }
  /** 확정 버튼을 놓을 자리: 판 안쪽 위 가운데 */
  confirmSpot() { return this.screenOf(0, 0, TRAY.z0 + 0.9); }
  /** 차례 표시를 놓을 자리: 판 윗테 바로 위 가운데 */
  turnSpot() { return this.screenOf(0, TRAY.wall, TRAY.z0 - TRAY.frame); }
  async sweep() {
    this.setConfirm(false);
    await this.cupInNow();
    const ids = [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'tray');
    ids.forEach((i) => this.removeBody(i));
    if (ids.length) await this.flyToCup(ids);
    this.placeCupBody();
  }

  setCupReady(on) {
    this.wantCup = on;
    this.updateCup();
  }
  /** 굴릴 수 있으면 컵을 들여오고, 아니면 잠시 뒤 화면 밖으로 */
  updateCup() {
    clearTimeout(this.cupT);
    if (this.cupBusy || this.drag) return;
    if (this.wantCup && !this.cupIn) this.slideCup(true);
    else if (!this.wantCup && this.cupIn) this.cupT = setTimeout(() => { if (!this.wantCup && !this.cupBusy && !this.drag) this.slideCup(false); }, 450);
  }
  slideCup(inn) {
    this.cupIn = inn;
    this.liftCupBody();
    const from = this.cup.position.clone();
    const to = inn ? this.cupHome : this.cupAway;
    const prev = this.cupMove || Promise.resolve();
    const mv = prev.then(() => this.tween(inn ? 420 : 360, (t) => {
      const e = ease(t);
      this.cup.position.lerpVectors(from, to, e);
      this.cup.position.y += Math.sin(t * Math.PI) * 0.6;
      this.cupTilt.rotation.z = (inn ? 1 - e : e) * (inn ? -0.25 : 0.25) * Math.sin(t * Math.PI);
      this.aimCup();
    })).then(() => { this.cup.position.copy(to); this.cupTilt.rotation.z = 0; this.aimCup(); if (this.cupMove === mv) this.cupMove = null; if (this.cupIn) this.placeCupBody(); });
    this.cupMove = mv;
    if (inn) this.sound('hold', 0.4);
    return mv;
  }
  async cupInNow() {
    clearTimeout(this.cupT);
    if (!this.cupIn) await this.slideCup(true);
    else if (this.cupMove) await this.cupMove;
  }
  /** 컵의 앞(+z 로컬)이 판 가운데를 보게 */
  aimCup() {
    const c = this.cup.position;
    this.cup.rotation.y = Math.atan2(0 - c.x, -0.2 - c.z);
    this.dirty = true;
  }

  buildPhysics() {
    const w = new CANNON.World({ gravity: new CANNON.Vec3(0, -38, 0) });
    w.allowSleep = true;
    w.solver.iterations = 16;
    const dieMat = new CANNON.Material('die');
    const floorMat = new CANNON.Material('floor');
    const wallMat = new CANNON.Material('wall');
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.26, restitution: 0.56 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { friction: 0.05, restitution: 0.8 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.1, restitution: 0.66 }));
    const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    this.floorBody = floor;
    this.spreadPending = new Set();   // 이번에 쏟은 주사위 중 아직 바닥에 안 닿은 것
    this.spreadQueue = [];
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    w.addBody(floor);
    const T = TRAY;
    const cx = (T.x0 + T.x1) / 2;
    const cz = (T.z0 + T.z1) / 2;
    const W = T.x1 - T.x0;
    const Dz = T.z1 - T.z0;
    for (const [hx, hz, x, z] of [[W / 2 + 1, 0.5, cx, T.z0 - 0.5], [W / 2 + 1, 0.5, cx, T.z1 + 0.5], [0.5, Dz / 2 + 1, T.x0 - 0.5, cz], [0.5, Dz / 2 + 1, T.x1 + 0.5, cz]]) {
      const b = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Box(new CANNON.Vec3(hx, 6, hz)) });
      b.position.set(x, 6, z);
      w.addBody(b);
    }
    const lid = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Box(new CANNON.Vec3(9, 0.3, 7)) });
    lid.position.set(0, 7, 0);
    w.addBody(lid);
    this.world = w;
    // 쉬고 있는 컵의 몸통 (튀어 오른 주사위가 뚫고 지나가지 않게)
    this.cupBody = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Cylinder(1.0 * CUP_S, 0.86 * CUP_S, 2.2 * CUP_H, 16) });
    this.cupBodyOn = false;
    this.bodies = this.dice.map((m, i) => {
      const b = new CANNON.Body({ mass: 1, material: dieMat, shape: new CANNON.Box(new CANNON.Vec3(D / 2, D / 2, D / 2)), linearDamping: 0.1, angularDamping: 0.1 });
      b.sleepSpeedLimit = 0.2;
      b.sleepTimeLimit = 0.2;
      let lastHit = 0;
      b.addEventListener('collide', (e) => {
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        const now = performance.now();
        if (v > 2.2 && now - lastHit > 70) { lastHit = now; this.sound('hit', Math.min(1, v / 14), i); }
        // 바닥에 처음 닿는 순간: 무리 가운데에서 밀어내는 힘을 한 번 준다 (스텝이 끝난 뒤에 적용)
        if (e.body === this.floorBody && this.spreadPending.has(i)) { this.spreadPending.delete(i); this.spreadQueue.push(i); }
      });
      return b;
    });
    this.inWorld = [false, false, false, false, false];
  }

  /** 바닥에 처음 닿은 주사위를 쏟아진 무리의 가운데에서 바깥으로 밀어낸다 */
  applySpread() {
    const live = this.spreadIds || [];
    if (!live.length) { this.spreadQueue.length = 0; return; }
    let cx = 0; let cz = 0;
    for (const j of live) { cx += this.bodies[j].position.x; cz += this.bodies[j].position.z; }
    cx /= live.length; cz /= live.length;
    for (const i of this.spreadQueue) {
      const b = this.bodies[i];
      let dx = b.position.x - cx; let dz = b.position.z - cz;
      let len = Math.hypot(dx, dz);
      if (len < 0.15) { const a = (i / 5) * Math.PI * 2 + 0.7; dx = Math.cos(a); dz = Math.sin(a); len = 1; }
      const push = 5.5;   // 순간 척력 세기
      b.velocity.x += (dx / len) * push;
      b.velocity.z += (dz / len) * push;
      b.velocity.y += 1.2;
    }
    this.spreadQueue.length = 0;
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

  topOf(q) {
    const up = UP.clone().applyQuaternion(new THREE.Quaternion().copy(q).invert());
    let best = 1;
    let dot = -2;
    for (const v of [1, 2, 3, 4, 5, 6]) {
      const d = up.dot(AXIS[v]);
      if (d > dot) { dot = d; best = v; }
    }
    return { v: best, flat: dot };
  }
  uprightQuat(v, yaw = 0) {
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

  mouth() { this.cup.updateMatrixWorld(true); return this.cupTilt.localToWorld(new THREE.Vector3(0, 2.2 * CUP_H, 0)); }

  /** 컵 안에 들어 있는 주사위를 정해진 자리에 (rattle 이면 살짝 흔들린 자리) */
  placeInCup(i, k, rattle = 0) {
    const m = this.dice[i];
    const [x, y, z] = CUP_SPOTS[k];
    // 반듯이 눕힌 채 방향만 돌린다 (마구 돌리면 옆 주사위와 겹친다)
    if (!this.cupYaw) this.cupYaw = [];
    if (this.cupYaw[i] === undefined || rattle) this.cupYaw[i] = (this.cupYaw[i] || rnd(0, 6.3)) + rnd(-0.4, 0.4) * (rattle ? 1 : 0);
    const r = Math.min(rattle, 0.08);
    m.position.set(x + rnd(-r, r), y + rnd(0, r * 1.5), z + rnd(-r, r));
    m.quaternion.copy(this.uprightQuat(this.values[i] || 1, this.cupYaw[i]));
    m.rotateX(rnd(-0.12, 0.12) * (rattle ? 1 : 0.5));
  }
  /** 흔드는 동안 컵 속 주사위가 달그락거린다 */
  rattleCup(amount = 0.12) {
    this.cupDice().forEach((i, k) => this.placeInCup(i, this.cupSpot[i] ?? k, amount));
  }
  /** 쏟는 동안 컵 속 주사위를 입구 쪽으로 (e: 0→1) */
  slideToMouth(e) {
    this.cupDice().forEach((i) => {
      const [x, y, z] = CUP_SPOTS[this.cupSpot[i] ?? 0];
      this.dice[i].position.set(x * (1 - 0.3 * e), y + (2.25 * CUP_H - 0.3 - y) * e * e, z * (1 - 0.3 * e));
    });
  }
  cupDice() { return [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'cup' && this.dice[i].parent === this.cupTilt); }
  /** 컵에서 꺼내 판(장면)으로 옮긴다 (세상 좌표는 그대로) */
  takeOut(i) {
    const m = this.dice[i];
    if (m.parent !== this.scene) this.scene.attach(m);
    m.scale.setScalar(1);
  }

  async gatherAll() {
    const shown = [0, 1, 2, 3, 4].filter((i) => this.state[i] !== 'cup');
    shown.forEach((i) => this.removeBody(i));
    if (shown.length) await this.flyToCup(shown);
    this.state = this.state.map(() => 'cup');
    this.slotOf = [-1, -1, -1, -1, -1];
    this.setGlow();
  }
  async flyToCup(ids) {
    await this.cupInNow();
    // 받는 동안은 컵을 똑바로, 흔들림 없이 (기운 컵으로 날아들면 벽을 뚫는 것처럼 보인다)
    this.catching = (this.catching || 0) + 1;
    this.cup.rotation.x = 0;
    this.cup.position.y = this.cupHome.y;
    this.cupTilt.rotation.set(0, 0, 0);
    ids.forEach((i) => { this.state[i] = 'flying'; this.takeOut(i); });
    this.cup.updateMatrixWorld(true);
    // 비어 있는 컵 자리를 차례로 준다
    const used = new Set(this.cupDice().map((i) => this.cupSpot[i]));
    const free = [0, 1, 2, 3, 4].filter((k) => !used.has(k));
    const jobs = ids.map((i, n) => {
      const k = free[n] ?? n;
      this.cupSpot[i] = k;
      const m = this.dice[i];
      const p0 = m.position.clone();
      const q0 = m.quaternion.clone();
      const [sx, , sz] = CUP_SPOTS[k];
      const top = this.cupTilt.localToWorld(new THREE.Vector3(sx, 2.25 * CUP_H + 1.8, sz));
      const end = this.cupTilt.localToWorld(new THREE.Vector3(...CUP_SPOTS[k]));
      if (!this.cupYaw) this.cupYaw = [];
      this.cupYaw[i] = rnd(0, 6.3);
      const q1 = this.uprightQuat(this.values[i] || 1, this.cupYaw[i]);
      // 먼저 높이 솟았다가 컵 입구 위에서 수직으로 (테두리를 넘어 들어간다)
      const ctrl = new THREE.Vector3(top.x, top.y + 1.2, top.z).lerp(p0, 0.35);
      ctrl.y = Math.max(ctrl.y, top.y + 0.8);
      return sleep(n * 35).then(() => this.tween(430, (t) => {
        // 1) 둥글게 날아올라 컵 입구 위로 (0~0.7) 2) 쏙 떨어져 들어간다 (0.7~1)
        if (t < 0.7) {
          const u = ease(t / 0.7);
          const a = new THREE.Vector3().lerpVectors(p0, ctrl, u);
          const b = new THREE.Vector3().lerpVectors(ctrl, top, u);
          m.position.lerpVectors(a, b, u);
        } else {
          const u = (t - 0.7) / 0.3;
          m.position.lerpVectors(top, end, u * u);
        }
        m.quaternion.slerpQuaternions(q0, q1, Math.min(1, t * 1.2));
        m.scale.setScalar(1 - (1 - DIE_IN_CUP) * Math.min(1, t * 1.4));
      })).then(() => {
        if (this.state[i] !== 'flying') return;
        this.cupTilt.attach(m);
        m.scale.setScalar(DIE_IN_CUP);
        this.placeInCup(i, k);
        this.state[i] = 'cup';
        this.sound('hit', 0.25);
      });
    });
    await Promise.all(jobs);
    this.catching--;
    this.updateCup();
  }

  /** flick 이 있으면 손으로 흔들어 던진 것(컵은 이미 들려 있다): 그 방향·세기로 쏟는다 */
  async throwDice(ids, flick = null, remote = null) {
    const onTray = ids.filter((i) => this.state[i] === 'tray');
    onTray.forEach((i) => this.removeBody(i));
    if (onTray.length) await this.flyToCup(onTray);
    while (this.state.some((x) => x === 'flying')) await sleep(30);
    await this.cupInNow();

    this.cupBusy = true;
    this.setCupReady(false);
    this.liftCupBody();
    this.cup.rotation.x = 0;
    const cup = this.cup;
    const tilt = this.cupTilt;
    const home = this.cupHome.clone();
    const T = TRAY;
    let power = 1;
    let drift = new THREE.Vector3();
    let toC = new THREE.Vector3(-1, 0, 0);
    if (flick) {
      // 손으로 흔들다 놓은 자리에서 쏟는다
      const sp = flick.length();
      power = THREE.MathUtils.clamp(0.75 + sp / 30, 0.8, 1.45);
      drift = flick.clone().setY(0);
      if (drift.lengthSq() > 0) drift.setLength(Math.min(sp, 14) * 0.18);
    } else {
      // 톡 눌렀으면 판 위로 옮겨 알아서 흔든다
      // 판 오른쪽 위에서 쏟는다
      const P = new THREE.Vector3(TRAY.x1 - 1.5, CUP_FLOAT + 0.5, rnd(-0.9, 0.3));
      const A = cup.position.clone();
      this.sound('shake');
      await this.tween(260, (t) => { const e = ease(t); cup.position.lerpVectors(A, P, e); cup.position.y += Math.sin(t * Math.PI) * 0.5; });
      const base = cup.position.clone();
      await this.tween(650, (t) => {
        const a = Math.sin(t * Math.PI * 10);
        tilt.rotation.x = a * 0.2;
        tilt.rotation.z = Math.cos(t * Math.PI * 8) * 0.14;
        cup.position.set(base.x + a * 0.18, base.y + Math.abs(a) * 0.25, base.z + Math.cos(t * Math.PI * 9) * 0.1);
        if (Math.random() < 0.5) this.rattleCup(0.1);
      });
    }
    // 살짝 들어 올렸다가 거꾸로 엎는다 (입구가 아래로)
    this.sound('throw');
    {
      const A = cup.position.clone();
      const r0x = tilt.rotation.x;
      const r0z = tilt.rotation.z;
      // 화면 밖 오른쪽에서 왼쪽으로 휙 휘두르며 135도까지 뒤집어 탁 튕겨 낸다
      toC.set(-1, 0, 0);
      const zz = THREE.MathUtils.clamp(A.z, T.z0 + 1.6, T.z1 - 1.6);
      const S0 = new THREE.Vector3(T.x1 + 2.6, CUP_FLOAT + 2.0, zz);   // 오른쪽 바깥, 위
      const E = new THREE.Vector3(T.x1 + 0.4, CUP_FLOAT + 2.5, zz);    // 판 오른쪽 끝 위
      const y0 = cup.rotation.y;
      const ry = Math.atan2(toC.x, toC.z);
      const ang = Math.PI * 0.75;
      // 뒤로 젖히며 오른쪽 바깥으로 빼 둔다 (반동 준비)
      await this.tween(170, (t) => {
        const e = ease(t);
        cup.position.lerpVectors(A, S0, e);
        cup.rotation.y = y0 + (ry - y0) * e;
        tilt.rotation.x = r0x * (1 - e) - 0.35 * e;
        tilt.rotation.z = r0z * (1 - e);
      });
      // 탁: 빠르게 왼쪽으로 휘두르며 뒤집는다
      await this.tween(150, (t) => {
        const e = t * t * (3 - 2 * t);
        cup.position.lerpVectors(S0, E, e);
        tilt.rotation.x = -0.35 + (ang + 0.35) * e;
        this.slideToMouth(e);
      });
    }
    const m = this.mouth();
    const init = [];
    ids.forEach((i) => this.takeOut(i));
    // 입구 바로 아래에 겹치지 않는 자리 (아래 셋, 위 둘)
    // [쏟는 방향으로, 위로, 옆으로]
    const OFF = [[0.2, 0, -0.65], [0.2, 0, 0.65], [1.3, 0, 0], [0.75, 1.1, -0.6], [0.75, 1.1, 0.6]];
    const side = new THREE.Vector3(-toC.z, 0, toC.x);
    ids.forEach((i, k) => {
      const b = this.bodies[i];
      if (remote) {
        const s0 = remote.init[k];
        b.position.set(...s0.p); b.quaternion.set(...s0.q); b.velocity.set(...s0.v); b.angularVelocity.set(...s0.w);
        this.state[i] = 'tray';
        return;
      }
      const [oa, oy, os] = OFF[k % 5];
      const px = THREE.MathUtils.clamp(m.x + toC.x * oa + side.x * os, T.x0 + 0.7, T.x1 - 0.7);
      const pz = THREE.MathUtils.clamp(m.z + toC.z * oa + side.z * os, T.z0 + 0.7, T.z1 - 0.7);
      b.position.set(px, Math.max(1.4, m.y - 0.4) + oy, pz);
      b.quaternion.setFromEuler(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3));
      // 위쪽에서 쏟아 앞(아래쪽)으로 구른다
      // 45도로 판 쪽을 향해
      const sp = rnd(13.5, 17) * power;   // 힘 있게 쏟아져 찰지게 부딪히도록
      const sw = rnd(-4.2, 4.2);   // 옆으로 넓게 퍼지도록
      b.velocity.set(toC.x * sp + side.x * sw, -sp * rnd(0.45, 0.7), toC.z * sp + side.z * sw);   // 옆으로 탁 튕겨 나간다
      b.angularVelocity.set(rnd(-26, 26) * power, rnd(-26, 26) * power, rnd(-26, 26) * power);
      this.state[i] = 'tray';
      init.push({ p: [b.position.x, b.position.y, b.position.z], q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], v: [b.velocity.x, b.velocity.y, b.velocity.z], w: [b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z] });
    });
    if (!remote) this.onSpawn(ids, init);
    this.spreadIds = ids.slice();
    this.spreadPending = new Set(ids);
    this.spreadQueue = [];
    // 입구에서 떨어져 나오는 자리까지 아주 짧게 이어 준다
    {
      const from = ids.map((i) => this.dice[i].position.clone());
      const fromQ = ids.map((i) => this.dice[i].quaternion.clone());
      const to = ids.map((i) => new THREE.Vector3(this.bodies[i].position.x, this.bodies[i].position.y, this.bodies[i].position.z));
      const toQ = ids.map((i) => new THREE.Quaternion(this.bodies[i].quaternion.x, this.bodies[i].quaternion.y, this.bodies[i].quaternion.z, this.bodies[i].quaternion.w));
      await this.tween(100, (t) => {
        ids.forEach((i, k) => {
          this.dice[i].position.lerpVectors(from[k], to[k], t);
          this.dice[i].quaternion.slerpQuaternions(fromQ[k], toQ[k], t);
          this.dice[i].scale.setScalar(DIE_IN_CUP + (1 - DIE_IN_CUP) * t);
        });
      });
    }
    ids.forEach((i) => { this.bodies[i].wakeUp(); this.addBody(i); this.dice[i].visible = true; this.dice[i].scale.setScalar(1); });
    this.syncFromPhysics();
    this.simulating = true;
    // 컵은 위로 올라가며 바로 세워 제자리(모서리 위)로 돌아간다
    const startP = cup.position.clone();
    // 쏟고 나면 컵은 바로 세우며 오른쪽으로 자연스럽게 빠진다
    const away = this.cupAway.clone();
    // 기운 채로 천천히 들어 올리며 오른쪽으로 빠진다 (135도 → 90도 정도까지만 세운다)
    const rx0 = tilt.rotation.x;
    const rxEnd = Math.PI / 2;
    const back = this.tween(1100, (t) => {
      const e = ease(t);
      tilt.rotation.x = rx0 + (rxEnd - rx0) * e;
      tilt.rotation.z = 0;
      const up = ease(Math.min(1, t / 0.6));                  // 먼저 위로
      const side = t < 0.25 ? 0 : ease((t - 0.25) / 0.75);   // 조금 뒤에 옆으로
      cup.position.set(
        startP.x + (away.x - startP.x) * side,
        startP.y + 2.2 * up,
        startP.z + (away.z - startP.z) * side);
    }).then(() => { tilt.rotation.set(0, 0, 0); cup.position.copy(this.cupAway); this.aimCup(); });
    this.cupIn = false;
    await this.settle(ids);
    await back;
    this.cupBusy = false;
    this.updateCup();
    this.simulating = false;
    if (remote) {
      // 상대 기기에서 멈춘 자세 그대로 맞춘다 (물리는 기기마다 조금씩 다를 수 있으니)
      const fin = await remote.final;
      await this.tween(200, (t) => {
        ids.forEach((i, k) => {
          const f = fin[k];
          this.dice[i].position.lerp(new THREE.Vector3(...f.p), t);
          this.dice[i].quaternion.slerp(new THREE.Quaternion(...f.q), t);
        });
      });
      ids.forEach((i, k) => {
        const f = fin[k];
        const b = this.bodies[i];
        b.position.set(...f.p); b.quaternion.set(...f.q); b.velocity.setZero(); b.angularVelocity.setZero(); b.sleep();
        this.values[i] = f.v;
      });
      this.syncFromPhysics();
      await sleep(300);
      await this.lineUp();
      return this.values.slice();
    }
    ids.forEach((i) => { this.values[i] = this.topOf(this.dice[i].quaternion).v; });
    // 줄 세우기 전, 떨어진 그대로의 자세를 상대에게 보낸다 (상대 화면도 같은 눈으로 멈춘 뒤 줄 선다)
    if (this.onSettled) this.onSettled(ids, this.finalOf(ids));
    // 어디에 떨어졌는지 잠깐 보여 준 뒤 한 줄로 늘어놓는다
    await sleep(380);
    await this.lineUp();
    return this.values.slice();
  }

  /** 판 위 주사위를 가운데 한 줄로 반듯하게 (눈이 위로) */
  rowSpot(i) {
    const row = [0, 1, 2, 3, 4].filter((j) => this.state[j] === 'tray').sort((a, b) => this.dice[a].position.x - this.dice[b].position.x);
    const k = row.indexOf(i);
    return new THREE.Vector3((k - (row.length - 1) / 2) * 1.45 - 0.35, D / 2, 0.85);
  }
  async lineUp() {
    const row = [0, 1, 2, 3, 4].filter((j) => this.state[j] === 'tray');
    row.forEach((i) => { this.rowPos[i] = this.rowSpot(i); });
    // 낮게 미끄러지듯 (서로 위로 넘지 않게)
    await Promise.all(row.map((i) => this.hop(i, this.rowPos[i], this.uprightQuat(this.values[i]), 340, 0.25)));
    for (const i of row) {
      const m = this.dice[i];
      const b = this.bodies[i];
      b.position.set(m.position.x, m.position.y, m.position.z);
      b.quaternion.set(m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w);
      b.velocity.setZero(); b.angularVelocity.setZero();
      b.sleep();
    }
  }

  async settle(ids) {
    let t0 = performance.now();
    let kicks = 0;
    const T0 = performance.now();
    for (;;) {
      await sleep(60);
      // 처음엔 힘껏 튀다가, 1.3초쯤부터는 빨리 잦아들게 (탄성이 커도 오래 끌지 않게)
      const el = performance.now() - T0;
      const damp = el < 1100 ? 0.1 : Math.min(0.8, 0.1 + (el - 1100) / 1200);
      for (const i of ids) { this.bodies[i].linearDamping = damp; this.bodies[i].angularDamping = damp; }
      const moving = ids.some((i) => {
        const b = this.bodies[i];
        return b.sleepState !== CANNON.Body.SLEEPING && (b.velocity.lengthSquared() > 0.03 || b.angularVelocity.lengthSquared() > 0.08);
      });
      // 오래 구르면(3.5초) 그냥 멈춘다 — 아래에서 반듯이 세우고 떼어 놓는다
      if (moving && performance.now() - t0 < (kicks ? 1800 : 3000)) continue;
      // 비스듬히 섰거나 다른 주사위 위에 올라탄 것은 두 번까지만 다시 친다
      const cocked = ids.filter((i) => this.topOf(this.bodies[i].quaternion).flat < 0.97 || this.bodies[i].position.y > 0.72);
      if (!cocked.length || kicks >= 1) break;
      kicks++;
      t0 = performance.now();
      for (const i of cocked) {
        const b = this.bodies[i];
        b.wakeUp();
        b.velocity.set(rnd(-1.5, 1.5), 5, rnd(-1.5, 1.5));
        b.angularVelocity.set(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8));
      }
    }
    for (const i of ids) {
      const b = this.bodies[i];
      const cur = new THREE.Quaternion().copy(b.quaternion);
      const { v } = this.topOf(cur);
      let best = null;
      for (let k = 0; k < 72; k++) {
        const q = this.uprightQuat(v, (k * Math.PI) / 36);
        if (!best || Math.abs(q.dot(cur)) > Math.abs(best.dot(cur))) best = q;
      }
      b.quaternion.set(best.x, best.y, best.z, best.w);
      b.position.y = D / 2;
      b.velocity.setZero(); b.angularVelocity.setZero();
      b.linearDamping = 0.1; b.angularDamping = 0.1;
      b.sleep();
    }
    this.separate(ids);
    this.syncFromPhysics();
    this.dirty = true;
  }

  /** 판 위 주사위끼리 파고든 것을 떼어 놓는다 (중심 간격 1.5 이상) */
  separate(ids) {
    const T = TRAY;
    for (let it = 0; it < 40; it++) {
      let moved = false;
      for (let a = 0; a < ids.length; a++) for (let c = a + 1; c < ids.length; c++) {
        const p = this.bodies[ids[a]].position;
        const q = this.bodies[ids[c]].position;
        let dx = q.x - p.x; let dz = q.z - p.z;
        let d = Math.hypot(dx, dz);
        if (d >= 1.5) continue;
        if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
        const push = (1.5 - d) / 2 + 0.01;
        p.x -= (dx / d) * push; p.z -= (dz / d) * push;
        q.x += (dx / d) * push; q.z += (dz / d) * push;
        moved = true;
      }
      for (const i of ids) {
        const p = this.bodies[i].position;
        p.x = THREE.MathUtils.clamp(p.x, T.x0 + 0.75, T.x1 - 0.75);
        p.z = THREE.MathUtils.clamp(p.z, T.z0 + 0.75, T.z1 - 0.75);
      }
      if (!moved) break;
    }
  }
  async hop(i, p1, q1, ms = 320, h = 1.6) {
    this.hopping[i] = (this.hopping[i] || 0) + 1;
    try { await this.hop0(i, p1, q1, ms, h); } finally { this.hopping[i]--; }
  }
  async hop0(i, p1, q1, ms, h) {
    const m = this.dice[i];
    const p0 = m.position.clone();
    const q0 = m.quaternion.clone();
    await this.tween(ms, (t) => {
      const e = ease(t);
      m.position.lerpVectors(p0, p1, e);
      m.position.y += Math.sin(t * Math.PI) * h;
      m.quaternion.slerpQuaternions(q0, q1, e);
    });
  }

  /* ───── 손으로 컵 흔들어 던지기 ───── */
  startDrag(p, id) {
    this.cupBusy = true;
    this.liftCupBody();
    this.cup.rotation.x = 0;
    this.setCupReady(false);
    const ids = [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'tray');
    ids.forEach((i) => this.removeBody(i));
    if (ids.length) this.flyToCup(ids);
    this.drag = { id, samples: [{ p: p.clone(), t: performance.now() }], start: p.clone(), moved: 0, lastRattle: 0, lastV: new THREE.Vector3() };
    this.tweens++;            // 잡고 있는 동안 계속 그린다
    this.moveDrag(p);
  }
  moveDrag(p) {
    const d = this.drag;
    const now = performance.now();
    // 손을 그대로 따라 자유롭게 흔든다 (벽·주사위보다 높이, 화면 밖으로 멀리 나가지만 않게)
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(p.x, TRAY.x0 - 3, TRAY.x1 + 3),
      CUP_FLOAT + 0.9,
      THREE.MathUtils.clamp(p.z, TRAY.z0 - 2, TRAY.z1 + 2));
    const prev = d.samples[d.samples.length - 1];
    const dt = Math.max(1, now - prev.t) / 1000;
    const v = target.clone().sub(prev.p).divideScalar(dt);
    d.samples.push({ p: target.clone(), t: now });
    d.moved = Math.max(d.moved, Math.hypot(p.x - d.start.x, p.z - d.start.z));
    while (d.samples.length > 2 && now - d.samples[0].t > 120) d.samples.shift();
    this.cup.position.copy(target);
    // 움직이는 방향으로 기울고, 갑자기 방향이 바뀌면 달그락
    this.cupTilt.rotation.x = THREE.MathUtils.clamp(-v.z * 0.03, -0.5, 0.5);
    this.cupTilt.rotation.z = THREE.MathUtils.clamp(v.x * 0.03, -0.5, 0.5);
    this.cup.rotation.y = 0;
    const jerk = v.clone().sub(d.lastV).length();
    if (jerk > 9 && now - d.lastRattle > 55) { d.lastRattle = now; this.sound('rattle', Math.min(1, jerk / 40)); this.rattleCup(Math.min(0.14, jerk / 300)); }
    d.lastV.copy(v);
    d.shake = (d.shake || 0) + Math.min(jerk, 60) * dt;   // 얼마나 흔들었나
    d.peak = Math.max(d.peak || 0, v.length());
    this.dirty = true;
  }
  endDrag() {
    const d = this.drag;
    this.drag = null;
    this.tweens--;
    // 거의 움직이지 않고 놓았으면(톡 누르기) 알아서 흔들어 던진다
    if (d.moved < 0.8) { this.cupBusy = false; this.cupTilt.rotation.set(0, 0, 0); this.cup.position.copy(this.cupHome); this.aimCup(); this.onThrow(null); return; }
    // 흔든 만큼 세게 쏟는다 (방향은 늘 판 가운데)
    const pw = Math.min(20, (d.peak || 0) * 0.5 + (d.shake || 0) * 0.8);
    const last = d.lastV.clone(); last.y = 0;
    this.onThrow(last.lengthSq() > 0.01 ? last.setLength(Math.max(pw, 0.5)) : new THREE.Vector3(pw, 0, 0.001));
  }

  /** 판의 주사위를 거치대 홈에 꽂는다 */
  async hold(i) {
    if (this.state[i] !== 'tray') return;
    const slot = [0, 1, 2, 3, 4].find((s) => !this.slotOf.includes(s));
    this.slotOf[i] = slot;
    this.state[i] = 'slot';
    this.removeBody(i);
    this.sound('hold');
    // 남은 주사위는 제자리에 그대로 둔다 (자리가 바뀌면 다음 클릭이 엉뚱한 주사위를 잡는다)
    await this.hop(i, new THREE.Vector3(SLOT_X[slot], RACK.floor + D / 2, RACK.z), this.uprightQuat(this.values[i]), 260, 1.2);
    this.sound('hit', 0.35);
    this.setGlow();
  }
  /** 남은 주사위를 모두 거치대에 (마지막 굴림 뒤) */
  async holdAll() {
    const ids = [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'tray');
    this.holdingAll = true;
    for (const i of ids) { this.hold(i); await sleep(90); }
    await sleep(340);
    this.holdingAll = false;
  }
  async unhold(i) {
    if (this.state[i] !== 'slot') return;
    this.slotOf[i] = -1;
    this.state[i] = 'tray';
    this.sound('hold');
    this.setGlow();
    // 원래 줄 자리로 돌아가되, 다른 주사위가 차지했으면 가장 가까운 빈 줄 자리로
    const p1 = this.freeRowSpot(i);
    this.rowPos[i] = p1.clone();
    const q1 = this.uprightQuat(this.values[i]);
    await this.hop(i, p1, q1, 260, 1.2);
    const b = this.bodies[i];
    b.position.set(p1.x, p1.y, p1.z);
    b.quaternion.set(q1.x, q1.y, q1.z, q1.w);
    b.velocity.setZero(); b.angularVelocity.setZero();
    this.addBody(i);
    b.sleep();
  }
  freeRowSpot(i) {
    const want = this.rowPos[i] || this.rowSpot(i);
    const taken = [0, 1, 2, 3, 4].filter((j) => j !== i && this.state[j] === 'tray')
      .map((j) => this.rowPos[j] || this.dice[j].position);
    const cands = [0, 1, 2, 3, 4].map((k) => new THREE.Vector3((k - 2) * 1.45 - 0.35, D / 2, 0.85));
    cands.unshift(new THREE.Vector3(want.x, D / 2, want.z));
    const free = cands.filter((c) => taken.every((p) => Math.hypot(p.x - c.x, p.z - c.z) > 1.35));
    if (!free.length) { const f = this.freeSpot(i); return new THREE.Vector3(f.x, D / 2, f.z); }
    free.sort((a, b) => a.distanceTo(want) - b.distanceTo(want));
    return free[0];
  }
  freeSpot(self) {
    for (let k = 0; k < 80; k++) {
      const x = rnd(TRAY.x0 + 0.9, TRAY.x1 - 0.9);
      const z = rnd(TRAY.z0 + 0.9, TRAY.z1 - 0.9);
      if (this.dice.every((m, j) => j === self || this.state[j] !== 'tray' || Math.hypot(m.position.x - x, m.position.z - z) > 1.5)) return { x, z };
    }
    return { x: 0, z: 0 };
  }
  /** 멈춘 주사위들의 자세 (온라인으로 보낼 것) */
  finalOf(ids) {
    return ids.map((i) => {
      const m = this.dice[i];
      return { p: [m.position.x, m.position.y, m.position.z], q: [m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w], v: this.values[i] };
    });
  }
  setGlow() {
    this.dice.forEach((m, i) => m.userData.body.material.emissive.setHex(this.state[i] === 'slot' ? 0x2a1c00 : 0x000000));
    this.dirty = true;
  }
}
