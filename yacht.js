'use strict';
/* 천하 야추 (天下骰) — 다섯 주사위로 족보를 채워 점수를 겨루는 1:1 대전.
 * 천하쟁패의 장수 초상·전장 그림·효과음을 그대로 가져다 쓴다(./portraits, ./bg, ./sounds). */

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (n) => Math.floor(Math.random() * n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────── 데이터 ───────── */

const HEROES = [
  { id: 'liubei', name: '유비' }, { id: 'guanyu', name: '관우' }, { id: 'zhangfei', name: '장비' },
  { id: 'zhaoyun', name: '조운' }, { id: 'zhuge', name: '제갈량' }, { id: 'huangzhong', name: '황충' },
  { id: 'caocao', name: '조조' }, { id: 'simayi', name: '사마의' }, { id: 'zhangliao', name: '장료' },
  { id: 'sunquan', name: '손권' }, { id: 'zhouyu', name: '주유' }, { id: 'luxun', name: '육손' },
  { id: 'lubu', name: '여포' }, { id: 'diaochan', name: '초선' }, { id: 'huatuo', name: '화타' },
];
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

/* ───────── 설정·소리 ───────── */

const settings = Object.assign({ sound: true, music: true, hero: null }, (() => {
  try { return JSON.parse(localStorage.getItem('yacht-settings')) || {}; } catch (e) { return {}; }
})());
const saveSettings = () => { try { localStorage.setItem('yacht-settings', JSON.stringify(settings)); } catch (e) { /* 무시 */ } };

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
const bgm = new Audio('./sounds/bgm.mp3');
bgm.loop = true;
bgm.volume = 0.22;
function musicSync() {
  if (settings.music && !document.hidden) bgm.play().catch(() => {});
  else bgm.pause();
  $('#musicBtn').classList.toggle('off', !settings.music);
  $('#soundBtn').classList.toggle('off', !settings.sound);
}
document.addEventListener('visibilitychange', musicSync);
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { audioInit(); musicSync(); }, { once: false, passive: true }));

/* ───────── 3D 주사위 ───────── */

// 3x3 칸 중 눈이 찍히는 자리 (1=왼쪽 위 … 9=오른쪽 아래)
const PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// 그 눈이 정면(위에서 내려다보는 쪽)으로 오게 하는 정육면체 회전 [rotateX, rotateY]
const FACE_ROT = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const VIEW = 'rotateX(-14deg)'; // 판을 살짝 위에서 내려다보는 각도

const dieRot = [];
function faceHTML(v) {
  return `<div class="face f${v}">${PIPS[v].map((p) => `<i style="grid-row:${Math.ceil(p / 3)};grid-column:${((p - 1) % 3) + 1}"></i>`).join('')}</div>`;
}
function buildDice() {
  $('#dice').innerHTML = [0, 1, 2, 3, 4].map((i) => `
    <div class="die" data-i="${i}">
      <div class="shadow"></div>
      <div class="cube">${[1, 2, 3, 4, 5, 6].map(faceHTML).join('')}</div>
      <span class="seal">固</span>
    </div>`).join('');
  for (let i = 0; i < 5; i++) {
    dieRot[i] = { rx: 0, ry: 0, rz: 0 };
    setDie(i, 1 + rand(6), false);
  }
}
/** prev 이상이면서 base 와 같은 방향(360 배수 차이)인 가장 작은 각 + 추가로 turns 바퀴 */
function nextAngle(prev, base, turns) {
  let a = base + 360 * Math.ceil((prev - base) / 360);
  return a + 360 * turns;
}
function setDie(i, v, spin) {
  const el = $(`.die[data-i="${i}"]`);
  const cube = el.querySelector('.cube');
  const r = dieRot[i];
  const [bx, by] = FACE_ROT[v];
  if (spin) {
    r.rx = nextAngle(r.rx, bx, 1 + rand(2));
    r.ry = nextAngle(r.ry, by, 1 + rand(2));
    r.rz = rand(25) - 12;
  } else {
    cube.style.transition = 'none';
    r.rx = bx; r.ry = by; r.rz = rand(17) - 8;
  }
  cube.style.transform = `${VIEW} rotateZ(${r.rz}deg) rotateX(${r.rx}deg) rotateY(${r.ry}deg)`;
  if (!spin) { void cube.offsetWidth; cube.style.transition = ''; }
}

