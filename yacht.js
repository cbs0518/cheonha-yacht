import { Board } from './board3d.js';
/* 천하 야추 (天下骰) — 다섯 주사위로 족보를 채워 점수를 겨루는 1:1 대전 (컴퓨터 또는 온라인 방).
 * 천하쟁패의 장수 초상·원화·명언·전장 그림·효과음을 그대로 가져다 쓴다. */

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (n) => Math.floor(Math.random() * n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NET = globalThis.NET;

/* ───────── 데이터 ───────── */

const HEROES = [
  { id: 'liubei', name: '유비', glyph: '備' }, { id: 'guanyu', name: '관우', glyph: '羽' }, { id: 'zhangfei', name: '장비', glyph: '飛' },
  { id: 'zhaoyun', name: '조운', glyph: '雲' }, { id: 'zhuge', name: '제갈량', glyph: '亮' }, { id: 'huangzhong', name: '황충', glyph: '忠' },
  { id: 'caocao', name: '조조', glyph: '操' }, { id: 'simayi', name: '사마의', glyph: '懿' }, { id: 'zhangliao', name: '장료', glyph: '遼' },
  { id: 'sunquan', name: '손권', glyph: '權' }, { id: 'zhouyu', name: '주유', glyph: '瑜' }, { id: 'luxun', name: '육손', glyph: '遜' },
  { id: 'lubu', name: '여포', glyph: '布' }, { id: 'diaochan', name: '초선', glyph: '蟬' }, { id: 'huatuo', name: '화타', glyph: '佗' },
];
const heroById = (id) => HEROES.find((h) => h.id === id) || HEROES[0];
// 천하쟁패와 같은 명언 (확정된 문구 — 고치지 않는다)
const QUOTES = {
  liubei: { t: '지금 천하의 영웅은 오직 그대와 나뿐이오.', by: '조조' },
  guanyu: { t: '술이 식기 전에 돌아오겠소.', by: '관우' },
  zhangfei: { t: '연인 장익덕이 여기 있다!\n누가 나와 죽기로 싸우겠느냐!', by: '장비' },
  zhaoyun: { t: '이 어린것 때문에\n하마터면 귀한 장수 하나를 잃을 뻔했구나!', by: '유비' },
  zhuge: { t: '참으로 천하의 기재로다.', by: '사마의' },
  huangzhong: { t: '‘늙었다’는 한마디에 분이 올라,\n정군산에서 하후연의 목을 베다.' },
  caocao: { t: '태평한 세상의 능신이요,\n어지러운 세상의 간웅이다.', by: '허소' },
  simayi: { t: '세상을 사는 길은 곧\n변화에 응하는 길이다.', by: '사마의' },
  zhangliao: { t: '적이 앞에 있는데,\n장수가 어찌 사사로운 원한을 품으랴.', by: '장료' },
  sunquan: { t: '총명하고 어질며,\n큰 지략을 지닌 군주로다.', by: '조자' },
  zhouyu: { t: '주유를 낳고서,\n어찌 제갈량을 또 낳았는가!', by: '주유' },
  luxun: { t: '이름은 서생이나, 실로 영웅의 재주라.', by: '감택' },
  lubu: { t: '마중적토(馬中赤兔), 인중여포(人中呂布).' },
  diaochan: { t: '달이 그 얼굴을 보고\n부끄러워 구름 뒤로 숨었다.' },
  huatuo: { t: '화타는 죽고 그 책마저 타 버렸으니,\n다시는 청낭서를 볼 수 없으리.' },
};
const FIELDS = ['chibi', 'changban', 'guandu', 'wuzhang', 'luoyang'];

const CATS = [
  { k: 'ones',   han: '一', name: '일',       desc: '1의 눈만 더함', face: 1 },
  { k: 'twos',   han: '二', name: '이',       desc: '2의 눈만 더함', face: 2 },
  { k: 'threes', han: '三', name: '삼',       desc: '3의 눈만 더함', face: 3 },
  { k: 'fours',  han: '四', name: '사',       desc: '4의 눈만 더함', face: 4 },
  { k: 'fives',  han: '五', name: '오',       desc: '5의 눈만 더함', face: 5 },
  { k: 'sixes',  han: '六', name: '육',       desc: '6의 눈만 더함', face: 6 },
  { k: 'choice', han: '運', name: '천운',     desc: '다섯 눈의 합' },
  { k: 'four',   han: '圍', name: '사면포위', desc: '같은 눈 4개 이상 · 다섯 눈의 합' },
  { k: 'full',   han: '義', name: '도원결의', desc: '같은 눈 3개 + 2개 · 다섯 눈의 합' },
  { k: 'sstr',   han: '連', name: '연환계',   desc: '4개 연속 · 15점' },
  { k: 'lstr',   han: '蛇', name: '장사진',   desc: '5개 연속 · 30점' },
  { k: 'yacht',  han: '統', name: '천하통일', desc: '다섯 눈이 모두 같음 · 50점' },
];
const UPPER = CATS.filter((c) => c.face);
const BONUS_AT = 63;
const BONUS = 35;

function counts(d) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const v of d) c[v]++;
  return c;
}
function score(k, d) {
  const c = counts(d);
  const sum = d.reduce((a, b) => a + b, 0);
  const has = (...vs) => vs.every((v) => c[v] > 0);
  const cat = CATS.find((x) => x.k === k);
  if (cat.face) return c[cat.face] * cat.face;
  switch (k) {
    case 'choice': return sum;
    case 'four': return c.some((n) => n >= 4) ? sum : 0;
    case 'full': return (c.includes(3) && c.includes(2)) || c.includes(5) ? sum : 0;
    case 'sstr': return has(1, 2, 3, 4) || has(2, 3, 4, 5) || has(3, 4, 5, 6) ? 15 : 0;
    case 'lstr': return has(1, 2, 3, 4, 5) || has(2, 3, 4, 5, 6) ? 30 : 0;
    case 'yacht': return c.includes(5) ? 50 : 0;
  }
  return 0;
}
const upperSum = (p) => UPPER.reduce((a, c) => a + (p.scores[c.k] ?? 0), 0);
const bonusOf = (p) => (upperSum(p) >= BONUS_AT ? BONUS : 0);
const totalOf = (p) => CATS.reduce((a, c) => a + (p.scores[c.k] ?? 0), 0) + bonusOf(p);
const filled = (p) => CATS.filter((c) => p.scores[c.k] !== undefined).length;

/* ───────── 설정·기기·소리 ───────── */

