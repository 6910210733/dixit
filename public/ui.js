// ui.js: ตัวช่วยที่ทุกหน้าใช้ร่วมกัน
const $ = id => document.getElementById(id);
const wait = ms => new Promise(done => setTimeout(done, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// ชื่อมาจากผู้เล่นคนอื่น ต้องแปลงก่อนใส่ลง HTML เสมอ กันคนแอบใส่โค้ด
const esc = text => String(text).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const art = role => `assets/${role}.svg`;

const COLORS = ['#e2483d', '#d97400', '#5f8f00', '#7b4bb3', '#d6457f', '#1f7fbf', '#8d5f3c', '#14857a', '#56628f', '#a8286e'];
// ตัวอักษรบนร่ม: ข้ามสระหน้า เช่น "เมย์" ได้ "ม"
const initial = name => (name.replace(/^[เแโใไ]/, '')[0] || '?').toUpperCase();
const token = (name, index) => `<span class="token" style="--c:${COLORS[index % COLORS.length]}"><i>${esc(initial(name))}</i></span>`;

function show(screenId) {
  for (const id of ['home', 'lobby', 'table']) $(id).hidden = id !== screenId;
  scrollTo(0, 0);
}

let noticeTimer;
function notice(text, stay = false) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').classList.toggle('on', Boolean(text));
  if (text && !stay) noticeTimer = setTimeout(() => $('notice').classList.remove('on'), 2600);
}

// จำค่าเล็ก ๆ ไว้ในเบราว์เซอร์ บางเครื่องปิดไว้ จึงต้องกันพลาด
const memory = {
  get(store, key) { try { return JSON.parse(window[store].getItem('talat-' + key)); } catch { return null; } },
  set(store, key, value) {
    try { if (value === null) window[store].removeItem('talat-' + key); else window[store].setItem('talat-' + key, JSON.stringify(value)); } catch { /* ข้ามได้ */ }
  }
};

// ---------- หน้าต่าง ----------
// เปิดแล้วรอจนผู้เล่นกดปุ่มที่มี data-value ได้ค่านั้นกลับมา ปิดเฉย ๆ ได้ null
let sheetDone = null;
function openSheet(html, { canClose = true, setup } = {}) {
  closeSheet();
  const box = $('sheet');
  box.innerHTML = html + (canClose ? '<button class="btn ghost" data-value="">ปิด</button>' : '');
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
  if (button) closeSheet(button.dataset.value || null);
  else if (event.target === $('sheet') && $('sheet').dataset.canClose) closeSheet();
});
$('sheet').addEventListener('cancel', event => {
  event.preventDefault();
  if ($('sheet').dataset.canClose) closeSheet();
});

// ---------- การ์ด ----------
const cardHTML = () => '<span class="card"><span class="flip"><span class="back"></span><span class="front"><img alt=""><em></em></span></span></span>';
// ใส่ role = หงาย, null = คว่ำ, lost = แผงปิดแล้ว
function paintCard(el, role, lost = false) {
  if (role && el.dataset.role !== role) {
    el.dataset.role = role;
    el.querySelector('img').src = art(role);
    el.querySelector('em').textContent = Rules.ROLES[role].name;
  }
  el.classList.toggle('open', Boolean(role));
  el.classList.toggle('lost', lost);
}

// ให้เหรียญหรือการ์ดบินจากจุดหนึ่งไปอีกจุดหนึ่ง
async function fly(kind, from, to, count) {
  if (calm() || document.hidden || !from || !to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  await Promise.all(Array.from({ length: count }, (_, i) => {
    const el = document.createElement('i');
    el.className = 'fly ' + kind;
    document.body.append(el);
    const w = el.offsetWidth / 2, h = el.offsetHeight / 2;
    const x1 = a.x + a.width / 2 - w, y1 = a.y + a.height / 2 - h, x2 = b.x + b.width / 2 - w, y2 = b.y + b.height / 2 - h;
    return el.animate([
      { transform: `translate(${x1}px,${y1}px) rotate(0)` },
      { transform: `translate(${(x1 + x2) / 2}px,${Math.min(y1, y2) - 26}px) rotate(160deg) scale(1.3)` },
      { transform: `translate(${x2}px,${y2}px) rotate(360deg)` }
    ], { duration: 480, delay: i * 80, easing: 'ease-in-out', fill: 'both' }).finished.finally(() => el.remove());
  }));
}