/* ───────── 게임 상태 ───────── */

let S = null;
let token = 0;

function newGame(myId) {
  const mine = HEROES.find((h) => h.id === myId) || HEROES[rand(HEROES.length)];
  const others = HEROES.filter((h) => h !== mine);
  const foe = others[rand(others.length)];
  S = {
    players: [
      { hero: mine, ai: false, scores: {} },
      { hero: foe, ai: true, scores: {} },
    ],
    cur: rand(2),
    dice: [1, 1, 1, 1, 1],
    held: [false, false, false, false, false],
    rolls: 0,
    busy: false,
    pick: null,
  };
  document.body.style.setProperty('--field', `url("./bg/${FIELDS[rand(FIELDS.length)]}.jpg")`);
  token++;
  closeModal();
  buildDice();
  setPortrait(S.players[0], '');
  setPortrait(S.players[1], '');
  $('#plMe .pname').textContent = mine.name;
  $('#plAI .pname').textContent = foe.name;
  $('.col-me').textContent = mine.name;
  $('.col-ai').textContent = foe.name;
  render();
  run(token);
}

const me = () => S.players[0];
const cur = () => S.players[S.cur];
const plEl = (p) => (p === me() ? $('#plMe') : $('#plAI'));

function setPortrait(p, emo) {
  const img = plEl(p).querySelector('.por img');
  img.src = `./portraits/${p.hero.id}${emo ? `_${emo}` : ''}.jpg`;
}
const moodTimers = new Map();
function mood(p, emo, ms = 1800) {
  setPortrait(p, emo);
  clearTimeout(moodTimers.get(p));
  moodTimers.set(p, setTimeout(() => S && setPortrait(p, ''), ms));
}
function say(p, text, ms = 1800) {
  const b = plEl(p).querySelector('.bubble');
  b.textContent = text;
  b.hidden = false;
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(b._t);
  b._t = setTimeout(() => { b.hidden = true; }, ms);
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
  const myTurn = !p.ai;
  $('#plMe').classList.toggle('turn', myTurn);
  $('#plAI').classList.toggle('turn', !myTurn);
  $('#plMe .pscore').textContent = totalOf(me());
  $('#plAI .pscore').textContent = totalOf(S.players[1]);
  const round = Math.min(12, filled(p) + 1);
  $('#turnBanner').textContent = `${round} / 12 라운드 · ${myTurn ? '나의 차례' : `${p.hero.name}의 차례`}`;

  // 주사위 잡기 표시
  document.querySelectorAll('.die').forEach((el, i) => el.classList.toggle('held', S.held[i]));
  $('#dice').classList.toggle('locked', !myTurn || S.rolls === 0 || S.rolls >= 3 || S.busy);

  // 남은 굴리기
  $('#rollsLeft').innerHTML = [0, 1, 2].map((k) => `<i class="${k < S.rolls ? 'used' : ''}"></i>`).join('');
  const btn = $('#rollBtn');
  btn.disabled = !myTurn || S.busy || S.rolls >= 3 || S.held.every(Boolean);
  btn.textContent = S.rolls === 0 ? '굴리기' : `다시 굴리기 (${3 - S.rolls})`;
  $('#hint').textContent = !myTurn ? `${p.hero.name}이(가) 주사위를 굴리는 중…`
    : S.busy ? '' : S.rolls === 0 ? '주사위를 굴리세요.'
      : S.rolls < 3 ? '남길 주사위를 누르고 다시 굴리거나, 점수표에서 족보를 고르세요.'
        : '점수표에서 기록할 족보를 고르세요.';
  renderSheet();
}

