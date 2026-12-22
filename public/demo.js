// demo.js: "เซิร์ฟเวอร์ปลอม" ใช้เฉพาะ Phase 1 เพื่อให้ลองหน้าจอได้โดยยังไม่มีเซิร์ฟเวอร์
// Phase 2 จะลบไฟล์นี้ทิ้ง แล้วให้ 5 ฟังก์ชันนี้คุยกับ Socket.IO แทน:
//   createRoom, joinRoom, leaveRoom, startGame, sendAction

const DEMO_NAMES = ['มิ้นต์', 'โอ๊ต', 'แพรว', 'เจมส์', 'ฟ้า', 'บอส', 'ไอซ์', 'นุ่น', 'กัน'];
const DEMO_COLORS = ['#d93a4a', '#12908e', '#7a3f86', '#c47400', '#2f7d4f', '#c2447f', '#3a63cf', '#7b5a3a', '#4b5575', '#a33b1f'];
const pickOne = list => list[Math.floor(Math.random() * list.length)];
const randomRole = () => pickOne(Object.keys(ROLES));

let session = 0;        // เพิ่มทุกครั้งที่เริ่มใหม่หรือออก เพื่อหยุดเหตุการณ์ที่ค้างอยู่
let busy = false;       // มีเหตุการณ์กำลังเล่นอยู่
const STOP = {};

// ครอบทุกเหตุการณ์: กันกดซ้ำ และหยุดเงียบ ๆ ถ้าเริ่มเกมใหม่กลางคัน
async function play(story) {
  if (busy) return;
  busy = true;
  const mine = session;
  const step = async job => {
    const result = await job;
    if (mine !== session) throw STOP;
    return result;
  };
  try { await story(step); }
  catch (error) { if (error !== STOP) throw error; }
  finally { if (mine === session) busy = false; }
}
function resetDemo() {
  session += 1;
  busy = false;
  choosing = null;
  closeSheet();
}

// ---------- ห้อง ----------
function makePlayers(name, count, iAmHost) {
  const list = [{ id: 'p0', name, host: iAmHost }];
  const friends = DEMO_NAMES.filter(n => n !== name);
  for (let i = 1; i < count; i++) list.push({ id: 'p' + i, name: friends[i - 1] || 'ผู้เล่น ' + (i + 1), host: !iAmHost && i === 1 });
  state.players = list.map((p, i) => ({ ...p, color: DEMO_COLORS[i], coins: 2, online: true, cards: [] }));
}
function createRoom(name) {
  resetDemo();
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // ตัด O 0 I 1 L ที่อ่านสับสน
  state.code = Array.from({ length: 4 }, () => pickOne([...letters])).join('');
  makePlayers(name, 5, true);
  renderLobby();
  show('lobby');
}
async function joinRoom(name, code) {
  resetDemo();
  state.code = code;
  makePlayers(name, 5, false);
  renderLobby();
  show('lobby');
  const mine = session;
  await wait(2500);                                        // ทำเหมือนหัวห้องกดเริ่ม
  if (mine === session) startGame();
}
function leaveRoom() {
  resetDemo();
  show('home');
}

// ---------- แจกการ์ด ----------
function startGame() {
  resetDemo();
  const count = state.players.length;
  for (const p of state.players) {
    p.coins = 2;
    p.online = true;
    // การ์ดของเพื่อนเป็น null: หน้าจอเราไม่รู้ว่าเขามีอะไร
    p.cards = [0, 1].map(() => ({ role: null, lost: false }));
  }
  state.deck = copiesPerRole(count) * 5 - count * 2;
  state.turnId = null;
  state.log = [];
  peeking = true;
  show('table');
  buildSeats();
  render();
  play(async step => {
    addLog('แจกการ์ดคนละ 2 ใบ และ 2 เหรียญ');
    await step(Promise.all(state.players.map((p, i) => wait(calm() ? 0 : i * 70).then(() => fly('mini', $('deck'), seatOf(p.id), 2)))));
    me().cards = [{ role: randomRole(), lost: false }, { role: randomRole(), lost: false }];
    render();
    await step(wait(500));
    state.turnId = state.meId;
    render();
  });
}

