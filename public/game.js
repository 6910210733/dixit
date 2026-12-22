// game.js: ทุกอย่างที่ผู้เล่นมองเห็นและกดได้
// ไฟล์นี้ "ไม่ตัดสินกติกา" มันแค่วาด state และส่งคำสั่งออกไปทาง sendAction()

// ---------- 1. State: ข้อมูลที่หน้าจอนี้รู้ ----------
// การ์ดของคนอื่นมี role เป็น null เสมอ เพราะเราต้องไม่รู้
// ใน Phase 2 เซิร์ฟเวอร์จะส่งข้อมูลหน้าตาแบบนี้มาให้แทน demo.js
const state = {
  meId: 'p0',
  code: '',
  players: [],     // { id, name, color, coins, online, host, cards: [{ role, lost }] }
  turnId: null,
  deck: 0,
  log: []
};
let peeking = true;       // กำลังหงายดูการ์ดตัวเองอยู่ไหม
let choosing = null;      // คำสั่งที่กำลังรอเลือกเป้าหมาย

// ---------- 2. ตัวช่วยเล็ก ๆ ----------
const $ = id => document.getElementById(id);
const wait = ms => new Promise(done => setTimeout(done, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// ชื่อผู้เล่นเป็นข้อความจากคนอื่น ต้องแปลงก่อนใส่ลง HTML เสมอ กันคนแอบใส่โค้ด
const esc = text => String(text).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const player = id => state.players.find(p => p.id === id);
const me = () => player(state.meId);
const liveCards = p => p.cards.filter(c => !c.lost).length;
const isOut = p => p.cards.length > 0 && liveCards(p) === 0;
// ตัวอักษรบนฝาขวด: ข้ามสระหน้า เช่น "เมย์" ได้ "ม"
const initial = name => (name.replace(/^[เแโใไ]/, '')[0] || '?').toUpperCase();

function show(screenId) {
  for (const id of ['home', 'lobby', 'table']) $(id).hidden = id !== screenId;
  if (screenId === 'table') layoutSeats();
}

// ---------- 3. หน้าต่าง (dialog) ----------
// เปิดหน้าต่างแล้วรอจนผู้เล่นกดปุ่มที่มี data-value ได้ค่ากลับมาเป็นค่านั้น
// ถ้าปิดโดยไม่เลือก ได้ null
let sheetDone = null;
function openSheet(html, { canClose = true, setup } = {}) {
  closeSheet();
  const box = $('sheet');
  box.innerHTML = html + (canClose ? '<button class="btn line" data-value="">ปิด</button>' : '');
  box.dataset.canClose = canClose ? '1' : '';
  box.showModal();
  box.scrollTop = 0;
  if (setup) setup(box);
  return new Promise(done => { sheetDone = done; });
}
function closeSheet(value = null) {
  const done = sheetDone;
  sheetDone = null;
  if ($('sheet').open) $('sheet').close();
  if (done) done(value);
}
$('sheet').addEventListener('click', event => {
  const button = event.target.closest('[data-value]');
  if (button && !button.disabled) closeSheet(button.dataset.value || null);
  else if (event.target === $('sheet') && $('sheet').dataset.canClose) closeSheet();
});
$('sheet').addEventListener('cancel', event => {
  event.preventDefault();
  if ($('sheet').dataset.canClose) closeSheet();
});
// เบราว์เซอร์แจ้ง close ช้ากว่าคำสั่งปิด จึงต้องเช็กว่าไม่มีหน้าต่างใหม่เปิดมาแทนแล้ว
$('sheet').addEventListener('close', () => { if (sheetDone && !$('sheet').open) closeSheet(); });

// ---------- 4. การ์ด ----------
function cardHTML() {
  return '<span class="card"><span class="flip"><span class="back"></span><span class="front"><img alt=""><em></em></span></span></span>';
}
// ใส่ role = หงาย, ใส่ null = คว่ำ, lost = แผงปิดแล้ว
function paintCard(el, role, lost) {
  if (role) {
    el.querySelector('img').src = ROLES[role].img;
    el.querySelector('em').textContent = ROLES[role].name;
  }
  el.classList.toggle('open', Boolean(role));
  el.classList.toggle('lost', Boolean(lost));
}

// ---------- 5. ที่นั่งรอบโต๊ะ ----------
function buildSeats() {
  const others = turnOrderFromMe();
  $('seats').innerHTML = others.map(p => `
    <button class="seat" data-id="${esc(p.id)}">
      <span class="body">
        <span class="cap" style="--c:${esc(p.color)}">${esc(initial(p.name))}</span>
        <span class="two">${cardHTML()}${cardHTML()}</span>
        <span class="purse"><img src="assets/coin.svg" alt=""><b class="n"></b></span>
      </span>
      <span class="tag"><i class="dot"></i><span>${esc(p.name)}</span></span>
    </button>`).join('');
  $('myCards').innerHTML = cardHTML() + cardHTML();
  layoutSeats();
}
// เรียงคนอื่นตามเข็มนาฬิกา เริ่มจากคนถัดจากเรา
function turnOrderFromMe() {
  const i = state.players.findIndex(p => p.id === state.meId);
  return [...state.players.slice(i + 1), ...state.players.slice(0, i)];
}
// วางที่นั่งบนขอบถาด: เดินตามเส้นขอบแล้วแบ่งระยะให้เท่ากัน
function layoutSeats() {
  const seats = [...$('seats').children];
  const W = $('arena').clientWidth, H = $('arena').clientHeight;
  if (!seats.length || !W) return;
  const sw = seats[0].offsetWidth, sh = seats[0].offsetHeight;
  const rx = (W - sw) / 2 - 4, ry = (H - sh) / 2 - 4;
  const path = [];
  let length = 0;
  for (let deg = 148; deg <= 392; deg += 1) {       // ซ้ายล่าง -> บน -> ขวาล่าง
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const x = W / 2 + rx * Math.sign(c) * Math.abs(c) ** 0.38;
    const y = H / 2 + ry * Math.sign(s) * Math.abs(s) ** 0.38;
    const last = path[path.length - 1];
    if (last) length += Math.hypot(x - last.x, y - last.y);
    path.push({ x, y, length });
  }
  const n = seats.length;
  const edge = n > 6 ? 0 : 0.5;                      // คนน้อยให้ขยับเข้าหาด้านบน
  seats.forEach((seat, i) => {
    const goal = length * (n === 1 ? 0.5 : (i + edge) / (n - 1 + edge * 2));
    const k = Math.max(1, path.findIndex(p => p.length >= goal - 0.01));
    const a = path[k - 1], b = path[k];
    const t = (goal - a.length) / (b.length - a.length || 1);   // จุดที่แน่นอนระหว่าง a กับ b
    seat.style.left = a.x + (b.x - a.x) * t + 'px';
    seat.style.top = a.y + (b.y - a.y) * t + 'px';
  });
}
new ResizeObserver(layoutSeats).observe($('arena'));
const seatOf = id => id === state.meId ? $('mine') : $('seats').querySelector(`[data-id="${CSS.escape(id)}"]`);

// ---------- 6. วาดหน้าจอจาก state ----------
function render() {
  $('topCode').textContent = state.code;
  $('deckCount').textContent = `เหลือ ${state.deck} ใบ`;
  $('lastLog').textContent = state.log[0] || '';

  for (const p of state.players) {
    const el = seatOf(p.id);
    if (!el) continue;
    el.classList.toggle('turn', p.id === state.turnId);
    el.classList.toggle('out', isOut(p));
    el.querySelector('.purse .n').textContent = p.coins;
    const cards = el.querySelectorAll('.card');
    p.cards.forEach((card, i) => {
      const mineHidden = p.id === state.meId && !peeking && !card.lost;
      paintCard(cards[i], mineHidden ? null : card.role, card.lost);
    });
    if (p.id === state.meId) continue;
    el.classList.toggle('offline', !p.online);
    el.classList.toggle('target', Boolean(choosing) && !isOut(p));
    el.disabled = !choosing || isOut(p);
    el.setAttribute('aria-label', `${p.name} ${p.coins} เหรียญ เหลือ ${liveCards(p)} แผง${p.online ? '' : ' หลุดการเชื่อมต่อ'}`);
  }

  const mine = me();
  $('myName').textContent = mine.name;
  $('myCap').textContent = initial(mine.name);
  $('myCap').style.setProperty('--c', mine.color);
  $('peekBtn').textContent = peeking ? 'คว่ำการ์ด' : 'แอบดูการ์ด';

  const myTurn = state.turnId === state.meId;
  $('actBtn').disabled = !myTurn && !choosing;
  $('actBtn').textContent = choosing ? 'ยกเลิก' : myTurn ? 'เลือกคำสั่ง' : 'รอตาของคุณ';
  const turn = player(state.turnId);
  $('turnText').textContent = choosing ? `แตะคนที่จะ${ACTIONS[choosing].name}` : !turn ? '' : myTurn ? 'ตาของคุณ' : `ตาของ${turn.name}`;
}

function addLog(text) {
  state.log.unshift(text);
  $('lastLog').textContent = text;
}

function renderLobby() {
  $('lobbyCode').textContent = state.code;
  $('lobbyCount').textContent = `ผู้เล่น ${state.players.length} จาก 10 คน`;
  $('lobbyList').innerHTML = state.players.map(p => `
    <li><span class="cap" style="--c:${esc(p.color)}">${esc(initial(p.name))}</span>
      <b>${esc(p.name)}${p.id === state.meId ? ' (คุณ)' : ''}</b>
      ${p.host ? '<span class="host">หัวห้อง</span>' : ''}
      <span class="soft">${p.online ? 'พร้อม' : 'หลุด'}</span></li>`).join('');
  const isHost = me().host;
  $('startBtn').hidden = !isHost;
  $('startBtn').disabled = state.players.length < 2;
  $('lobbyHint').textContent = isHost
    ? 'ส่งรหัสให้เพื่อน แล้วกดเริ่มเมื่อมาครบอย่างน้อย 2 คน'
    : 'รอหัวห้องกดเริ่มเกม';
}

// ---------- 7. Animation ----------
// ให้รูปบินจากจุดหนึ่งไปอีกจุดหนึ่ง ใช้กับทั้งเหรียญและการ์ด
async function fly(kind, from, to, count) {
  if (calm() || !from || !to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const jobs = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i');
    el.className = 'fly ' + kind;
    document.body.append(el);
    const x1 = a.x + a.width / 2 - el.offsetWidth / 2, y1 = a.y + a.height / 2 - el.offsetHeight / 2;
    const x2 = b.x + b.width / 2 - el.offsetWidth / 2, y2 = b.y + b.height / 2 - el.offsetHeight / 2;
    const run = el.animate([
      { transform: `translate(${x1}px,${y1}px)` },
      { transform: `translate(${(x1 + x2) / 2}px,${Math.min(y1, y2) - 30}px) scale(1.25)` },
      { transform: `translate(${x2}px,${y2}px)` }
    ], { duration: 520, delay: i * 90, easing: 'ease-in-out', fill: 'both' });
    jobs.push(run.finished.finally(() => el.remove()));
  }
  await Promise.all(jobs);
}
// เปลี่ยนเหรียญพร้อม animation: จำนวนบวก = ได้, ลบ = เสีย
// otherId คือผู้เล่นอีกฝั่ง ถ้าไม่ใส่คือกองกลาง
async function moveCoins(id, amount, otherId) {
  if (!amount) return;
  const purse = seatOf(id).querySelector('.purse');
  const other = otherId ? seatOf(otherId).querySelector('.purse') : $('bank');
  await fly('coin', amount > 0 ? other : purse, amount > 0 ? purse : other, Math.min(Math.abs(amount), 7));
  player(id).coins += amount;
  floatText(purse, amount);
  if (otherId) { player(otherId).coins -= amount; floatText(other, -amount); }
  render();
}
function floatText(purse, amount) {
  const note = document.createElement('i');
  note.className = 'plus ' + (amount > 0 ? 'up' : 'down');
  note.textContent = (amount > 0 ? '+' : '−') + Math.abs(amount);
  purse.append(note);
  setTimeout(() => note.remove(), 1200);
}
let bannerTimer;
function banner(text, tone = '') {
  clearTimeout(bannerTimer);
  $('banner').textContent = text;
  $('banner').className = 'on ' + tone;
  bannerTimer = setTimeout(() => { $('banner').className = tone; }, 2300);
}

// ---------- 8. หน้าต่างของเกม ----------
// เลือกคำสั่ง: ปุ่มที่ใช้ไม่ได้จะบอกเหตุผล
function askAction() {
  const coins = me().coins;
  const button = ([id, a]) => {
    let why = '';
    if (coins >= MUST_EVICT_AT && id !== 'evict') why = `มี ${MUST_EVICT_AT} เหรียญขึ้นไป ต้องไล่ที่`;
    else if (a.cost > coins) why = `ขาดอีก ${a.cost - coins} เหรียญ`;
    const have = a.role && me().cards.some(c => c.role === a.role && !c.lost);
    return `<button class="action" data-value="${id}" ${why ? 'disabled' : ''}>
      ${a.role ? `<img src="${ROLES[a.role].img}" alt="">` : '<img class="plain" src="assets/coin.svg" alt="">'}
      <span><b>${a.name}</b><small>${why || a.desc}</small>
      ${a.role ? `<small class="${have ? 'true' : 'bluff'}">${have ? 'คุณมีการ์ดนี้' : 'บลัฟ คุณไม่มี' + ROLES[a.role].name}</small>` : ''}</span>
      ${a.cost ? `<span class="price">${a.cost}<img src="assets/coin.svg" alt="เหรียญ"></span>` : ''}</button>`;
  };
  const all = Object.entries(ACTIONS);
  return openSheet(`<h2>เลือกคำสั่ง</h2>
    <h3>ทำได้ทุกคน</h3><div class="actions">${all.filter(([, a]) => !a.role).map(button).join('')}</div>
    <h3>ต้องอ้างตัวละคร อาจโดนท้าพิสูจน์</h3><div class="actions">${all.filter(([, a]) => a.role).map(button).join('')}</div>`);
}

// มีคนประกาศคำสั่งหรือขวางเรา: ท้า ขวาง หรือปล่อยผ่าน
// คืนค่า 'challenge', 'block:<role>' หรือ 'pass' (หมดเวลา = ปล่อยผ่าน)
async function askResponse({ title, text, role, canChallenge, blockRoles = [], seconds = 15 }) {
  let timer;
  const answer = await openSheet(`
    <div class="claim">${role ? `<img src="${ROLES[role].img}" alt="">` : ''}<div><h2>${esc(title)}</h2><p>${esc(text)}</p></div></div>
    <div class="clock"><i style="animation-duration:${seconds}s"></i></div><p class="soft">ตอบภายใน <b id="left">${seconds}</b> วินาที</p>
    <div class="stack">
      ${canChallenge ? '<button class="btn red" data-value="challenge">ท้าพิสูจน์</button>' : ''}
      ${blockRoles.map(r => `<button class="btn gold" data-value="block:${r}">ขวางด้วย${ROLES[r].name}</button>`).join('')}
      <button class="btn line" data-value="pass">ปล่อยผ่าน</button>
    </div>`, {
    canClose: false,
    setup(box) {
      let left = seconds;
      timer = setInterval(() => {
        left -= 1;
        box.querySelector('#left').textContent = left;
        if (left <= 0) closeSheet('pass');
      }, 1000);
    }
  });
  clearInterval(timer);
  return answer || 'pass';
}

// เลือกการ์ดตามจำนวนที่กำหนด ใช้ทั้งตอนเสียแผงและตอนเปลี่ยนหน้า คืนค่าเป็นลำดับที่เลือก เช่น [0, 2]
async function pickCards({ title, text, roles, count, confirm }) {
  const chosen = [];
  const answer = await openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="choices">${roles.map((r, i) => `<button class="choice" data-i="${i}" aria-pressed="false"><img src="${ROLES[r].img}" alt=""><span>${ROLES[r].name}</span></button>`).join('')}</div>
    <button class="btn" data-value="ok" disabled>${esc(confirm)}</button>`, {
    canClose: false,
    setup(box) {
      box.querySelector('.choices').onclick = event => {
        const el = event.target.closest('.choice');
        if (!el) return;
        const i = Number(el.dataset.i), at = chosen.indexOf(i);
        if (at >= 0) chosen.splice(at, 1); else chosen.push(i);
        if (chosen.length > count) chosen.shift();
        box.querySelectorAll('.choice').forEach((c, k) => c.setAttribute('aria-pressed', chosen.includes(k)));
        box.querySelector('[data-value=ok]').disabled = chosen.length !== count;
      };
    }
  });
  return answer ? chosen : null;
}

function showRules() {
  openSheet(`<h2>กติกาย่อ</h2>
    <p>ทุกคนมีแผง 2 แผง คือการ์ดคว่ำ 2 ใบ และเงิน 2 เหรียญ ใครเหลือแผงเปิดเป็นคนสุดท้ายชนะ</p>
    <p>ในตาของคุณเลือก 1 คำสั่ง จะอ้างเป็นตัวละครไหนก็ได้แม้ไม่มีการ์ดจริง ถ้าโดนท้าแล้วไม่มี คุณเสีย 1 แผง ถ้ามีจริง คนท้าเสียแทน</p>
    <p>มี ${MUST_EVICT_AT} เหรียญขึ้นไปต้องไล่ที่เท่านั้น</p>
    <div class="roles">${Object.values(ROLES).map(r => `<div><img src="${r.img}" alt=""><span><b>${r.name}</b>${r.power ? `<small>${r.power}</small>` : ''}${r.guard ? `<small>${r.guard}</small>` : ''}</span></div>`).join('')}</div>`);
}
function showLog() {
  openSheet(`<h2>บันทึกเกม</h2><ol class="log">${state.log.map(t => `<li>${esc(t)}</li>`).join('') || '<li>ยังไม่มีเหตุการณ์</li>'}</ol>`);
}

// ---------- 9. ปุ่มต่าง ๆ ----------
$('fan').innerHTML = Object.values(ROLES).map(r => `<img src="${r.img}" alt="">`).join('');
try { $('nameInput').value = localStorage.getItem('talat-name') || ''; } catch { /* บางเบราว์เซอร์ปิดไว้ ข้ามได้ */ }

function readName() {
  const name = $('nameInput').value.trim();
  $('homeError').textContent = name ? '' : 'ใส่ชื่อก่อน เพื่อนจะได้รู้ว่าเป็นคุณ';
  if (!name) $('nameInput').focus();
  else try { localStorage.setItem('talat-name', name); } catch { /* ข้ามได้ */ }
  return name;
}
$('createBtn').onclick = () => { const name = readName(); if (name) createRoom(name); };
$('homeForm').onsubmit = event => {
  event.preventDefault();
  const name = readName();
  if (!name) return;
  const code = $('codeInput').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) {
    $('homeError').textContent = 'รหัสห้องต้องเป็นอังกฤษหรือตัวเลข 4 ตัว';
    $('codeInput').focus();
    return;
  }
  joinRoom(name, code);
};
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(state.code); $('copyBtn').textContent = 'คัดลอกแล้ว'; }
  catch { $('copyBtn').textContent = 'คัดลอกไม่ได้'; }
  setTimeout(() => { $('copyBtn').textContent = 'คัดลอก'; }, 1500);
};
$('lobbyLeave').onclick = () => leaveRoom();
$('startBtn').onclick = () => startGame();
$('rulesBtn').onclick = showRules;
$('logBtn').onclick = showLog;
$('leaveBtn').onclick = async () => {
  const yes = await openSheet('<h2>ออกจากห้องไหม</h2><p>เกมรอบนี้จะจบสำหรับคุณ</p><button class="btn red" data-value="yes">ออกจากห้อง</button>');
  if (yes) leaveRoom();
};
$('peekBtn').onclick = () => { peeking = !peeking; render(); };
$('actBtn').onclick = async () => {
  if (choosing) { choosing = null; render(); return; }
  const id = await askAction();
  if (!id) return;
  if (ACTIONS[id].target) { choosing = id; render(); }
  else sendAction(id, null);
};
$('seats').onclick = event => {
  const seat = event.target.closest('.seat');
  if (!seat || !choosing || seat.disabled) return;
  const id = choosing;
  choosing = null;
  render();
  sendAction(id, seat.dataset.id);
};