function renderSheet() {
  const [a, b] = S.players;
  const showPrev = !cur().ai && S.rolls > 0 && !S.busy;
  const cell = (p, c) => {
    const v = p.scores[c.k];
    if (v !== undefined) return `<td class="v${p.justK === c.k ? ' just' : ''}${p.aiPickK === c.k ? ' ai-pick' : ''}">${v}</td>`;
    if (p === a && showPrev) {
      const s = score(c.k, S.dice);
      return `<td class="v prev${s ? '' : ' zero'}${S.pick === c.k ? ' pick' : ''}" data-k="${c.k}">${s}</td>`;
    }
    if (p === b && p.aiPickK === c.k) return `<td class="v ai-pick">${score(c.k, S.dice)}</td>`;
    return '<td class="v"></td>';
  };
  const row = (c) => `<tr><td class="cat"><span class="han">${c.han}</span><b>${c.name}</b><small>${c.desc}</small></td>${cell(a, c)}${cell(b, c)}</tr>`;
  const up = (p) => `${upperSum(p)}/${BONUS_AT}`;
  $('#sheetBody').innerHTML = UPPER.map(row).join('')
    + `<tr class="sum"><td class="cat">소계 <small>${BONUS_AT}점 이상이면 보너스 +${BONUS}</small></td><td class="v">${up(a)}</td><td class="v">${up(b)}</td></tr>`
    + `<tr class="sum"><td class="cat">보너스</td><td class="v">${bonusOf(a) ? `+${BONUS}` : ''}</td><td class="v">${bonusOf(b) ? `+${BONUS}` : ''}</td></tr>`
    + CATS.filter((c) => !c.face).map(row).join('')
    + `<tr class="total"><td class="cat"><b>총점</b></td><td class="v">${totalOf(a)}</td><td class="v">${totalOf(b)}</td></tr>`;
}

/* ───────── 진행 ───────── */

let humanResolve = null;

async function run(t) {
  toast(`${cur().hero.name} 선공`, cur() === me() ? '내가 먼저 굴린다' : '상대가 먼저 굴린다');
  await sleep(1400);
  while (t === token && S.players.some((p) => filled(p) < 12)) {
    const p = cur();
    S.rolls = 0;
    S.held = [false, false, false, false, false];
    S.pick = null;
    p.justK = null;
    S.players.forEach((q) => { q.aiPickK = null; });
    render();
    if (p.ai) await aiTurn(p, t);
    else await new Promise((r) => { humanResolve = r; });
    if (t !== token) return;
    await sleep(700);
    S.cur = 1 - S.cur;
  }
  if (t === token) finish();
}

async function rollDice() {
  S.busy = true;
  render();
  play('whoosh', { vol: 0.5 });
  const rolled = [];
  for (let i = 0; i < 5; i++) {
    if (S.held[i]) continue;
    S.dice[i] = 1 + rand(6);
    rolled.push(i);
    const el = $(`.die[data-i="${i}"]`);
    el.style.setProperty('--tx', `${rand(140) - 70}px`);
    el.style.animationDelay = `${rand(120)}ms`;
    el.classList.remove('rolling'); void el.offsetWidth;
    el.classList.add('rolling');
    setDie(i, S.dice[i], true);
  }
  // 판에 떨어지는 소리: 주사위마다 살짝 어긋나게 두어 번
  rolled.forEach((_, k) => {
    play('thud', { vol: 0.35, rate: 1.6, at: 0.45 + k * 0.03 });
    play('plank', { vol: 0.18, rate: 1.8, at: 0.78 + k * 0.025 });
  });
  await sleep(1150);
  S.rolls++;
  S.busy = false;
  render();
  // 좋은 패가 나오면 한마디
  const p = cur();
  if (score('yacht', S.dice)) { mood(p, 'smile'); say(p, '이것이 천하통일이다!'); }
  else if (score('lstr', S.dice) && !p.scores.lstr) { mood(p, 'smile'); say(p, '장사진이 펼쳐졌다!'); }
}