const settings = Object.assign({ sound: true, music: true, nick: '', device: '' }, (() => {
  try { return JSON.parse(localStorage.getItem('yacht-settings')) || {}; } catch (e) { return {}; }
})());
const saveSettings = () => { try { localStorage.setItem('yacht-settings', JSON.stringify(settings)); } catch (e) { /* 무시 */ } };
// 기기마다 한 번 만들어 두는 무작위 번호 → 이 기기의 장수가 정해진다 (IP 등 외부 정보는 쓰지 않는다)
if (!settings.device) { settings.device = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''); saveSettings(); }
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const myHero = () => HEROES[hash(settings.device) % HEROES.length];
/* 무작위 닉네임: 삼국지 느낌의 꾸밈말 + 이름 (예: 날랜 기러기) */
const NICK_A = ['날랜', '푸른', '붉은', '용맹한', '고요한', '영리한', '늠름한', '굳센', '지혜로운', '하얀', '떠도는', '졸린', '배고픈', '수줍은', '호탕한', '느긋한', '신중한', '엉뚱한', '대담한', '빛나는'];
const NICK_B = ['기러기', '호랑이', '책사', '백마', '적토마', '매', '청룡', '학', '여우', '늑대', '곰', '나그네', '궁수', '창병', '서생', '의원', '사신', '술꾼', '선비', '두루미'];
const randomNick = () => `${NICK_A[rand(NICK_A.length)]} ${NICK_B[rand(NICK_B.length)]}`;
if (!(settings.nick || '').trim()) { settings.nick = randomNick(); saveSettings(); }
const myNick = () => (settings.nick || '').trim() || myHero().name;
/** 장수(닉네임) — 닉네임이 장수 이름과 같으면 장수 이름만 */
const label = (p) => (p.nick && p.nick !== p.hero.name ? `${p.hero.name}(${p.nick})` : p.hero.name);

let ac = null;
const bufs = {};
const SOUND_FILES = ['thud', 'plank', 'select', 'coins', 'bell1', 'bell2', 'heal', 'click', 'whoosh', 'error', 'draw1', 'miss'];
function audioInit() {
  if (ac) { if (ac.state !== 'running') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  for (const n of SOUND_FILES) {
    fetch(`./sounds/${n}.wav`).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((b) => { bufs[n] = b; }).catch(() => {});
  }
}
function play(name, { vol = 1, rate = 1, at = 0 } = {}) {
  if (!settings.sound || !ac || !bufs[name]) return;
  const s = ac.createBufferSource();
  s.buffer = bufs[name];
  s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
  const g = ac.createGain();
  g.gain.value = vol;
  s.connect(g).connect(ac.destination);
  s.start(ac.currentTime + at);
}
/** 천하통일 팡파르: 전고(북) 세 번 + 징 + 종 (파일 없이 바로 합성) */
function fanfare() {
  if (!settings.sound) return;
  audioInit();
  if (!ac) return;
  const t0 = ac.currentTime + 0.02;
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(ac.destination);
  // 북: 낮은 음이 툭 떨어지는 소리
  [0, 0.16, 0.42].forEach((dt, k) => {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(k === 2 ? 120 : 95, t0 + dt);
    o.frequency.exponentialRampToValueAtTime(42, t0 + dt + 0.35);
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(k === 2 ? 1.0 : 0.75, t0 + dt + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.5);
    o.connect(g).connect(out); o.start(t0 + dt); o.stop(t0 + dt + 0.55);
  });
  // 징: 어긋난 배음들이 길게 울린다
  const gt = t0 + 0.42;
  [[110, 0.5], [163, 0.32], [231, 0.22], [297, 0.16], [418, 0.1], [587, 0.07]].forEach(([f, a]) => {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.02, gt);
    o.frequency.exponentialRampToValueAtTime(f, gt + 0.6);
    g.gain.setValueAtTime(0.0001, gt);
    g.gain.exponentialRampToValueAtTime(a, gt + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, gt + 3.2);
    o.connect(g).connect(out); o.start(gt); o.stop(gt + 3.3);
  });
  play('bell1', { at: 0.45 }); play('bell2', { at: 0.7 }); play('coins', { at: 0.9, vol: 0.8 });
}
const bgm = new Audio('./sounds/bgm.mp3');
bgm.loop = true;
bgm.volume = 0.22;
function musicSync() {
  if (settings.music && !document.hidden) bgm.play().catch(() => {});
  else bgm.pause();
  $('#mMusic').classList.toggle('off', !settings.music);
  $('#mSound').classList.toggle('off', !settings.sound);
}
document.addEventListener('visibilitychange', musicSync);
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { audioInit(); musicSync(); }, { once: false, passive: true }));

/* ───────── 3D 판 (물리) ───────── */

let board = null;
function boardSound(kind, v) {
  if (kind === 'hit') play(v > 0.5 ? 'thud' : 'plank', { vol: 0.15 + v * 0.55, rate: 1.5 + Math.random() * 0.4 });
  else if (kind === 'shake') { for (let k = 0; k < 7; k++) play('click', { vol: 0.35, rate: 1.3 + Math.random() * 0.5, at: 0.26 + k * 0.1 }); }
  else if (kind === 'rattle') play('click', { vol: 0.2 + v * 0.45, rate: 1.3 + Math.random() * 0.6 });
  else if (kind === 'throw') play('whoosh', { vol: 0.5 });
  else if (kind === 'hold') play('select', { vol: 0.5 });
  else if (kind === 'click') play('select', { vol: v || 0.6, rate: 1.2 });
}

/* ───────── 안 굴리면 자동으로 쏟기 ───────── */
const AUTO_SEC = 10;
let autoT = null;
let autoLeft = 0;
function autoRoll(on) {
  const el = $('#autoRoll');
  if (!on) { clearInterval(autoT); autoT = null; if (el) el.hidden = true; return; }
  if (autoT) return;
  autoLeft = AUTO_SEC * 4;
  autoT = setInterval(() => {
    if (board.drag) { autoLeft = AUTO_SEC * 4; el.hidden = true; return; }   // 흔드는 중이면 다시 센다
    autoLeft--;
    const sec = Math.ceil(autoLeft / 4);
    el.hidden = sec > 5;
    el.textContent = `${sec}초 뒤 자동으로 쏟습니다`;
    if (autoLeft <= 0) {
      clearInterval(autoT); autoT = null; el.hidden = true;
      if (myTurn() && board.canGrab() && !board.drag) rollDice(null);
    }
  }, 250);
}

/* ───────── 게임 상태 ───────── */

let holdChain = Promise.resolve();
let holdPending = 0;
let S = null;
let token = 0;

/** players: [{ hero, nick, kind: 'local' | 'ai' | 'remote' }] (온라인이면 방장이 0번) */
function newGame({ players, first, field, myIdx = 0, online = false }) {
  S = {
    players: players.map((p) => ({ ...p, scores: {}, emo: '' })),
    myIdx,
    online,
    cur: first,
    first,
    dice: [1, 1, 1, 1, 1],
    held: [false, false, false, false, false],
    rolls: 0,
    busy: true,      // 선공 알림이 끝나고 차례가 시작될 때까지는 손대지 못한다
    pick: null,
  };
  inbox.length = 0;
  document.body.style.setProperty('--field', `url("./bg/${field}.jpg")`);
  token++;
  closeModal();
  sides().forEach((p, k) => {
    const chip = $(`#chip${k}`);
    chip.className = `chip ${p === me() ? 'me' : 'ai'}`;
    chip.querySelector('.cn b').textContent = label(p);
    chip.querySelector('.cn small').textContent = p === me() ? '나' : p.kind === 'ai' ? '컴퓨터' : '상대';
    chip.querySelector('.por').dataset.pid = S.players.indexOf(p);
  });
  S.players.forEach((p) => setPortrait(p, ''));
  $('#mChat').hidden = true;
  $('#dockLog').innerHTML = '';
  requestAnimationFrame(layoutTopChat);
  $('#dockForm').hidden = false;
  document.body.dataset.descAuto = '1';
  requestAnimationFrame(fitDesc);
  $('#chatBar').hidden = true;
  render();
  run(token);
}