// ---------- เหตุการณ์ย่อย ----------
async function loseCard(step, id) {
  const p = player(id);
  const alive = p.cards.map((c, i) => i).filter(i => !p.cards[i].lost);
  if (!alive.length) return;
  let index = alive[0];
  if (id === state.meId) {
    if (alive.length > 1) {
      const picked = await step(pickCards({ title: 'คุณเสีย 1 แผง', text: 'เลือกแผงที่จะปิด การ์ดนี้จะหงายให้ทุกคนเห็น', roles: alive.map(i => p.cards[i].role), count: 1, confirm: 'ปิดแผงนี้' }));
      if (picked) index = alive[picked[0]];
    }
  } else {
    p.cards[index].role = randomRole();
  }
  p.cards[index].lost = true;
  render();
  addLog(`${p.name}ปิดแผง${ROLES[p.cards[index].role].name}`);
  banner(`${p.name}เสีย 1 แผง`, 'bad');
  await step(wait(1300));
  if (isOut(p)) { addLog(`${p.name}ออกจากเกม`); }
}
const friendsAlive = () => state.players.filter(p => p.id !== state.meId && !isOut(p));
async function checkEnd() {
  const won = friendsAlive().length === 0;
  if (!won && !isOut(me())) return false;
  state.turnId = null;
  render();
  showEnd(won ? me() : pickOne(friendsAlive()));
  return true;
}
async function showEnd(winner) {
  const again = await openSheet(`<div class="win"><span class="cap" style="--c:${esc(winner.color)}">${esc(initial(winner.name))}</span>
    <h2>${esc(winner.name)}ชนะ</h2><p>แผงสุดท้ายที่ยังเปิดอยู่ในตลาด</p></div><button class="btn" data-value="again">เล่นอีกรอบ</button>`);
  if (again) startGame();
}
async function applyAction(step, fromId, actionId, targetId) {
  const a = ACTIONS[actionId];
  if (a.gain) await step(moveCoins(fromId, a.gain));
  if (actionId === 'pick') await step(moveCoins(fromId, Math.min(2, player(targetId).coins), targetId));
  if (actionId === 'evict' || actionId === 'dig') await step(loseCard(step, targetId));
}

// ---------- ตาของเรา ----------
function sendAction(actionId, targetId) {
  if (state.turnId !== state.meId) return;
  play(async step => {
    const a = ACTIONS[actionId];
    state.turnId = null;
    render();
    const text = `${me().name}${a.name}${targetId ? 'ใส่' + player(targetId).name : ''}`;
    addLog(text);
    banner(text);
    await step(wait(900));
    if (a.cost) await step(moveCoins(state.meId, -a.cost));
    if (actionId === 'swap') {
      const mine = me().cards.filter(c => !c.lost);
      const pool = [...mine.map(c => c.role), randomRole(), randomRole()];
      const keep = await step(pickCards({ title: 'เปลี่ยนหน้า', text: `เลือกเก็บ ${mine.length} ใบ ที่เหลือคืนกอง`, roles: pool, count: mine.length, confirm: 'เก็บการ์ดที่เลือก' }));
      if (keep) mine.forEach((c, i) => { c.role = pool[keep[i]]; });
      render();
    } else await applyAction(step, state.meId, actionId, targetId);
    if (await checkEnd()) return;
    await friendTurn(step);
  });
}

// ---------- ตาของเพื่อนตัวอย่าง ----------
async function friendTurn(step, forced) {
  const friend = pickOne(friendsAlive());
  state.turnId = friend.id;
  render();
  await step(wait(800));
  let actionId = forced || pickOne(['rent', 'rent', 'fund', 'pick', 'dig']);
  if (actionId === 'dig' && friend.coins < 3) actionId = 'rent';
  if (friend.coins >= 7) actionId = 'evict';
  const a = ACTIONS[actionId];
  const targetId = a.target ? state.meId : null;
  const text = `${friend.name}${a.role ? 'อ้างเป็น' + ROLES[a.role].name + ' ' : ''}${a.name}${targetId ? 'ใส่คุณ' : ''}`;
  addLog(text);
  if (actionId === 'evict') {
    banner(text, 'bad');
    await step(moveCoins(friend.id, -7));
    await loseCard(step, state.meId);
  } else {
    const answer = await step(askResponse({ title: text, text: a.desc, role: a.role, canChallenge: Boolean(a.role), blockRoles: a.blockedBy }));
    if (answer === 'challenge') {
      const failed = await challenge(step, friend, a.role);
      if (!failed && !isOut(me())) {
        if (a.cost) await step(moveCoins(friend.id, -a.cost));
        await applyAction(step, friend.id, actionId, targetId);
      }
    } else {
      if (a.cost) await step(moveCoins(friend.id, -a.cost));
      if (answer.startsWith('block:')) {
        const line = `คุณขวางด้วย${ROLES[answer.slice(6)].name}`;
        addLog(line);
        banner(line, 'good');
        await step(wait(1300));
      } else await applyAction(step, friend.id, actionId, targetId);
    }
  }
  if (await checkEnd()) return;
  state.turnId = state.meId;
  render();
}
// เราท้าเพื่อน: เปิดการ์ดพิสูจน์ คืนค่า true ถ้าเขาบลัฟ
async function challenge(step, friend, role) {
  addLog(`คุณท้าพิสูจน์${friend.name}`);
  banner(`ท้าพิสูจน์${friend.name}`, 'bad');
  await step(wait(1100));
  if (Math.random() < 0.5) {
    addLog(`${friend.name}บลัฟ ไม่มี${ROLES[role].name}`);
    banner('จับบลัฟได้', 'good');
    await step(wait(900));
    await loseCard(step, friend.id);
    return true;
  }
  const card = friend.cards.find(c => !c.lost);
  card.role = role;                                       // หงายให้ดู
  render();
  addLog(`${friend.name}มี${ROLES[role].name}จริง`);
  banner(`${friend.name}มีจริง`, 'bad');
  await step(wait(1700));
  card.role = null;                                       // เก็บคืนกองแล้วจั่วใบใหม่
  render();
  await loseCard(step, state.meId);
  return false;
}