async function record(p, k) {
  const s = score(k, S.dice);
  const hadBonus = bonusOf(p);
  p.scores[k] = s;
  p.justK = k;
  p.aiPickK = null;
  S.pick = null;
  render();
  const cat = CATS.find((c) => c.k === k);
  if (k === 'yacht' && s) { play('bell1'); play('bell2', { at: 0.25 }); toast('天下統一', `천하통일! +${s}`); mood(p, 'smile', 2500); }
  else if (s >= 25) { play('coins'); toast(cat.name, `+${s}`); mood(p, 'smile'); }
  else if (s === 0) { play('miss', { vol: 0.6 }); mood(p, 'hurt'); say(p, p.ai ? '크윽… 버릴 수밖에.' : '아깝다…'); }
  else play('coins', { vol: 0.55 });
  if (!hadBonus && bonusOf(p)) { await sleep(500); play('heal'); toast('보너스!', `소계 ${BONUS_AT}점 달성 +${BONUS}`); }
}

/* ───────── 사람 입력 ───────── */

$('#dice').addEventListener('click', (e) => {
  const d = e.target.closest('.die');
  if (!d || !S || cur().ai || S.busy || S.rolls === 0 || S.rolls >= 3) return;
  const i = +d.dataset.i;
  S.held[i] = !S.held[i];
  play('select', { vol: 0.5, rate: S.held[i] ? 1.1 : 0.9 });
  render();
});
$('#rollBtn').addEventListener('click', () => {
  if (!S || cur().ai || S.busy || S.rolls >= 3 || S.held.every(Boolean)) return;
  rollDice();
});
$('#sheetBody').addEventListener('click', async (e) => {
  const td = e.target.closest('td.prev');
  if (!td || !S || cur().ai || S.busy) return;
  const k = td.dataset.k;
  if (S.pick !== k) { S.pick = k; play('click', { vol: 0.5 }); renderSheet(); $('#hint').textContent = '한 번 더 누르면 기록합니다.'; return; }
  S.busy = true;
  await record(me(), k);
  S.busy = false;
  const r = humanResolve; humanResolve = null;
  if (r) r();
});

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
  await sleep(500);
  if (Math.random() < 0.25) say(p, ['내 차례다.', '주사위여, 천명을 보여라!', '흠…'][rand(3)], 1400);
  for (let r = 0; r < 3; r++) {
    if (t !== token) return;
    await rollDice();
    if (t !== token) return;
    await sleep(650);
    if (r === 2) break;
    const keep = chooseHold(p, S.dice);
    if (keep.every(Boolean)) break; // 이대로가 가장 좋다
    // 하나씩 골라 잡는 모습을 보여 준다
    for (let i = 0; i < 5; i++) {
      if (S.held[i] === keep[i]) continue;
      S.held[i] = keep[i];
      play('select', { vol: 0.4 });
      render();
      await sleep(260);
    }
    await sleep(400);
  }
  if (t !== token) return;
  const k = bestCat(p, S.dice).k;
  p.aiPickK = k;
  renderSheet();
  await sleep(700);
  if (t !== token) return;
  await record(p, k);
}

/* ───────── 끝 ───────── */

function finish() {
  const [a, b] = S.players;
  const ta = totalOf(a);
  const tb = totalOf(b);
  const win = ta > tb ? a : tb > ta ? b : null;
  if (win) {
    const lose = win === a ? b : a;
    setPortrait(win, 'smile');
    setPortrait(lose, 'down');
    say(win, '천하는 나의 것이다!', 4000);
    play('bell1');
  }
  setTimeout(() => {
    openModal(`
      ${win ? `<img class="result-por" src="./portraits/${win.hero.id}_smile.jpg" alt="">` : ''}
      <h2>${win === a ? '승리!' : win ? '패배…' : '무승부'}</h2>
      <p class="sub">${esc(a.hero.name)} ${ta} : ${tb} ${esc(b.hero.name)}</p>
      <div class="row">
        <button class="primary" data-act="again">다시 하기</button>
        <button class="ghost" data-act="home">처음으로</button>
      </div>`);
  }, 1500);
}