const me = () => S.players[S.myIdx];
const opp = () => S.players[1 - S.myIdx];
const cur = () => S.players[S.cur];
const myTurn = () => S && cur().kind === 'local';
const send = (m) => { if (S && S.online) { if (NET.role === 'host') NET.broadcast(m); else NET.toHost(m); } };

const porSrc = (p) => `./portraits/${p.hero.id}${p.emo ? `_${p.emo}` : ''}.jpg`;
function setImg(img, src) { if (img && img.getAttribute('src') !== src) img.src = src; }
function setPortrait(p, emo) {
  p.emo = emo;
  setImg($(`#chip${sides().indexOf(p)} .por img`), porSrc(p));
  if (p === cur()) setImg($('#turnBox .por img'), porSrc(p));
}
const moodTimers = new Map();
function mood(p, emo, ms = 1800) {
  setPortrait(p, emo);
  clearTimeout(moodTimers.get(p));
  moodTimers.set(p, setTimeout(() => S && S.players.includes(p) && setPortrait(p, ''), ms));
}
/* 남는 자리(가로 화면 점수표 아래)의 채팅·대사 기록 */
function dockLog(p, text, kind = 'say') {
  const log = $('#dockLog');
  if (!log || !p) return;
  const row = document.createElement('div');
  row.className = `dl ${kind} ${p === me() ? 'me' : 'ai'}`;
  row.innerHTML = `<img src="./portraits/${p.hero.id}.jpg" alt=""><b></b><span></span>`;
  row.querySelector('b').textContent = label(p);
  row.querySelector('span').textContent = text;
  log.appendChild(row);
  while (log.children.length > 60) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
/* 세로 화면 채팅줄의 ▾: 대화 기록 펼치기 */
function syncHist() {
  const h = $('#chatHist');
  if (h.hidden) return;
  const list = h.querySelector('.hlist');
  list.innerHTML = $('#dockLog').innerHTML || '<p class="empty">아직 대화가 없습니다</p>';
  list.scrollTop = list.scrollHeight;
}
function openHist(on) {
  const h = $('#chatHist');
  h.hidden = !on;
  if (on) syncHist();
}
$('#chatHist').innerHTML = `<div class="hsheet"><header><b>대화 기록</b><button type="button" class="hclose" title="닫기">✕</button></header><div class="hlist"></div>
  <form class="hform" autocomplete="off"><input maxlength="40" placeholder="채팅 입력…"><button class="primary" type="submit">보내기</button></form></div>`;
$('#histBtn').addEventListener('click', (e) => { e.preventDefault(); openHist(true); });
$('#chatHist .hclose').addEventListener('click', () => openHist(false));
$('#chatHist').addEventListener('click', (e) => { if (e.target.id === 'chatHist') openHist(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#chatHist').hidden) openHist(false); });
$('#chatHist .hform').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#chatHist .hform input');
  const text = inp.value.trim().slice(0, 40);
  if (!text || !S) return;
  if (S.online) send({ t: 'chat', text });
  showChat(me(), text);
  inp.value = '';
  if (matchMedia('(pointer: coarse)').matches) inp.blur(); else inp.focus();
});
new MutationObserver(syncHist).observe($('#dockLog'), { childList: true });
function say(p, text, ms = 1800) {
  dockLog(p, text, 'say');
  const b = $('#turnBox .bubble');
  b.textContent = p === cur() ? text : `${p.hero.name}: ${text}`;
  b.hidden = false;
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(b._t);
  b._t = setTimeout(() => { b.hidden = true; }, ms);
}
/** 천하통일(야추): 화면 가득 큰 글씨 + 금빛 폭발·불꽃·흔들림 */
function yachtFx(p) {
  const fx = document.createElement('div');
  fx.id = 'yachtFx';
  fx.innerHTML = `<div class="flash"></div><div class="rays"></div><div class="fxpor" style="background-image:url('./art/${p.hero.id}.jpg')"></div><div class="ring"></div><div class="ring r2"></div>
    <div class="title"><b>天下統一</b><span>천하통일</span><small>${esc(label(p))}</small></div>`;
  // 금빛 불꽃 조각
  const N = 70;
  for (let k = 0; k < N; k++) {
    const sp = document.createElement('i');
    const a = (k / N) * Math.PI * 2 + Math.random() * 0.3;
    const d = 30 + Math.random() * 55;   // vmin
    sp.style.setProperty('--dx', `${Math.cos(a) * d}vmin`);
    sp.style.setProperty('--dy', `${Math.sin(a) * d}vmin`);
    sp.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    sp.style.setProperty('--s', `${0.6 + Math.random() * 1.1}`);
    sp.style.animationDelay = `${0.15 + Math.random() * 0.25}s`;
    if (k % 3 === 0) sp.className = 'red';
    fx.appendChild(sp);
  }
  document.body.appendChild(fx);
  document.body.classList.add('shake');
  fanfare();
  setTimeout(() => document.body.classList.remove('shake'), 600);
  return new Promise((r) => setTimeout(() => { fx.classList.add('out'); setTimeout(() => { fx.remove(); r(); }, 450); }, 2300));
}

function toast(text, sub = '') {
  const t = $('#toast');
  t.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(t._t);
  t._t = setTimeout(() => { t.hidden = true; }, 1600);
}

/* ───────── 그리기 ───────── */

function render() {
  if (!S) return;
  const p = cur();
  const mine = p.kind === 'local';
  // 점수표 맨 위 총점 칸
  sides().forEach((q, k) => { $(`#chip${k}`).classList.toggle('turn', q === p); });
  // 판 위: 라운드·남은 굴리기·차례
  $('#roundNo').textContent = Math.min(12, filled(p) + 1);
  $('#rollsLeft').innerHTML = [0, 1, 2].map((k) => `<i class="${k < S.rolls ? 'used' : ''}"></i>`).join('');
  $('#rollsTxt').textContent = `남은 굴리기 ${3 - S.rolls}`;
  const tt = $('#turnTag');
  tt.textContent = mine ? '내 차례' : '상대 차례';
  tt.className = mine ? 'mine' : 'theirs';
  placeTurnTag();
  const tb = $('#turnBox');
  tb.classList.toggle('ai', p !== me());
  $('#turnName').textContent = label(p);
  tb.querySelector('.por').dataset.pid = S.cur;
  setImg(tb.querySelector('.por img'), porSrc(p));
  // 굴릴 수 있을 때는 컵 밑에 금빛 테두리
  const can = mine && !S.busy && holdPending === 0 && S.rolls < 3 && !S.held.every(Boolean);
  board.setCupReady(can && (S.rolls === 0 || S.gathered));
  autoRoll(can && (S.rolls === 0 || S.gathered));
  // 굴린 뒤에는 잡을 것을 고르고 '확정'을 눌러야 컵이 들어와 쓸어 담는다
  // (잡는 중에도 그대로 둔다: 잡을 때마다 커졌다 작아지지 않게)
  board.setConfirm(mine && !S.busy && S.rolls > 0 && S.rolls < 3 && !S.held.every(Boolean) && !S.gathered);
  renderSheet();
}

/** 점수표 한 줄: [한자·이름] [나] [상대] */
/** 점수표·장수 칸은 선공이 왼쪽 */
const sides = () => [S.players[S.first], S.players[1 - S.first]];
const ownCls = (p) => (p === me() ? 'mv' : 'ov');
function cellHTML(p, c) {
  const v = p.scores[c.k];
  const cl = ownCls(p);
  if (v !== undefined) return { h: `<b class="${cl}${p.justK === c.k ? ' just' : ''}">${v}</b>` };
  if (p === me() && myTurn() && S.rolls > 0 && !S.busy) {
    const s = score(c.k, S.dice);
    return { h: `<b class="${cl}">${s}</b>`, cls: ` avail${s === 0 ? ' zero' : s > BASE[c.k] ? ' good' : ''}${S.pick === c.k ? ' pick' : ''}` };
  }
  if (p !== me() && p.pickK === c.k) return { h: `<b class="${cl}">${score(c.k, S.dice)}</b>`, cls: ' aipick' };
  return { h: `<b class="${cl} empty"></b>` };
}
function rowHTML(c) {
  let cls = 'row2';
  if (me().scores[c.k] !== undefined) cls += ' done';
  const cells = sides().map((p) => { const r = cellHTML(p, c); if (r.cls) cls += r.cls; return r.h; });
  return `<button class="${cls}" data-k="${c.k}" title="${c.desc}"><span class="nm"><i class="g">${c.han}</i><b>${c.name}</b><small>${c.desc}</small></span>${cells.join('')}</button>`;
}
function renderSheet() {
  $('#upper').innerHTML = UPPER.map(rowHTML).join('');
  $('#lower').innerHTML = CATS.filter((c) => !c.face).map(rowHTML).join('');
  // 칸에는 합계만 (좁은 칸에서 "/63" 이 줄을 깨뜨린다), 보너스를 받으면 금빛
  const sub = (p) => `<span class="${ownCls(p)}${bonusOf(p) ? ' ok' : ''}" title="${bonusOf(p) ? `보너스 +${BONUS}` : `${BONUS_AT}점까지 ${BONUS_AT - upperSum(p)}`}">${upperSum(p)}</span>`;
  $('#bonus').innerHTML = `<span class="nm"><b>소계</b><em class="need">${BONUS_AT}↑ +${BONUS}</em></span>${sides().map(sub).join('')}`;
  $('#totalRow').innerHTML = `<span class="nm"><b>총점</b></span>${sides().map((p) => `<b class="${ownCls(p)}">${totalOf(p)}</b>`).join('')}`;
  document.querySelectorAll('.colhead').forEach((h) => {
    h.innerHTML = `<span>${h.dataset.t}<button type="button" class="qbtn" title="족보 설명">?</button></span>${sides().map((p) => `<i class="${p === me() ? 'me' : 'ai'}">${p === me() ? '나' : esc(p.hero.name)}</i>`).join('')}`;
  });
}

/* ───────── 진행 ───────── */

let humanResolve = null;
const inbox = [];
let inboxWake = null;
function nextMsg() {
  if (inbox.length) return Promise.resolve(inbox.shift());
  return new Promise((r) => { inboxWake = r; });
}
function pushMsg(m) {
  if (inboxWake) { const w = inboxWake; inboxWake = null; w(m); } else inbox.push(m);
}

async function run(t) {
  toast(`${cur().hero.name} 선공`, cur() === me() ? '내가 먼저 굴린다' : '상대가 먼저 굴린다');
  await sleep(1400);
  while (t === token && S.players.some((p) => filled(p) < 12)) {
    const p = cur();
    S.rolls = 0;
    S.held = [false, false, false, false, false];
    S.pick = null;
    S.gathered = true;
    S.players.forEach((q) => { q.justK = null; q.pickK = null; });
    S.busy = true;
    render();
    await board.gatherAll();
    if (t !== token) return;
    S.busy = false;
    render();
    if (p.kind === 'ai') await aiTurn(p, t);
    else if (p.kind === 'remote') await remoteTurn(p, t);
    else await new Promise((r) => { humanResolve = r; });
    if (t !== token) return;
    await sleep(250);   // 기록하면 바로 주사위를 거두고 다음 차례로
    S.cur = 1 - S.cur;
  }
  if (t === token) finish();
}

/** 굴린 뒤 공통: 말 한마디, 마지막 굴림이면 모두 거치대에 꽂는다 */
async function afterRoll(vals) {
  S.dice = vals;
  S.rolls++;
  S.gathered = false;
  const p = cur();
  if (score('yacht', S.dice)) { mood(p, 'smile', 3000); say(p, '이것이 천하통일이다!', 3000); await yachtFx(p); }
  else if (score('lstr', S.dice) && p.scores.lstr === undefined) { mood(p, 'smile'); say(p, '장사진이 펼쳐졌다!'); }
  if (S.rolls >= 3) {
    S.held = [true, true, true, true, true];
    render();
    await board.holdAll();
  }
  S.busy = false;
  render();
}

async function rollDice(flick = null) {
  S.busy = true;
  await holdsDone();
  S.pick = null;
  render();
  const ids = [0, 1, 2, 3, 4].filter((i) => !S.held[i]);
  const vals = await board.throwDice(ids, flick);
  await afterRoll(vals);
}

async function record(p, k) {
  const s = score(k, S.dice);
  const hadBonus = bonusOf(p);
  if (p.kind === 'local') send({ t: 'record', k });
  p.scores[k] = s;
  p.justK = k;
  p.pickK = null;
  S.pick = null;
  render();
  const cat = CATS.find((c) => c.k === k);
  if (k === 'yacht' && s) { play('bell1'); play('bell2', { at: 0.25 }); toast('天下統一', `천하통일! +${s}`); mood(p, 'smile', 2500); }
  else if (s >= 25) { play('coins'); toast(cat.name, `+${s}`); mood(p, 'smile'); }
  else if (s === 0) { play('miss', { vol: 0.6 }); mood(p, 'hurt'); say(p, p.kind === 'local' ? '아깝다…' : '크윽… 버릴 수밖에.'); }
  else play('coins', { vol: 0.55 });
  if (!hadBonus && bonusOf(p)) { await sleep(500); play('heal'); toast('보너스!', `소계 ${BONUS_AT}점 달성 +${BONUS}`); }
}

/** 온라인 상대의 차례: 상대 기기가 보낸 움직임을 그대로 재연한다 */
async function remoteTurn(p, t) {
  for (;;) {
    const m = await nextMsg();
    if (t !== token) return;
    if (m.t === 'throw') {
      S.busy = true;
      render();
      const vals = await board.throwDice(m.ids, null, { init: m.init, final: nextMsg().then((x) => x.fin) });
      if (t !== token) return;
      await afterRoll(vals);
    } else if (m.t === 'sweep') {
      S.busy = true;
      render();
      await board.sweep();
      S.gathered = true;
      S.busy = false;
      render();
    } else if (m.t === 'hold') {
      S.held[m.i] = m.on;
      if (m.on) await board.hold(m.i); else await board.unhold(m.i);
      render();
    } else if (m.t === 'pick') {
      p.pickK = m.k;
      renderSheet();
    } else if (m.t === 'record') {
      await record(p, m.k);
      return;
    }
  }
}

/* ───────── 사람 입력 ───────── */

/* 잡기/풀기는 막지 않고 줄 세워 차례로 처리한다 (빠르게 연달아 눌러도 먹히지 않게) */
function toggleHold(i) {
  if (!myTurn() || S.busy || S.rolls === 0 || S.rolls >= 3 || S.gathered) return;
  S.held[i] = !S.held[i];
  const on = S.held[i];
  S.pick = null;
  send({ t: 'hold', i, on });
  holdPending++;
  render();
  // 서로 다른 주사위는 동시에 날아간다 (기다리지 않음)
  return (on ? board.hold(i) : board.unhold(i)).catch(() => {}).then(() => { holdPending--; render(); });
}
const holdsDone = async () => { while (holdPending > 0) await sleep(30); };
async function onSheetClick(e) {
  const td = e.target.closest('.row2.avail');
  if (!td || !myTurn() || S.busy) return;
  await holdsDone();
  const k = td.dataset.k;
  if (S.pick !== k) { S.pick = k; play('click', { vol: 0.5 }); send({ t: 'pick', k }); renderSheet(); return; }
  S.busy = true;
  await record(me(), k);
  S.busy = false;
  const r = humanResolve; humanResolve = null;
  if (r) r();
}
$('#cols').addEventListener('click', onSheetClick);
$('#cols').addEventListener('click', (e) => {
  if (!e.target.closest('.qbtn')) return;
  document.body.classList.toggle('showdesc');
  play('click', { vol: 0.4 });
});
/* 족보 설명: 자리가 있으면 늘 켜 두고, 모자랄 때만 ? 로 펼친다 */
function fitDesc() {
  const b = document.body;
  if (!S) return;
  const had = b.classList.contains('showdesc');
  b.classList.add('showdesc');
  const sheet = $('#sheet');
  const portrait = innerWidth / innerHeight < 1.25;
  const ok = portrait
    ? $('#stage').getBoundingClientRect().height >= innerHeight * 0.35
    : sheet.scrollHeight <= sheet.clientHeight + 2;
  b.classList.toggle('descauto', ok);
  if (!ok && !had) b.classList.remove('showdesc');
  if (!ok && had && b.dataset.descAuto === '1') b.classList.remove('showdesc');
  b.dataset.descAuto = ok ? '1' : '';
}
addEventListener('resize', () => requestAnimationFrame(fitDesc));

/* ───────── AI ───────── */

// 족보마다 평균적으로 기대되는 점수: 이보다 잘 나오면 그 칸에 쓰고, 못 나오면 아껴 둔다
const BASE = { ones: 2, twos: 4.5, threes: 7, fours: 9.5, fives: 12, sixes: 14.5, choice: 22, four: 12, full: 15, sstr: 11, lstr: 9, yacht: 10 };
function catValue(p, k, d) {
  const s = score(k, d);
  let v = s - BASE[k];
  const cat = CATS.find((c) => c.k === k);
  if (cat.face && upperSum(p) < BONUS_AT) v += (s - 3 * cat.face) * 0.6; // 보너스를 노려 3개 이상을 선호
  return v;
}
function bestCat(p, d) {
  let best = null;
  for (const c of CATS) {
    if (p.scores[c.k] !== undefined) continue;
    const v = catValue(p, c.k, d);
    if (!best || v > best.v) best = { k: c.k, v };
  }
  return best;
}
/** 32가지 남기기 중, 한 번 더 굴렸을 때 기대값이 가장 좋은 것 (몬테카를로) */
function chooseHold(p, d) {
  let best = null;
  for (let m = 0; m < 32; m++) {
    const keep = [0, 1, 2, 3, 4].map((i) => !!(m & (1 << i)));
    let sum = 0;
    const N = m === 31 ? 1 : 70;
    for (let n = 0; n < N; n++) {
      const t = d.map((v, i) => (keep[i] ? v : 1 + rand(6)));
      sum += bestCat(p, t).v;
    }
    const avg = sum / N;
    if (!best || avg > best.avg) best = { keep, avg };
  }
  return best.keep;
}

async function aiTurn(p, t) {
  await sleep(400);
  if (Math.random() < 0.25) say(p, ['내 차례다.', '주사위여, 천명을 보여라!', '흠…'][rand(3)], 1400);
  for (let r = 0; r < 3; r++) {
    if (t !== token) return;
    await rollDice();
    if (t !== token) return;
    await sleep(450);
    if (r === 2) break;
    const keep = chooseHold(p, S.dice);
    if (keep.every(Boolean)) break; // 이대로가 가장 좋다
    for (let i = 0; i < 5; i++) {
      if (S.held[i] === keep[i]) continue;
      S.held[i] = keep[i];
      if (keep[i]) await board.hold(i); else await board.unhold(i);
      render();
      await sleep(80);
    }
    await sleep(250);
  }
  if (t !== token) return;
  const k = bestCat(p, S.dice).k;
  p.pickK = k;
  renderSheet();
  await sleep(700);
  if (t !== token) return;
  await record(p, k);
}

/* ───────── 끝 ───────── */

function finish(gaveUp = null) {
  const a = me();
  const b = opp();
  const ta = totalOf(a);
  const tb = totalOf(b);
  const win = gaveUp ? (gaveUp === a ? b : a) : ta > tb ? a : tb > ta ? b : null;
  S.over = true;
  autoRoll(false);
  board.setConfirm(false);
  board.setCupReady(false);
  if (win) {
    const lose = win === a ? b : a;
    setPortrait(win, 'smile');
    setPortrait(lose, 'down');
    say(win, '천하는 나의 것이다!', 4000);
    play('bell1');
  }
  const canAgain = !S.online || NET.role === 'host';
  setTimeout(() => {
    openModal(`
      ${win ? `<img class="result-por" src="./portraits/${win.hero.id}_smile.jpg" alt="">` : ''}
      <h2>${win === a ? '승리!' : win ? '패배…' : '무승부'}</h2>
      ${gaveUp ? `<p class="sub">${esc(label(gaveUp))} 기권</p>` : ''}
      <p class="sub">${esc(label(a))} ${ta} : ${tb} ${esc(label(b))}</p>
      <div class="row">
        ${canAgain ? '<button class="primary" data-act="again">다시 하기</button>' : '<p class="sub">방장이 다시 시작하면 이어집니다.</p>'}
        <button class="ghost" data-act="home">처음으로</button>
      </div>`);
    $('#modalSheet').onclick = (e) => {
      const x = e.target.closest('[data-act]');
      if (!x) return;
      if (x.dataset.act === 'home') { leaveRoom(); showStart(); }
      if (x.dataset.act === 'again') {
        if (S.online) hostStart();
        else soloStart();
      }
    };
  }, 1500);
}

/* ───────── 초상 크게 보기 (명언) ───────── */

function quoteLines(id) {
  const q = QUOTES[id];
  if (!q) return '';
  const lines = q.t.split('\n');
  if (q.by) { lines[0] = `“${lines[0]}`; lines[lines.length - 1] += '”'; }
  return lines.map((l) => `<span class="ln">${esc(l)}</span>`).join('');
}
function fitQuote(el) {
  const p = el.querySelector('.av-q');
  if (!p) return;
  p.style.fontSize = '';
  let size = parseFloat(getComputedStyle(p).fontSize);
  const over = () => [...p.children].some((ln) => ln.scrollWidth > p.clientWidth + 1);
  while (over() && size > 13) { size -= 1; p.style.fontSize = `${size}px`; }
  p.classList.toggle('wrap', over());
}
function showArt(h, nick) {
  const el = $('#artView');
  const q = QUOTES[h.id];
  el.innerHTML = `<figure class="av-fig">
    <img src="./art/${h.id}.jpg" alt="${esc(h.name)}" onerror="this.src='./portraits/${h.id}.jpg'">
    <figcaption>
      <p class="av-q">${quoteLines(h.id)}</p>${q && q.by ? `<p class="av-by">— ${esc(q.by)}</p>` : ''}
      <span class="av-name"><i>${h.glyph}</i>${esc(h.name)}${nick && nick !== h.name ? ` <small>${esc(nick)}</small>` : ''}</span>
    </figcaption></figure>`;
  fitQuote(el);
  const img = el.querySelector('img');
  if (!img.complete) img.addEventListener('load', () => fitQuote(el), { once: true });
  requestAnimationFrame(() => { el.className = 'show'; });
  play('select', { vol: 0.5 });
}
$('#artView').addEventListener('click', () => { $('#artView').className = ''; });
document.addEventListener('click', (e) => {
  const b = e.target.closest('.por[data-pid]');
  if (!b || !S || b.dataset.pid === '') return;
  const p = S.players[+b.dataset.pid];
  if (p) showArt(p.hero, p.nick);
});

/* ───────── 창 ───────── */

function openModal(html) {
  $('#modalSheet').innerHTML = html;
  $('#modal').hidden = false;
}
function closeModal() { $('#modal').hidden = true; }

function soloStart() {
  const mine = myHero();
  const others = HEROES.filter((h) => h !== mine);
  newGame({
    players: [{ hero: mine, nick: myNick(), kind: 'local' }, { hero: others[rand(others.length)], nick: '', kind: 'ai' }],
    first: rand(2),
    field: FIELDS[rand(FIELDS.length)],
  });
}

function showStart() {
  token++;
  S = null;
  const h = myHero();
  openModal(`
    <h1>天下骰</h1>
    <h2>천하 야추</h2>
    <button class="mehero" data-act="art"><img src="./portraits/${h.id}.jpg" alt=""></button>
    <p class="sub">이 기기의 장수 · <b style="color:var(--gold)" id="meLabel">${esc(label({ hero: h, nick: myNick() }))}</b></p>
    ${nickField()}
    <div class="row col">
      <button class="primary" data-act="solo">컴퓨터와 대전</button>
      <div class="row">
        <button class="ghost" data-act="host">방 만들기</button>
        <button class="ghost" data-act="join">방 참가</button>
        <button class="ghost" data-act="rules">규칙</button>
      </div>
    </div>`);
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'art') showArt(h, myNick());
    if (act === 'solo') { play('draw1'); soloStart(); }
    if (act === 'host') showHost();
    if (act === 'join') showJoin();
    if (act === 'rules') showRules(showStart);
  };
  bindNick(() => { $('#meLabel').textContent = label({ hero: h, nick: myNick() }); });
}

