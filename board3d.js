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

    this.ray = new THREE.Raycaster();
    this.canGrab = () => false;
    this.onSpawn = () => {};      // 게임이 정한다: 지금 컵을 잡아 던질 수 있는지
    this.onThrow = () => {};
    const ndc = (e) => {
      const rect = r.domElement.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    };
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.0);
    const onPlane = (e) => {
      this.ray.setFromCamera(ndc(e), this.camera);
      const p = new THREE.Vector3();
      return this.ray.ray.intersectPlane(plane, p) ? p : null;
    };
    r.domElement.addEventListener('pointerdown', (e) => {
      this.ray.setFromCamera(ndc(e), this.camera);
      const hit = this.ray.intersectObjects(this.dice.filter((m) => m.visible), true)[0];
      if (hit && !this.drag) {
        let o = hit.object;
        while (o && !this.dice.includes(o)) o = o.parent;
        if (o && this.state[this.dice.indexOf(o)] !== 'cup') { this.onDieClick(this.dice.indexOf(o)); return; }
      }
      // 그 밖의 곳(특히 컵)을 누르면 컵을 집어 든다
      if (!this.canGrab() || this.drag) return;
      const p = onPlane(e);
      if (!p) return;
      try { r.domElement.setPointerCapture(e.pointerId); } catch (err) { /* 합성 이벤트 */ }
      this.startDrag(p, e.pointerId);
    });
    r.domElement.addEventListener('pointermove', (e) => {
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

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.simulating) {
        this.world.step(1 / 90, dt * 1.15, 6);
        this.syncFromPhysics();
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
    // 판 위에 겹친 라운드·차례 칸 높이만큼 위를 비운다 (가로로 넓으면 컵 옆이라 덜 비운다)
    this.insetTop = wide ? Math.min(40, h * 0.08) : Math.min(66, h * 0.15);
    this.cupHome.set(wide ? 6.4 : 3.2, 0, wide ? -1.2 : -4.6);
    if (!this.cupBusy) { this.cup.position.copy(this.cupHome); this.aimCup(); }

    const cam = this.camera;
    cam.aspect = aspect;
    cam.clearViewOffset();
    const elev = THREE.MathUtils.degToRad(wide ? 55 : 63);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const pts = [];
    for (const x of [TRAY.x0 - TRAY.frame, TRAY.x1 + TRAY.frame]) {
      for (const z of [TRAY.z0 - TRAY.frame, RACK.z + RACK.d / 2]) for (const y of [0, TRAY.wall]) pts.push(new THREE.Vector3(x, y, z));
    }
    const cp = this.cupHome;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push(new THREE.Vector3(cp.x + dx, 2.3, cp.z + dz), new THREE.Vector3(cp.x + dx, 0, cp.z + dz));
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
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.955, 0.915, 0.5, 48, 1, true), new THREE.MeshStandardMaterial({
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
    this.cupTilt = new THREE.Group();
    this.cupTilt.add(g);
    this.cup = new THREE.Group();
    this.cup.add(this.cupTilt);
    this.scene.add(this.cup);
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
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.32, restitution: 0.3 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { friction: 0.08, restitution: 0.5 }));
    w.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.15, restitution: 0.4 }));
    const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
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
    this.bodies = this.dice.map((m, i) => {
      const b = new CANNON.Body({ mass: 1, material: dieMat, shape: new CANNON.Box(new CANNON.Vec3(D / 2, D / 2, D / 2)), linearDamping: 0.1, angularDamping: 0.1 });
      b.sleepSpeedLimit = 0.2;
      b.sleepTimeLimit = 0.2;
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

  mouth() { this.cup.updateMatrixWorld(true); return this.cupTilt.localToWorld(new THREE.Vector3(0, 2.2, 0)); }

  async gatherAll() {
    const shown = this.dice.map((m, i) => (m.visible ? i : -1)).filter((i) => i >= 0);
    shown.forEach((i) => this.removeBody(i));
    if (shown.length) await this.flyToCup(shown);
    this.state = this.state.map(() => 'cup');
    this.slotOf = [-1, -1, -1, -1, -1];
    this.setGlow();
  }
  async flyToCup(ids) {
    ids.forEach((i) => { this.state[i] = 'flying'; });
    const to = this.mouth();
    const from = ids.map((i) => this.dice[i].position.clone());
    await this.tween(340, (t) => {
      const e = ease(t);
      ids.forEach((i, k) => {
        this.dice[i].position.lerpVectors(from[k], to, e);
        this.dice[i].position.y += Math.sin(t * Math.PI) * 1.5;
        this.dice[i].scale.setScalar(1 - 0.55 * e);
      });
    });
    ids.forEach((i) => { if (this.state[i] === 'flying') { this.dice[i].visible = false; this.dice[i].scale.setScalar(1); this.state[i] = 'cup'; } });
    this.sound('hold');
  }

  /** flick 이 있으면 손으로 흔들어 던진 것(컵은 이미 들려 있다): 그 방향·세기로 쏟는다 */
  async throwDice(ids, flick = null, remote = null) {
    const onTray = ids.filter((i) => this.state[i] === 'tray');
    onTray.forEach((i) => this.removeBody(i));
    if (onTray.length) await this.flyToCup(onTray);
    while (this.state.some((x) => x === 'flying')) await sleep(30);

    this.cupBusy = true;
    const cup = this.cup;
    const tilt = this.cupTilt;
    const home = this.cupHome.clone();
    const center = new THREE.Vector3(0, 0, -0.2);
    let toC;
    let power = 1;
    if (flick) {
      const sp = flick.length();
      const fromCup = new THREE.Vector3(center.x - cup.position.x, 0, center.z - cup.position.z).normalize();
      // 너무 약하게 놓으면 판 쪽으로, 세게 휘두르면 그 방향으로
      toC = sp > 4 ? flick.clone().normalize().lerp(fromCup, 0.35).normalize() : fromCup;
      power = THREE.MathUtils.clamp(sp / 14, 0.75, 1.6);
      const ry = Math.atan2(toC.x, toC.z);
      const r0x = tilt.rotation.x;
      const r0z = tilt.rotation.z;
      const y0 = cup.rotation.y;
      this.sound('throw');
      await this.tween(150, (t) => {
        const e = ease(t);
        cup.rotation.y = y0 + (ry - y0) * e;
        tilt.rotation.z = r0z * (1 - e);
        tilt.rotation.x = r0x + (1.9 - r0x) * e;
      });
    } else {
      toC = new THREE.Vector3(center.x - home.x, 0, center.z - home.z).normalize();
      this.sound('shake');
      await this.tween(240, (t) => { const e = ease(t); cup.position.copy(home).addScaledVector(toC, e * 0.8); cup.position.y = e * 1.8; });
      const base = cup.position.clone();
      await this.tween(700, (t) => {
        const a = Math.sin(t * Math.PI * 10);
        tilt.rotation.x = a * 0.2;
        tilt.rotation.z = Math.cos(t * Math.PI * 8) * 0.12;
        cup.position.copy(base).addScaledVector(toC, a * 0.16);
        cup.position.y = base.y + Math.abs(a) * 0.25;
      });
      tilt.rotation.z = 0;
      this.sound('throw');
      await this.tween(190, (t) => { tilt.rotation.x = ease(t) * 1.9; cup.position.y = base.y + ease(t) * 0.6; });
    }
    const m = this.mouth();
    const T = TRAY;
    const init = [];
    ids.forEach((i, k) => {
      const b = this.bodies[i];
      if (remote) {
        const s0 = remote.init[k];
        b.position.set(...s0.p); b.quaternion.set(...s0.q); b.velocity.set(...s0.v); b.angularVelocity.set(...s0.w);
        b.wakeUp(); this.addBody(i); this.dice[i].visible = true; this.dice[i].scale.setScalar(1); this.state[i] = 'tray';
        return;
      }
      const px = THREE.MathUtils.clamp(m.x + toC.x * 0.8 + rnd(-0.5, 0.5), T.x0 + 0.7, T.x1 - 0.7);
      const pz = THREE.MathUtils.clamp(m.z + toC.z * 0.8 + rnd(-0.5, 0.5), T.z0 + 0.7, T.z1 - 0.7);
      b.position.set(px + (k - 2) * 0.12, 2.4 + k * 0.35, pz);
      b.quaternion.setFromEuler(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3));
      const sp = rnd(8, 12) * power;
      b.velocity.set(toC.x * sp + rnd(-2, 2), rnd(-2, 1), toC.z * sp + rnd(-2, 2));
      b.angularVelocity.set(rnd(-20, 20) * power, rnd(-20, 20) * power, rnd(-20, 20) * power);
      b.wakeUp();
      this.addBody(i);
      this.dice[i].visible = true;
      this.dice[i].scale.setScalar(1);
      this.state[i] = 'tray';
      init.push({ p: [b.position.x, b.position.y, b.position.z], q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], v: [b.velocity.x, b.velocity.y, b.velocity.z], w: [b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z] });
    });
    if (!remote) this.onSpawn(ids, init);
    this.syncFromPhysics();
    this.simulating = true;
    const startP = cup.position.clone();
    const ry0 = cup.rotation.y;
    const ryHome = Math.atan2(0 - home.x, -0.2 - home.z);
    const back = this.tween(450, (t) => {
      const e = ease(t);
      tilt.rotation.x = 1.9 * (1 - e);
      cup.rotation.y = ry0 + (ryHome - ry0) * e;
      cup.position.lerpVectors(startP, home, e);
    }).then(() => { this.cupBusy = false; cup.position.copy(this.cupHome); this.aimCup(); });
    await this.settle(ids);
    await back;
    this.simulating = false;
    if (remote) {
      // 상대 기기에서 멈춘 자세 그대로 맞춘다 (물리는 기기마다 조금씩 다를 수 있으니)
      const fin = await remote.final;
      await this.tween(260, (t) => {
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
      return this.values.slice();
    }
    ids.forEach((i) => { this.values[i] = this.topOf(this.dice[i].quaternion).v; });
    return this.values.slice();
  }

  async settle(ids) {
    const t0 = performance.now();
    for (;;) {
      await sleep(60);
      const moving = ids.some((i) => {
        const b = this.bodies[i];
        return b.sleepState !== CANNON.Body.SLEEPING && (b.velocity.lengthSquared() > 0.03 || b.angularVelocity.lengthSquared() > 0.08);
      });
      if (moving && performance.now() - t0 < 5000) continue;
      // 비스듬히 섰거나 다른 주사위 위에 올라탄 것은 다시 친다
      const cocked = ids.filter((i) => this.topOf(this.bodies[i].quaternion).flat < 0.97 || this.bodies[i].position.y > 0.72);
      if (!cocked.length || performance.now() - t0 > 8000) break;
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
      b.sleep();
    }
    this.syncFromPhysics();
    this.dirty = true;
  }

  async hop(i, p1, q1, ms = 320, h = 1.6) {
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
    const ids = [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'tray');
    ids.forEach((i) => this.removeBody(i));
    if (ids.length) this.flyToCup(ids);
    this.drag = { id, samples: [{ p: p.clone(), t: performance.now() }], cur: this.cup.position.clone(), lastRattle: 0, lastV: new THREE.Vector3() };
    this.tweens++;            // 잡고 있는 동안 계속 그린다
    this.moveDrag(p);
  }
  moveDrag(p) {
    const d = this.drag;
    const now = performance.now();
    const target = new THREE.Vector3(THREE.MathUtils.clamp(p.x, -7, 7.5), 1.9, THREE.MathUtils.clamp(p.z, -5.5, 4));
    const prev = d.samples[d.samples.length - 1];
    const dt = Math.max(1, now - prev.t) / 1000;
    const v = target.clone().sub(prev.p).divideScalar(dt);
    d.samples.push({ p: target.clone(), t: now });
    while (d.samples.length > 2 && now - d.samples[0].t > 120) d.samples.shift();
    this.cup.position.copy(target);
    // 움직이는 방향으로 기울고, 갑자기 방향이 바뀌면 달그락
    this.cupTilt.rotation.x = THREE.MathUtils.clamp(-v.z * 0.03, -0.45, 0.45);
    this.cupTilt.rotation.z = THREE.MathUtils.clamp(v.x * 0.03, -0.45, 0.45);
    this.cup.rotation.y = 0;
    const jerk = v.clone().sub(d.lastV).length();
    if (jerk > 9 && now - d.lastRattle > 55) { d.lastRattle = now; this.sound('rattle', Math.min(1, jerk / 40)); }
    d.lastV.copy(v);
    this.dirty = true;
  }
  endDrag() {
    const d = this.drag;
    this.drag = null;
    this.tweens--;
    const a = d.samples[0];
    const b = d.samples[d.samples.length - 1];
    const dt = Math.max(16, b.t - a.t) / 1000;
    const vel = b.p.clone().sub(a.p).divideScalar(dt);
    vel.y = 0;
    this.onThrow(vel);
  }

  /** 판의 주사위를 거치대 홈에 꽂는다 */
  async hold(i) {
    if (this.state[i] !== 'tray') return;
    const slot = [0, 1, 2, 3, 4].find((s) => !this.slotOf.includes(s));
    this.slotOf[i] = slot;
    this.state[i] = 'slot';
    this.removeBody(i);
    this.sound('hold');
    await this.hop(i, new THREE.Vector3(SLOT_X[slot], RACK.floor + D / 2, RACK.z), this.uprightQuat(this.values[i]));
    this.sound('hit', 0.35);
    this.setGlow();
  }
  /** 남은 주사위를 모두 거치대에 (마지막 굴림 뒤) */
  async holdAll() {
    const ids = [0, 1, 2, 3, 4].filter((i) => this.state[i] === 'tray');
    for (const i of ids) { this.hold(i); await sleep(90); }
    await sleep(340);
  }
  async unhold(i) {
    if (this.state[i] !== 'slot') return;
    this.slotOf[i] = -1;
    this.state[i] = 'tray';
    this.sound('hold');
    const spot = this.freeSpot(i);
    const p1 = new THREE.Vector3(spot.x, D / 2, spot.z);
    const q1 = this.uprightQuat(this.values[i], rnd(-0.5, 0.5));
    await this.hop(i, p1, q1);
    const b = this.bodies[i];
    b.position.set(p1.x, p1.y, p1.z);
    b.quaternion.set(q1.x, q1.y, q1.z, q1.w);
    b.velocity.setZero(); b.angularVelocity.setZero();
    this.addBody(i);
    b.sleep();
    this.setGlow();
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
