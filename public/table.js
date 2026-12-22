// table.js: วาดโต๊ะเกมจากข้อมูลที่ได้รับ ใช้เหมือนกันทั้งโหมดบอทและโหมดเพื่อน
// ไฟล์นี้ไม่ตัดสินกติกา แค่แสดงผลและส่งสิ่งที่ผู้เล่นกดออกไปทาง link
//
// link  = { move(msg), leave(), again(), isHost(), tag }
// state = { view, players, msLeft }  โดย view มาจาก GameLogic.viewFor()
const Table = (() => {
  const { ROLES, ACTIONS, LIMITS } = Rules;
  let link = null, state = null, queue = [], pumping = false, run = 0;
  let lastEvent = 0, deadline = null, log = [];
  let hidden = false, choosing = null, chosenCard = null, sending = false, askKey = '';

  // ---------- เปิดปิดโต๊ะ ----------
  function open(newLink) {
    close();
    link = newLink;
    $('roomTag').textContent = link.tag;
    $('seats').innerHTML = $('hand').innerHTML = $('ask').innerHTML = '';
    show('table');
  }
  function close() {
    run += 1;
    link = state = null;
    queue = []; log = []; lastEvent = 0; askKey = '';
    choosing = chosenCard = null;
    pumping = sending = hidden = false;
    closeSheet();
  }

  // ---------- รับข้อมูลใหม่ ----------
  // เก็บเข้าคิวแล้วเล่น animation ทีละเหตุการณ์ จะได้ตามทันแม้หลายอย่างเกิดติดกัน
  function push(next) {
    next.receivedAt = Date.now();
    queue.push(next);
    if (!pumping) pump();
  }
  async function pump() {
    const mine = run;
    pumping = true;
    while (queue.length) {
      const next = queue.shift();
      const { view } = next;
      const fresh = !state || view.seq < state.view.seq;
      if (fresh) {
        // เพิ่งเข้ามา: ถ้าเกมเพิ่งเริ่มให้เล่นฉากแจกการ์ด ถ้าเริ่มไปแล้วข้ามเรื่องเก่า
        lastEvent = view.seq === 1 ? 0 : view.events.at(-1).n;
        log = view.events.filter(e => e.n <= lastEvent).map(e => describe(e, view)).filter(Boolean);
        closeSheet();
        buildSeats(view);
      }
      for (const event of view.events) {
        if (event.n <= lastEvent) continue;
        lastEvent = event.n;
        const text = describe(event, view);
        if (text) log.push(text);
        if (!document.hidden && queue.length < 8) await play(event, view, text);
        if (mine !== run) return;
      }
      state = next;
      deadline = next.msLeft == null ? null : next.receivedAt + next.msLeft;
      render();
    }
    pumping = false;
  }
  async function idle() { while (pumping) await wait(60); }

  // ---------- ชื่อและข้อความ ----------
  const nameOf = (id, view) => id === view.meId ? 'คุณ' : view.players.find(p => p.id === id)?.name ?? '';
  const cardsLeft = p => p.cards.filter(c => !c.lost).length;
  function describe(e, view) {
    const who = nameOf(e.id, view);
    switch (e.type) {
      case 'deal': return 'แจกการ์ดคนละ 2 ใบ';
      case 'claim': {
        const a = ACTIONS[e.action], to = e.target ? `ใส่${nameOf(e.target, view)}` : '';
        return a.role ? `${who}อ้างเป็น${ROLES[a.role].name} ${a.name}${to}` : `${who}${a.name}${to}`;
      }
      case 'block': return `${who}ขวางด้วย${ROLES[e.role].name}`;
      case 'blocked': return 'ขวางสำเร็จ';
      case 'challenge': return `${who}ท้าพิสูจน์${nameOf(e.target, view)} ${e.honest ? `มี${ROLES[e.role].name}จริง` : 'จับบลัฟได้'}`;
      case 'lose': return `${who}เสีย${ROLES[e.role].name}${e.out ? ' และออกจากเกม' : ''}`;
      case 'swapped': return `${who}เปลี่ยนการ์ดแล้ว`;
      case 'left': return `${who}ออกจากห้อง`;
      case 'win': return `${who}ชนะ`;
      default: return '';
    }
  }

  // ---------- ที่นั่ง ----------
  const seatOf = id => id === $('dock').dataset.id ? $('dock') : $('seats').querySelector(`[data-id="${CSS.escape(id)}"]`);
  const purse = id => seatOf(id).querySelector('.coins');
  function buildSeats(view) {
    const i = view.players.findIndex(p => p.id === view.meId);
    const order = view.players.map((p, index) => ({ ...p, index }));
    const others = [...order.slice(i + 1), ...order.slice(0, i)];         // ตามเข็มนาฬิกาจากเรา
    $('seats').innerHTML = others.map(p => `
      <button class="seat" data-id="${esc(p.id)}">
        <span class="top">${token(p.name, p.index)}<span class="two">${cardHTML()}${cardHTML()}</span></span>
        <span class="nm">${esc(p.name)}</span>
        <span class="coins"><img src="assets/coin.svg" alt=""><b class="n">${LIMITS.startCoins}</b></span>
      </button>`).join('');
    $('dock').dataset.id = view.meId;
    $('myToken').outerHTML = token(order[i].name, i).replace('<span', '<span id="myToken"');
    $('myName').textContent = order[i].name;
    $('dock').querySelector('.n').textContent = LIMITS.startCoins;
    $('hand').innerHTML = [0, 1].map(k => `<button class="mine" data-i="${k}">${cardHTML()}</button>`).join('');
    askKey = '';
    layout();
  }
  // เดินตามเส้นขอบโต๊ะแล้วแบ่งระยะให้ทุกคนห่างเท่ากัน
  function layout() {
    const seats = [...$('seats').children];
    const W = $('arena').clientWidth, H = $('arena').clientHeight;
    if (!seats.length || !W) return;
    const rx = (W - seats[0].offsetWidth) / 2 - 2, ry = (H - seats[0].offsetHeight) / 2 - 2;
    const bend = seats.length > 7 && W < 800 ? 0.2 : 0.42;                 // คนเยอะบนมือถือ ใช้มุมเหลี่ยมให้ที่พอ
    const path = [];
    let length = 0;
    for (let deg = 150; deg <= 390; deg++) {                               // ซ้ายล่าง -> บน -> ขวาล่าง
      const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const x = W / 2 + rx * Math.sign(c) * Math.abs(c) ** bend, y = H / 2 + ry * Math.sign(s) * Math.abs(s) ** bend;
      const last = path.at(-1);
      if (last) length += Math.hypot(x - last.x, y - last.y);
      path.push({ x, y, length });
    }
    const n = seats.length, edge = n > 5 ? 0 : 0.5;
    seats.forEach((seat, i) => {
      const goal = length * (n === 1 ? 0.5 : (i + edge) / (n - 1 + edge * 2));
      const k = Math.max(1, path.findIndex(p => p.length >= goal - 0.01));
      const a = path[k - 1], b = path[k], t = (goal - a.length) / (b.length - a.length || 1);
      seat.style.left = a.x + (b.x - a.x) * t + 'px';
      seat.style.top = a.y + (b.y - a.y) * t + 'px';
    });
  }
  new ResizeObserver(layout).observe($('arena'));

  // ---------- กลางโต๊ะ ----------
  function stage(headline, role, caption, mark = '') {
    $('headline').textContent = headline;
    $('caption').textContent = caption;
    $('spot').className = mark;
    if (!role) { $('spot').innerHTML = ''; return; }
    $('spot').innerHTML = cardHTML() + '<span class="stamp"></span>';
    paintCard($('spot').firstChild, role);
  }
  function spotlight(ids, view) {
    for (const p of view.players) seatOf(p.id).classList.toggle('lit', ids.includes(p.id));
  }

  // ---------- เล่นเหตุการณ์ ----------
  async function play(e, view, text) {
    if (text) setAsk('wait|' + e.n, `<p>${esc(text)}</p>`);
    if (e.type === 'deal') {
      stage('แจกการ์ด', null, '');
      await Promise.all(view.players.map((p, i) => wait(i * 60).then(() => fly('mini', $('deck'), seatOf(p.id), 2))));
    } else if (e.type === 'claim') {
      const a = ACTIONS[e.action];
      spotlight([e.id, e.target], view);
      stage(nameOf(e.id, view), a.role, a.role ? `อ้างเป็น${ROLES[a.role].name} ${a.name}${e.target ? 'ใส่' + nameOf(e.target, view) : ''}` : `${a.name}${e.target ? 'ใส่' + nameOf(e.target, view) : ''}`);
      await wait(1000);
    } else if (e.type === 'block') {
      spotlight([e.id], view);
      stage(nameOf(e.id, view), e.role, `ขวางด้วย${ROLES[e.role].name}`);
      await wait(1000);
    } else if (e.type === 'challenge') {
      // พลิกการ์ดกลางโต๊ะ: คว่ำก่อน แล้วเฉลย
      spotlight([e.id, e.target], view);
      stage(`${nameOf(e.id, view)}ท้าพิสูจน์`, e.role, `${nameOf(e.target, view)}มี${ROLES[e.role].name}จริงไหม`);
      const card = $('spot').firstChild;
      await wait(500);
      paintCard(card, null);
      await wait(900);
      if (e.honest) paintCard(card, e.role);
      $('spot').className = e.honest ? 'honest' : 'bluff';
      $('spot').lastChild.textContent = e.honest ? 'มีจริง' : 'บลัฟ';
      $('caption').textContent = e.honest ? `${nameOf(e.id, view)}ต้องเสีย 1 ใบ` : `${nameOf(e.target, view)}ต้องเสีย 1 ใบ`;
      await wait(1500);
    } else if (e.type === 'coins') {
      await moveCoins(e);
    } else if (e.type === 'lose') {
      spotlight([e.id], view);
      const seat = seatOf(e.id);
      const card = seat.querySelectorAll('.card')[e.index];
      paintCard(card, null);
      await wait(200);
      paintCard(card, e.role, true);
      stage(nameOf(e.id, view), e.role, `เสีย${ROLES[e.role].name}${e.out ? ' หมดแผงแล้ว' : ''}`, 'gone');
      await wait(1400);
    } else if (e.type === 'draw') {
      await fly('mini', $('deck'), seatOf(e.id), e.count);
    } else if (e.type === 'swapped') {
      await fly('mini', seatOf(e.id), $('deck'), 2);
    } else if (e.type === 'blocked') {
      stage('ขวางสำเร็จ', null, 'คำสั่งนี้ไม่มีผล');
      await wait(900);
    } else if (e.type === 'left') {
      notice(text);
    }
  }
  async function moveCoins({ id, amount, otherId }) {
    const other = otherId ? purse(otherId) : $('bank');
    await fly('coin', amount > 0 ? other : purse(id), amount > 0 ? purse(id) : other, Math.min(Math.abs(amount), 7));
    bump(purse(id), amount);
    if (otherId) bump(other, -amount);
    await wait(250);
  }
  function bump(el, amount) {
    const n = el.querySelector('.n');
    n.textContent = Number(n.textContent) + amount;
    const float = document.createElement('i');
    float.className = 'float ' + (amount > 0 ? 'up' : 'down');
    float.textContent = (amount > 0 ? '+' : '−') + Math.abs(amount);
    el.append(float);
    setTimeout(() => float.remove(), 1100);
  }

  // ---------- วาดสถานะล่าสุด ----------
  function render() {
    const { view } = state;
    for (const p of view.players) {
      const el = seatOf(p.id), me = p.id === view.meId;
      const online = state.players?.find(x => x.id === p.id)?.online ?? true;
      el.classList.toggle('turn', view.phase !== 'over' && p.id === view.turnId);
      el.classList.toggle('out', cardsLeft(p) === 0);
      el.classList.toggle('off', !online);
      el.classList.toggle('think', !me && view.waiting.includes(p.id));
      el.querySelector('.n').textContent = p.coins;
      const cards = el.querySelectorAll('.card');
      p.cards.forEach((c, i) => paintCard(cards[i], me && hidden && !c.lost ? null : c.role, c.lost));
      if (!me) el.setAttribute('aria-label', `${p.name} ${p.coins} เหรียญ เหลือการ์ด ${cardsLeft(p)} ใบ${online ? '' : ' หลุดอยู่'}`);
    }
    $('deck').firstChild.textContent = view.deck;
    $('hideBtn').textContent = hidden ? 'ดูไพ่' : 'ซ่อนไพ่';
    if (view.phase === 'action') {
      spotlight([], view);
      stage(view.turnId === view.meId ? 'ตาของคุณ' : `ตาของ${nameOf(view.turnId, view)}`, null, log.at(-1) || '');
    }
    // เส้นเวลา
    const bar = $('clock').firstChild;
    const left = deadline ? deadline - Date.now() : 0;
    $('clock').classList.toggle('mine', Boolean(view.ask));
    bar.getAnimations().forEach(a => a.cancel());
    bar.style.width = '0';
    if (left > 0) bar.animate([{ width: '100%' }, { width: '0%' }], { duration: left, fill: 'forwards' });
    renderAsk();
    if (view.phase === 'over') showWinner();
  }

  // ---------- แถบคำสั่ง ----------
  function setAsk(key, html) {
    if (key === askKey) return false;
    askKey = key;
    $('ask').innerHTML = html;
    $('ask').className = key.split('|')[0];
    return true;
  }
  function renderAsk() {
    const { view } = state, { ask } = view;
    const me = view.players.find(p => p.id === view.meId);
    const targeting = Boolean(choosing) && ask?.type === 'action';
    if (ask?.type !== 'action') choosing = null;
    if (ask?.type !== 'lose') chosenCard = null;
    for (const p of view.players) if (p !== me) {
      const el = seatOf(p.id), ok = targeting && cardsLeft(p) > 0;
      el.classList.toggle('target', ok);
      el.disabled = !ok;
    }
    $('hand').querySelectorAll('.mine').forEach((el, i) => {
      el.classList.toggle('choose', ask?.type === 'lose' && !me.cards[i].lost);
      el.classList.toggle('chosen', chosenCard === i);
      el.disabled = ask?.type !== 'lose' || me.cards[i].lost;
    });

    if (!ask) {
      const names = view.waiting.map(id => nameOf(id, view));
      const text = view.phase === 'over' ? 'จบเกมแล้ว' : cardsLeft(me) === 0 ? 'แผงคุณปิดหมดแล้ว ดูเพื่อนเล่นต่อได้'
        : view.phase === 'action' ? `รอ${names[0]}เลือกคำสั่ง` : `รอ${names.slice(0, 3).join(' ')}${names.length > 3 ? ` และอีก ${names.length - 3} คน` : ''}`;
      return setAsk('wait|' + text, `<p>${esc(text)}</p>`);
    }
    const key = `${ask.type}|${view.seq}|${choosing}|${chosenCard}`;
    if (targeting) return setAsk('target|' + choosing, `<p>แตะคนที่จะ${ACTIONS[choosing].name}</p><button class="btn ghost" data-do="cancel">ยกเลิก</button>`);
    if (ask.type === 'action') return setAsk(key, Object.keys(ACTIONS).map(id => actionTile(id, me)).join('') + '<button class="act plain" data-do="guide"><b>ดูพลัง</b><small>ของทุกตัว</small></button>');
    if (ask.type === 'respond') return setAsk(key, `
      ${ask.canChallenge ? '<button class="btn hot" data-answer="challenge">ท้าพิสูจน์</button>' : ''}
      ${ask.blockRoles.map(r => `<button class="btn sun" data-answer="block" data-role="${r}">ขวางด้วย${ROLES[r].name}${me.cards.some(c => !c.lost && c.role === r) ? '' : '<small>บลัฟ</small>'}</button>`).join('')}
      <button class="btn" data-answer="pass">ปล่อยผ่าน</button>`);
    if (ask.type === 'lose') return setAsk(key, `<p>คุณเสีย 1 แผง แตะการ์ดของคุณที่จะปิด</p><button class="btn hot" data-do="lose" ${chosenCard === null ? 'disabled' : ''}>ปิดแผงนี้</button>`);
    if (ask.type === 'exchange' && setAsk(key, '<p>เลือกการ์ดที่จะเก็บ</p>')) pickExchange(ask, view.seq);
  }
  function actionTile(id, me) {
    const a = ACTIONS[id];
    const must = me.coins >= LIMITS.mustEvictAt && id !== 'evict';
    const short = (a.cost || 0) - me.coins;
    const real = !a.role || me.cards.some(c => !c.lost && c.role === a.role);
    return `<button class="act ${real ? '' : 'bluff'}" data-act="${id}" ${must || short > 0 ? 'disabled' : ''}>
      ${a.role ? `<img src="${art(a.role)}" alt="">` : '<img class="c" src="assets/coin.svg" alt="">'}
      <b>${a.name}</b><small>${must ? 'ต้องไล่ที่' : short > 0 ? `ขาด ${short}` : a.hint}</small>${real ? '' : '<i>บลัฟ</i>'}</button>`;
  }
  async function pickExchange(ask, seq) {
    const chosen = [];
    const ok = await openSheet(`<h2>เลือกเก็บ ${ask.keep} ใบ</h2><p>ที่เหลือคืนเข้ากอง</p>
      <div class="choices">${ask.roles.map((r, i) => `<button class="choice" data-i="${i}" aria-pressed="false"><img src="${art(r)}" alt=""><b>${ROLES[r].name}</b></button>`).join('')}</div>
      <button class="btn hot" data-value="ok" disabled>เก็บใบที่เลือก</button>`, {
      canClose: false,
      setup(box) {
        box.querySelector('.choices').onclick = event => {
          const el = event.target.closest('.choice');
          if (!el) return;
          const i = Number(el.dataset.i), at = chosen.indexOf(i);
          if (at >= 0) chosen.splice(at, 1); else chosen.push(i);
          if (chosen.length > ask.keep) chosen.shift();
          box.querySelectorAll('.choice').forEach((c, k) => c.setAttribute('aria-pressed', chosen.includes(k)));
          box.querySelector('[data-value=ok]').disabled = chosen.length !== ask.keep;
        };
      }
    });
    if (ok) send({ seq, keep: chosen });
  }
  async function send(msg) {
    if (sending || !link) return;
    sending = true;
    const mine = run;
    const { seq } = msg.seq ? msg : state.view;
    setAsk('wait|sent', '<p>ส่งแล้ว</p>');
    const result = await link.move({ ...msg, seq });
    if (mine !== run) return;
    sending = false;
    if (result?.error) { notice(result.error); if (!pumping) { askKey = ''; renderAsk(); } }
  }

  // ---------- การกด ----------
  $('ask').onclick = event => {
    const el = event.target.closest('button');
    if (!el || el.disabled || !state) return;
    const { act, answer, role } = el.dataset, what = el.dataset.do;
    if (act) {
      const rivals = state.view.players.filter(p => p.id !== state.view.meId && cardsLeft(p) > 0);
      if (!ACTIONS[act].target) send({ action: act });
      else if (rivals.length === 1) send({ action: act, target: rivals[0].id });
      else { choosing = act; renderAsk(); }
    } else if (answer) send({ answer, role });
    else if (what === 'cancel') { choosing = null; renderAsk(); }
    else if (what === 'guide') guide();
    else if (what === 'lose') send({ index: chosenCard });
  };
  $('seats').onclick = event => {
    const seat = event.target.closest('.seat');
    if (!seat || seat.disabled || !choosing) return;
    const action = choosing;
    choosing = null;
    renderAsk();
    send({ action, target: seat.dataset.id });
  };
  $('hand').onclick = event => {
    const el = event.target.closest('.mine');
    if (!el || el.disabled) return;
    chosenCard = Number(el.dataset.i);
    renderAsk();
  };
  $('hideBtn').onclick = () => { if (state) { hidden = !hidden; if (!pumping) render(); } };
  $('logBtn').onclick = () => openSheet(`<h2>บันทึก</h2><ol class="log">${[...log].reverse().map(t => `<li>${esc(t)}</li>`).join('')}</ol>`);
  $('guideBtn').onclick = guide;
  $('leaveBtn').onclick = async () => {
    if (await openSheet('<h2>ออกจากเกมไหม</h2><p>แผงของคุณจะปิดทั้งหมด</p><button class="btn hot" data-value="yes">ออกจากเกม</button>')) link?.leave();
  };

  function guide() {
    openSheet(`<h2>วิธีเล่น</h2>
      <p>ทุกคนมีการ์ดลับ 2 ใบ เหลือเปิดแผงเป็นคนสุดท้ายคือผู้ชนะ ในตาของคุณจะอ้างเป็นตัวไหนก็ได้แม้ไม่มีจริง</p>
      <p>โดนท้าแล้วไม่มี คุณเสีย 1 ใบ แต่ถ้ามีจริง คนท้าเสียแทน</p>
      <div class="roles">${Object.entries(ROLES).map(([k, r]) => `<div><img src="${art(k)}" alt=""><p><b>${r.name}</b>${r.power ? `<br>${r.power}` : ''}${r.guard ? `<br>${r.guard}` : ''}</p></div>`).join('')}</div>
      <p>ใครก็ทำได้: ขายของได้ 1 ขอทุนได้ 2 หรือจ่าย 7 ไล่ที่คนอื่น 1 แผง มี ${LIMITS.mustEvictAt} เหรียญขึ้นไปต้องไล่ที่</p>`);
  }
  async function showWinner() {
    const { view } = state;
    const i = view.players.findIndex(p => p.id === view.winner), w = view.players[i];
    const canAgain = link.isHost();
    if ($('sheet').querySelector('.win') && $('sheet').open) return;
    const yes = await openSheet(`<div class="win">${token(w.name, i)}<h2>${w.id === view.meId ? 'คุณชนะ' : esc(w.name) + 'ชนะ'}</h2>
      <p>แผงสุดท้ายที่ยังเปิดอยู่ในตลาด</p></div>
      ${canAgain ? `<button class="btn hot" data-value="again">${link.againLabel}</button>` : '<p class="center">รอหัวห้องเปิดรอบใหม่</p>'}
      <button class="btn" data-value="leave">กลับหน้าแรก</button>`, { canClose: false });
    if (yes === 'again') link?.again();
    if (yes === 'leave') link?.leave();
  }

  return { open, close, push, idle };
})();