/* ───────── 온라인 방 ───────── */

let guest = null;   // 방장: 들어온 상대 { id, nick, hero }

const nickField = () => `<label class="nick">닉네임 <input id="nickIn" maxlength="10" value="${esc(myNick())}"><button type="button" class="dice-btn" id="nickRoll" title="다른 닉네임">🎲</button></label>`;
function bindNick(onChange = () => {}) {
  const inp = $('#nickIn');
  if (!inp) return;
  inp.addEventListener('input', () => { settings.nick = inp.value.trim(); saveSettings(); onChange(); });
  inp.addEventListener('blur', () => { if (!inp.value.trim()) { inp.value = settings.nick = randomNick(); saveSettings(); onChange(); } });
  $('#nickRoll').addEventListener('click', () => { inp.value = settings.nick = randomNick(); saveSettings(); play('click', { vol: 0.5 }); onChange(); });
}
function leaveRoom() { guest = null; if (NET && NET.role) NET.close(); }

function showHost() {
  if (!NET || !NET.available()) { toast('온라인을 쓸 수 없는 브라우저입니다'); return; }
  leaveRoom();
  const paint = (code) => openModal(`
    <h2>방 만들기</h2>
    ${nickField()}
    <p class="sub">상대에게 이 코드를 알려 주세요.</p>
    <div class="roomcode">${code ? esc(code) : '····'}</div>
    ${code ? '<button class="ghost invite" data-act="invite">🔗 초대하기 (링크 보내기)</button>' : ''}
    <div class="vsrow">
      <figure><img src="./portraits/${myHero().id}.jpg" alt=""><figcaption>${esc(label({ hero: myHero(), nick: myNick() }))}</figcaption></figure>
      <span class="vs">VS</span>
      <figure class="${guest ? '' : 'wait'}"><img src="./portraits/${guest ? guest.hero.id : 'huatuo'}.jpg" alt=""><figcaption>${guest ? esc(label(guest)) : '기다리는 중…'}</figcaption></figure>
    </div>
    <p class="err" id="netErr"></p>
    <div class="row">
      <button class="primary" data-act="go" ${guest ? '' : 'disabled'}>시작</button>
      <button class="ghost" data-act="back">나가기</button>
    </div>`);
  paint(null);
  bindNick();
  hostUI = { paint: () => { paint(NET.code); bindNick(); } };
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'go' && guest) hostStart();
    if (a.dataset.act === 'invite') invite(NET.code);
    if (a.dataset.act === 'back') { hostUI = null; leaveRoom(); showStart(); }
  };
  NET.host();
}
let hostUI = null;
let joinUI = null;