// ---------- แผง "ลอง UI" ----------
$('demoBtn').onclick = async () => {
  if (busy) { banner('รอเหตุการณ์นี้จบก่อน'); return; }
  const pick = await openSheet(`<h2>ลอง UI</h2><p>เครื่องมือของ Phase 1 เพื่อนในห้องเป็นตัวละครสมมติ</p>
    <label for="demoCount">จำนวนผู้เล่น <b id="demoN">${state.players.length}</b> คน</label>
    <input type="range" id="demoCount" min="2" max="10" value="${state.players.length}">
    <div class="stack">
      <button class="btn" data-value="deal">แจกใหม่ตามจำนวนนี้</button>
      <button class="btn line" data-value="claim">เพื่อนอ้างตัวละคร</button>
      <button class="btn line" data-value="attack">เพื่อนล้วงกระเป๋าคุณ</button>
      <button class="btn line" data-value="blocked">เพื่อนขวางคุณ</button>
      <button class="btn line" data-value="lose">คุณเสีย 1 แผง</button>
      <button class="btn line" data-value="rich">ให้คุณมี 10 เหรียญ</button>
      <button class="btn line" data-value="net">เพื่อนหลุดหรือกลับมา</button>
      <button class="btn line" data-value="end">หน้าผู้ชนะ</button>
    </div>`, {
    setup(box) { box.querySelector('#demoCount').oninput = e => { box.querySelector('#demoN').textContent = demoCount = Number(e.target.value); }; }
  });
  const count = demoCount || state.players.length;
  demoCount = 0;
  if (pick === 'deal') { makePlayers(me().name, count, me().host); startGame(); return; }
  if (!pick || busy) return;
  if (pick === 'net') {
    const p = pickOne(state.players.filter(x => x.id !== state.meId));
    p.online = !p.online;
    addLog(`${p.name}${p.online ? 'กลับเข้าห้อง' : 'หลุดการเชื่อมต่อ'}`);
    banner(`${p.name}${p.online ? 'กลับมาแล้ว' : 'หลุดการเชื่อมต่อ'}`);
    render();
  }
  if (pick === 'end') showEnd(me());
  if (isOut(me()) || !friendsAlive().length) return;      // เกมจบแล้ว ต้องแจกใหม่ก่อน
  if (pick === 'claim') play(step => friendTurn(step, 'rent'));
  if (pick === 'attack') play(step => friendTurn(step, 'pick'));
  if (pick === 'lose') play(async step => { await loseCard(step, state.meId); await checkEnd(); });
  if (pick === 'rich') play(step => step(moveCoins(state.meId, 10 - me().coins)));
  if (pick === 'blocked') play(async step => {
    const friend = pickOne(friendsAlive());
    const text = `${friend.name}ขวางด้วยเถ้าแก่คางคก`;
    addLog(text);
    const answer = await step(askResponse({ title: text, text: 'คุณขอทุนตลาด 2 เหรียญ จะยอมหรือท้าว่าเขาไม่มีเถ้าแก่คางคก', role: 'toad', canChallenge: true }));
    if (answer === 'challenge') {
      const bluff = await challenge(step, friend, 'toad');
      if (bluff) await step(moveCoins(state.meId, 2));
    } else { addLog('คุณยอมให้ขวาง'); banner('คำสั่งถูกขวาง', 'bad'); }
    await checkEnd();
  });
};
let demoCount = 0;