/* ───────── 창 ───────── */

function openModal(html) {
  $('#modalSheet').innerHTML = html;
  $('#modal').hidden = false;
}
function closeModal() { $('#modal').hidden = true; }

function showStart() {
  token++;
  S = null;
  let pick = settings.hero && HEROES.some((h) => h.id === settings.hero) ? settings.hero : HEROES[rand(HEROES.length)].id;
  const paint = () => openModal(`
    <h1>天下骰</h1>
    <h2>천하 야추</h2>
    <p class="sub">다섯 주사위를 세 번까지 굴려 족보를 채우고, 열두 라운드 뒤 점수로 천하를 다툰다.</p>
    <div class="heroes">${HEROES.map((h) => `<button class="hero${h.id === pick ? ' on' : ''}" data-hero="${h.id}"><img src="./portraits/${h.id}.jpg" alt=""><span>${h.name}</span></button>`).join('')}</div>
    <div class="row">
      <button class="primary" data-act="start">출전</button>
      <button class="ghost" data-act="rules">규칙</button>
    </div>
    <p class="sub">상대 장수는 무작위로 정해집니다.</p>`);
  paint();
  $('#modalSheet').onclick = (e) => {
    const h = e.target.closest('[data-hero]');
    if (h) { pick = h.dataset.hero; play('select', { vol: 0.5 }); paint(); return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'start') { settings.hero = pick; saveSettings(); play('draw1'); newGame(pick); }
    if (a.dataset.act === 'rules') showRules(paint);
  };
}
function showRules(back) {
  openModal(`
    <h2>규칙</h2>
    <div class="rules">
      <p>차례마다 주사위 5개를 <b>최대 3번</b> 굴립니다. 굴린 뒤 남길 주사위를 눌러 잡아 두면(固) 나머지만 다시 굴립니다.</p>
      <p>굴린 뒤 언제든 점수표에서 <b>빈 족보 하나</b>를 골라 기록합니다. 맞지 않는 족보에 쓰면 0점입니다. 열두 칸을 다 채우면 끝납니다.</p>
      <p><b>일~육</b>의 소계가 ${BONUS_AT}점 이상이면 보너스 <b>+${BONUS}</b>.</p>
      ${CATS.filter((c) => !c.face).map((c) => `<p><b>${c.han} ${c.name}</b> — ${c.desc}</p>`).join('')}
      <p style="margin-top:14px;font-size:12px">출처 — 장수 초상·전장 그림: Animagine XL 4.0 으로 직접 만든 그림 · 효과음: Stable Audio Open 1.0 으로 직접 만든 소리 (Powered by Stability AI) · 배경 음악: silvermansound.com (CC BY 4.0)</p>
    </div>
    <div class="row"><button class="primary" data-act="back">돌아가기</button></div>`);
  $('#modalSheet').onclick = (e) => { if (e.target.closest('[data-act="back"]')) back(); };
}

$('#modal').addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (!a || !S) return;
  if (a.dataset.act === 'again') newGame(me().hero.id);
  if (a.dataset.act === 'home') showStart();
});
$('#menuBtn').addEventListener('click', () => {
  if (!S) return;
  openModal(`
    <h2>처음으로 돌아갈까요?</h2>
    <p class="sub">지금 판은 사라집니다.</p>
    <div class="row"><button class="primary" data-act="home2">처음으로</button><button class="ghost" data-act="stay">계속하기</button></div>`);
  $('#modalSheet').onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'home2') showStart();
    else closeModal();
  };
});
$('#musicBtn').addEventListener('click', () => { settings.music = !settings.music; saveSettings(); musicSync(); });
$('#soundBtn').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); musicSync(); });

buildDice();
document.body.style.setProperty('--field', `url("./bg/${FIELDS[rand(FIELDS.length)]}.jpg")`);
musicSync();
showStart();