/** 방장이 판을 시작한다 (다시 하기도 이것) */
function hostStart() {
  if (!guest) { toast('상대가 없습니다'); return; }
  hostUI = null;
  const mine = { hero: myHero(), nick: myNick() };
  // 같은 장수면 참가자는 다음 장수로
  let gh = guest.hero;
  if (gh.id === mine.hero.id) gh = HEROES[(HEROES.indexOf(gh) + 1) % HEROES.length];
  const players = [{ hero: mine.hero.id, nick: mine.nick }, { hero: gh.id, nick: guest.nick }];
  const first = rand(2);
  const field = FIELDS[rand(FIELDS.length)];
  NET.broadcast({ t: 'start', players, first, field });
  play('draw1');
  newGame({
    players: [{ hero: mine.hero, nick: mine.nick, kind: 'local' }, { hero: gh, nick: guest.nick, kind: 'remote' }],
    first, field, myIdx: 0, online: true,
  });
}

/** 초대 링크: 열면 바로 그 방에 참가한다 */
async function invite(code) {
  if (!code) return;
  const url = `${location.origin}${location.pathname}?room=${code}`;
  const text = `천하 야추 한 판 하자! 방 코드 ${code}`;
  try {
    if (navigator.share) { await navigator.share({ title: '천하 야추', text, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('링크를 복사했습니다', '메신저에 붙여 넣어 보내세요'); }
  catch (e) { prompt('이 링크를 복사해 보내세요', url); }
}

function showJoin(preset = '') {
  if (!NET || !NET.available()) { toast('온라인을 쓸 수 없는 브라우저입니다'); return; }
  leaveRoom();
  openModal(`
    <h2>방 참가</h2>
    ${nickField()}
    <p class="sub">방장에게 받은 네 글자 코드를 넣으세요.</p>
    <input class="codein" id="codeIn" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(preset)}">
    <p class="err" id="netErr"></p>
    <div class="row">
      <button class="primary" data-act="go">참가</button>
      <button class="ghost" data-act="back">나가기</button>
    </div>`);
  bindNick();
  joinUI = true;
  const go = () => {
    const code = $('#codeIn').value.trim().toUpperCase();
    if (code.length !== 4) { $('#netErr').textContent = '코드 네 글자를 넣으세요.'; return; }
    $('#netErr').textContent = '연결하는 중…';
    NET.join(code, { nick: myNick(), hero: myHero().id });
  };
  $('#codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  if (preset) go();
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'go') go();
    if (a.dataset.act === 'back') { joinUI = null; leaveRoom(); showStart(); }
  };
}

if (NET) {
  NET.on('hostReady', () => { if (hostUI) hostUI.paint(); });
  NET.on('join', (id, meta) => {
    if (guest || S) { NET.drop(id); return; }       // 1:1 이라 한 명만
    guest = { id, nick: String(meta.nick || '').slice(0, 10), hero: heroById(meta.hero) };
    if (!guest.nick) guest.nick = guest.hero.name;
    play('select');
    if (hostUI) hostUI.paint();
  });
  NET.on('leave', (id) => {
    if (!guest || guest.id !== id) return;
    guest = null;
    if (S && S.online) { token++; S = null; openModal('<h2>상대가 나갔습니다</h2><div class="row"><button class="primary" data-act="home">처음으로</button></div>'); $('#modalSheet').onclick = () => { leaveRoom(); showStart(); }; }
    else if (hostUI) hostUI.paint();
  });
  NET.on('connected', () => {
    if (joinUI) { $('#netErr').textContent = '연결됐습니다. 방장이 시작하기를 기다리는 중…'; play('select'); }
  });
  NET.on('closed', () => {
    token++; S = null;
    openModal('<h2>방장과 연결이 끊겼습니다</h2><div class="row"><button class="primary" data-act="home">처음으로</button></div>');
    $('#modalSheet').onclick = () => { leaveRoom(); showStart(); };
  });
  NET.on('error', (msg) => { const el = $('#netErr'); if (el) el.textContent = msg; else toast(msg); });
  NET.on('msg', (from, d) => {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'start' && NET.role === 'guest') {
      joinUI = null;
      const ps = d.players.map((p, k) => ({ hero: heroById(p.hero), nick: String(p.nick || '').slice(0, 10), kind: k === 1 ? 'local' : 'remote' }));
      play('draw1');
      newGame({ players: ps, first: d.first ? 1 : 0, field: FIELDS.includes(d.field) ? d.field : FIELDS[0], myIdx: 1, online: true });
      return;
    }
    if (d.t === 'chat') { if (S && S.online) showChat(opp(), String(d.text || '').slice(0, 40)); return; }
    if (d.t === 'forfeit') { if (S && S.online) forfeit(opp()); return; }
    if (S && S.online) pushMsg(d);
  });
}

function showRules(back) {
  openModal(`
    <h2>규칙</h2>
    <div class="rules">
      <p>차례마다 주사위 5개를 <b>최대 3번</b> 굴립니다. <b>컵을 잡고 흔든 뒤 놓으면</b> 그 방향으로 던집니다(굴리기 버튼도 됩니다).</p>
      <p>남길 주사위를 누르면 앞쪽 거치대에 꽂히고, 다음에는 나머지만 굴립니다. 세 번째 굴림 뒤에는 모두 꽂힙니다.</p>
      <p>굴린 뒤 언제든 점수표에서 <b>빈 족보 하나</b>를 두 번 눌러 기록합니다. 맞지 않는 족보에 쓰면 0점입니다. 열두 칸을 다 채우면 끝납니다.</p>
      <p><b>일~육</b>의 소계가 ${BONUS_AT}점 이상이면 보너스 <b>+${BONUS}</b>.</p>
      ${CATS.filter((c) => !c.face).map((c) => `<p><b>${c.han} ${c.name}</b> — ${c.desc}</p>`).join('')}
      <p>장수는 기기마다 정해집니다. 초상을 누르면 원화와 명언을 볼 수 있습니다.</p>
      <p style="margin-top:14px;font-size:12px">출처 — 장수 초상·원화·전장 그림: Animagine XL 4.0 으로 직접 만든 그림 · 효과음: Stable Audio Open 1.0 으로 직접 만든 소리 (Powered by Stability AI) · 배경 음악: silvermansound.com (CC BY 4.0) · 3D: three.js, cannon-es (MIT) · 온라인: PeerJS (MIT)</p>
    </div>
    <div class="row"><button class="primary" data-act="back">돌아가기</button></div>`);
  $('#modalSheet').onclick = (e) => { if (e.target.closest('[data-act="back"]')) back(); };
}

/* ───────── 메뉴 (⚙ 하나로) ───────── */
function confirmHome() {
  openModal(`
    <h2>처음으로 돌아갈까요?</h2>
    <p class="sub">지금 판은 사라집니다${S.online ? ' (방에서도 나갑니다)' : ''}.</p>
    <div class="row"><button class="primary" data-act="home2">처음으로</button><button class="ghost" data-act="stay">계속하기</button></div>`);
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'home2') { leaveRoom(); showStart(); } else closeModal();
  };
}
$('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#menuDrop').hidden = !$('#menuDrop').hidden; });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menuwrap')) $('#menuDrop').hidden = true; });
$('#menuDrop').addEventListener('click', (e) => {
  const b = e.target.closest('[data-m]');
  if (!b) return;
  const m = b.dataset.m;
  if (m === 'music') { settings.music = !settings.music; saveSettings(); musicSync(); return; }
  if (m === 'sound') { settings.sound = !settings.sound; saveSettings(); musicSync(); return; }
  $('#menuDrop').hidden = true;
  if (m === 'chat') { const bar = $('#chatBar'); bar.hidden = !bar.hidden; if (!bar.hidden) $('#chatIn').focus(); }
  if (m === 'rules') showRules(() => closeModal());
  if (m === 'home' && S) confirmHome();
  if (m === 'forfeit' && S && !S.over) confirmForfeit();
});
function confirmForfeit() {
  openModal(`
    <h2>기권할까요?</h2>
    <p class="sub">이 판은 패배로 끝납니다.</p>
    <div class="row"><button class="primary" data-act="yes">기권</button><button class="ghost" data-act="no">계속하기</button></div>`);
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act !== 'yes') { closeModal(); return; }
    closeModal();
    forfeit(me());
  };
}
/** 기권: 진행 중인 판을 멈추고 결과를 띄운다 */
function forfeit(p) {
  if (!S || S.over) return;
  if (p === me() && S.online) send({ t: 'forfeit' });
  token++;
  S.over = true;
  S.busy = true;
  say(p, '…여기까지다.', 2500);
  setPortrait(p, 'down');
  finish(p);
}
/* ───────── 채팅 (온라인) ───────── */
function showChat(p, text) {
  if (!text.trim()) return;
  dockLog(p, text, 'chat');
  // 판 오른쪽, 차례 초상 아래에 보낸 사람 초상 + 왼쪽으로 펼쳐지는 말풍선
  let feed = $('#chatFeed');
  if (!feed) { feed = document.createElement('div'); feed.id = 'chatFeed'; $('#stage').appendChild(feed); }
  const row = document.createElement('div');
  row.className = `cmsg ${p === me() ? 'me' : 'ai'}`;
  row.innerHTML = `<span class="ctext"></span><img src="./portraits/${p.hero.id}.jpg" alt="">`;
  row.querySelector('.ctext').textContent = text;
  feed.appendChild(row);
  while (feed.children.length > 3) feed.firstChild.remove();
  setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 400); }, 5000);
  if (p !== me()) play('click', { vol: 0.6, rate: 1.6 });
}
/* 맨 위 채팅줄: 라운드 표시와 차례 초상 사이에 맞춘다 */
function layoutTopChat() {
  const st = $('#stage').getBoundingClientRect();
  const l = $('#roundBox').getBoundingClientRect();
  const r = $('#turnBox').getBoundingClientRect();
  const tc = $('#topChat');
  const m = st.width * 0.05;   // 좌우 여백은 화면 너비에 비례 (넓을수록 넓게)
  tc.style.left = `${Math.round(l.right - st.left + m)}px`;
  tc.style.right = `${Math.round(st.right - r.left + m)}px`;
  tc.style.top = `${Math.round(l.top - st.top + (l.height - tc.offsetHeight) / 2)}px`;
}
addEventListener('resize', () => requestAnimationFrame(layoutTopChat));
$('#topChat').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#topChatIn');
  const text = inp.value.trim().slice(0, 40);
  if (!text || !S) return;
  if (S.online) send({ t: 'chat', text });
  showChat(me(), text);
  inp.value = '';
  // PC 는 계속 이어 칠 수 있게 커서를 둔다, 휴대폰만 키보드를 내린다
  if (matchMedia('(pointer: coarse)').matches) inp.blur(); else inp.focus();
});
$('#dockForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#dockIn');
  const text = inp.value.trim().slice(0, 40);
  if (!text || !S) return;
  if (S.online) send({ t: 'chat', text });
  showChat(me(), text);
  inp.value = '';
  if (matchMedia('(pointer: coarse)').matches) inp.blur(); else inp.focus();
});
// 남는 자리가 너무 작으면 숨긴다
new ResizeObserver(() => { const d = $('#dock'); d.classList.toggle('tight', d.clientHeight < 70); }).observe($('#dock'));
$('#chatBar').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#chatIn');
  const text = inp.value.trim().slice(0, 40);
  if (!text || !S || !S.online) return;
  send({ t: 'chat', text });
  showChat(me(), text);
  inp.value = '';
  $('#chatBar').hidden = true;
});


board = new Board($('#tray'), { onDieClick: (i) => toggleHold(i), sound: boardSound });
board.canGrab = () => myTurn() && !S.busy && holdPending === 0 && S.rolls < 3 && !S.held.every(Boolean) && (S.rolls === 0 || S.gathered);
board.canHold = () => myTurn() && !S.busy && S.rolls > 0 && S.rolls < 3 && !S.gathered;
function placeTurnTag() {
  const tt = $('#turnTag');
  const p = board.turnSpot();
  tt.style.left = `${Math.round(p.x)}px`;
  tt.style.top = `${Math.round(p.y)}px`;
  // 판 위 빈 공간이 모자라면(맨 위 줄과 겹치면) 판 안쪽 윗부분으로
  tt.classList.remove('inside');
  const tr = tt.getBoundingClientRect();
  const bars = ['#roundBox', '#topChat', '#turnBox', '.menuwrap'].map((q) => $(q)).filter((e) => e && e.offsetParent);
  const hit = bars.some((e) => { const r = e.getBoundingClientRect(); return r.width && r.bottom > tr.top - 2 && r.top < tr.bottom && r.right > tr.left && r.left < tr.right; });
  if (hit || tr.top < 4) {
    // 가운데의 '다음' 버튼과 겹치지 않게 판 안쪽 왼쪽 위 모서리로
    const q = board.screenOf(-4.4 + 0.3, 0, -2.9 + 0.3);
    tt.style.left = `${Math.round(q.x)}px`;
    tt.style.top = `${Math.round(q.y)}px`;
    tt.classList.add('inside');
  }
}
addEventListener('resize', () => requestAnimationFrame(placeTurnTag));
function placeOk() {
  const b = $('#okBtn');
  if (b.hidden) return;
  const p = board.confirmSpot();
  b.style.left = `${Math.round(p.x)}px`;
  b.style.top = `${Math.round(p.y)}px`;
  // 판 안쪽에 들어온 차례 표시와 겹치면 그만큼 아래로
  const tt = $('#turnTag');
  if (tt.classList.contains('inside')) {
    const t = tt.getBoundingClientRect(); const o = b.getBoundingClientRect();
    if (!(t.right < o.left || o.right < t.left || t.bottom < o.top || o.bottom < t.top)) {
      // 오른쪽으로 비켜 세운다 (이때 컵은 판 밖에 있다). 판 오른쪽 끝을 넘으면 아래로
      const edge = board.screenOf(4.4 - 0.25, 0, -2.9 + 0.3).x;
      const dx = t.right + 8 - o.left;
      if (o.right + dx <= edge) b.style.left = `${Math.round(p.x + dx)}px`;
      else b.style.top = `${Math.round(p.y + (t.bottom - o.top) + 6)}px`;
    }
  }
}
board.onConfirmShow = (on) => { $('#okBtn').hidden = !on; placeOk(); };
addEventListener('resize', () => requestAnimationFrame(placeOk));
$('#okBtn').addEventListener('click', () => { play('select', { vol: 0.6 }); board.onConfirm(); });
board.onConfirm = async () => {
  if (!myTurn() || S.busy || S.gathered || S.rolls === 0 || S.rolls >= 3) return;
  S.busy = true;
  await holdsDone();
  S.pick = null;
  render();
  send({ t: 'sweep' });
  await board.sweep();
  S.gathered = true;
  S.busy = false;
  render();
};
board.onThrow = (vel) => { if (myTurn()) rollDice(vel); };
board.onSpawn = (ids, init) => { if (myTurn()) send({ t: 'throw', ids, init }); };
board.onSettled = (ids, fin) => { if (myTurn()) send({ t: 'settled', fin }); };
document.body.style.setProperty('--field', `url("./bg/${FIELDS[rand(FIELDS.length)]}.jpg")`);
musicSync();
showStart();
// 초대 링크로 들어왔으면 바로 그 방에 참가
{
  const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (room.length === 4) {
    history.replaceState(null, '', location.pathname);
    showJoin(room);
  }
}

// 시험용 (콘솔)
window.__y = { yachtFx: (p) => yachtFx(p), get S() { return S; }, soloStart, newGame, score, totalOf, filled, me: () => me(), cur: () => cur(), get board() { return board; }, sleep, myHero };
