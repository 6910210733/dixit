// gameLogic.js: กติกาทั้งหมดของเกม ไม่รู้จักหน้าจอและไม่รู้จักอินเทอร์เน็ต
// โหมดเพื่อน: เซิร์ฟเวอร์เป็นคนรันไฟล์นี้  โหมดบอท: เบราว์เซอร์ของผู้เล่นรันเอง
//
// ลำดับของหนึ่งตา (game.phase)
//   action   รอเจ้าของตาเลือกคำสั่ง
//   respond  คนอื่นท้า ขวาง หรือปล่อยผ่าน
//   block    มีคนขวาง คนอื่นท้าการขวางหรือปล่อยผ่าน
//   lose     มีคนต้องเลือกการ์ดที่จะเสีย
//   exchange เจ้าของตาเลือกการ์ดที่จะเก็บ
//   over     จบเกม
(function (root) {
  const { ROLES, ACTIONS, LIMITS, copiesPerRole } = typeof require === 'function' ? require('./rules') : root.Rules;

  // ---------- สุ่ม ----------
  function randomInt(max) {
    const limit = Math.floor(2 ** 32 / max) * max;      // ตัดเศษทิ้ง ทุกเลขจะมีโอกาสเท่ากัน
    const box = new Uint32Array(1);
    do { globalThis.crypto.getRandomValues(box); } while (box[0] >= limit);
    return box[0] % max;
  }
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // ---------- ตัวช่วย ----------
  const find = (game, id) => game.players.find(p => p.id === id);
  const live = p => p.cards.filter(c => !c.lost);
  const isAlive = p => Boolean(p) && live(p).length > 0;
  const alive = game => game.players.filter(isAlive);
  const current = game => game.players[game.turn];
  function emit(game, type, data) { game.events.push({ n: ++game.eventCount, type, ...data }); if (game.events.length > 60) game.events.shift(); }
  function setPhase(game, phase, data = {}) { game.phase = phase; game.step = data; game.seq += 1; }
  function pay(game, id, amount, otherId) {              // บวก = ได้, ลบ = จ่าย
    if (!amount) return;
    find(game, id).coins += amount;
    if (otherId) find(game, otherId).coins -= amount;
    emit(game, 'coins', { id, amount, otherId: otherId || null });
  }

  // ---------- เริ่มเกม ----------
  function createGame(people) {
    if (people.length < LIMITS.minPlayers || people.length > LIMITS.maxPlayers) throw new Error('จำนวนผู้เล่นไม่ถูกต้อง');
    const copies = copiesPerRole(people.length);
    const deck = shuffle(Object.keys(ROLES).flatMap(role => Array(copies).fill(role)));
    const game = {
      players: people.map(({ id, name }) => ({ id, name, coins: LIMITS.startCoins, cards: [deck.pop(), deck.pop()].map(role => ({ role, lost: false })) })),
      deck, copies, turn: randomInt(people.length),
      phase: '', step: {}, play: null, winner: null,
      seq: 0, eventCount: 0, events: []
    };
    emit(game, 'deal', {});
    setPhase(game, 'action');
    return game;
  }

  // ---------- เดินเกม ----------
  function nextTurn(game) {
    game.play = null;
    const left = alive(game);
    if (left.length === 1) {
      game.winner = left[0].id;
      emit(game, 'win', { id: game.winner });
      return setPhase(game, 'over');
    }
    do { game.turn = (game.turn + 1) % game.players.length; } while (!isAlive(current(game)));
    setPhase(game, 'action');
  }

  // ใครขวางคำสั่งที่ค้างอยู่ได้: คำสั่งมีเป้าหมายให้เป้าหมายขวาง ไม่มีเป้าหมายใครก็ขวางได้
  function canBlock(game, id) {
    const { from, action, target } = game.play;
    return ACTIONS[action].blockedBy.length > 0 && id !== from && (!target || target === id);
  }

  function openRespond(game, { onlyBlock = false } = {}) {
    const { from, action } = game.play;
    const others = alive(game).filter(p => p.id !== from).map(p => p.id);
    const waiting = onlyBlock || !ACTIONS[action].role ? others.filter(id => canBlock(game, id)) : others;
    if (!waiting.length) return resolve(game);
    setPhase(game, 'respond', { waiting, canChallenge: Boolean(ACTIONS[action].role) && !onlyBlock, block: null });
  }

  // ทุกคนตอบครบ: ถ้ามีคนขวางให้คนอื่นท้าการขวางได้ ถ้าไม่มีก็ทำคำสั่ง
  function closeRespond(game) {
    if (!game.step.block) return resolve(game);
    const block = game.step.block;
    game.play.block = block;
    emit(game, 'block', { id: block.id, role: block.role });
    setPhase(game, 'block', { waiting: alive(game).filter(p => p.id !== block.id).map(p => p.id) });
  }

  function blocked(game) {
    emit(game, 'blocked', { id: game.play.block.id });
    nextTurn(game);
  }

  function resolve(game) {
    const { from, action, target } = game.play;
    const a = ACTIONS[action];
    if (!isAlive(find(game, from))) return nextTurn(game);
    if (a.target && !isAlive(find(game, target))) return nextTurn(game);
    if (a.gain) pay(game, from, a.gain);
    if (action === 'pick') pay(game, from, Math.min(2, find(game, target).coins), target);
    if (action === 'evict' || action === 'dig') return lose(game, target, 'next');
    if (action === 'swap') {
      const drawn = [game.deck.pop(), game.deck.pop()].filter(Boolean);
      emit(game, 'draw', { id: from, count: drawn.length });
      return setPhase(game, 'exchange', { id: from, drawn });
    }
    nextTurn(game);
  }

  // after บอกว่าเสียการ์ดแล้วทำอะไรต่อ: next, resolve, askBlock, blocked
  function lose(game, id, after) {
    const p = find(game, id);
    if (!isAlive(p)) return follow(game, after);
    if (live(p).length === 1) return flip(game, p, p.cards.findIndex(c => !c.lost), after);
    setPhase(game, 'lose', { id, after });
  }
  function flip(game, p, index, after) {
    p.cards[index].lost = true;
    emit(game, 'lose', { id: p.id, index, role: p.cards[index].role, out: !isAlive(p) });
    follow(game, after);
  }
  function follow(game, after) {
    if (alive(game).length === 1) return nextTurn(game);
    if (after === 'resolve') return resolve(game);
    if (after === 'blocked') return blocked(game);
    if (after === 'askBlock') {
      const { target } = game.play;
      if (target && !isAlive(find(game, target))) return nextTurn(game);
      return openRespond(game, { onlyBlock: true });
    }
    nextTurn(game);
  }

  // challenger ท้าว่า id ไม่มี role
  function challenge(game, challenger, id, role, { ifTrue, ifBluff }) {
    const p = find(game, id);
    const index = p.cards.findIndex(c => !c.lost && c.role === role);
    const honest = index >= 0;
    emit(game, 'challenge', { id: challenger, target: id, role, honest });
    if (!honest) { ifBluff(); return; }
    // มีจริง: คืนใบนั้นเข้ากอง สับ แล้วจั่วใบใหม่ คนอื่นจะได้ไม่รู้ว่าถืออะไรอยู่
    game.deck.push(role);
    shuffle(game.deck);
    p.cards[index].role = game.deck.pop();
    lose(game, challenger, ifTrue);
  }

  // ---------- รับคำสั่งจากผู้เล่น ----------
  // คืนค่าข้อความผิดพลาด หรือ null ถ้าสำเร็จ ตรวจทุกอย่างก่อนเปลี่ยน state เสมอ
  function move(game, id, msg) {
    if (!msg || typeof msg !== 'object') return 'คำสั่งไม่ถูกต้อง';
    if (msg.seq !== game.seq) return 'จังหวะนี้ผ่านไปแล้ว';     // กันส่งซ้ำและส่งช้า
    const p = find(game, id);
    if (!isAlive(p)) return 'คุณออกจากเกมแล้ว';
    const handler = { action: doAction, respond: doRespond, block: doBlock, lose: doLose, exchange: doExchange }[game.phase];
    return handler ? handler(game, p, msg) : 'เกมจบแล้ว';
  }

  function doAction(game, p, msg) {
    if (current(game) !== p) return 'ยังไม่ถึงตาของคุณ';
    if (!Object.hasOwn(ACTIONS, msg.action)) return 'ไม่รู้จักคำสั่งนี้';
    const a = ACTIONS[msg.action];
    if (p.coins >= LIMITS.mustEvictAt && msg.action !== 'evict') return `มี ${LIMITS.mustEvictAt} เหรียญขึ้นไป ต้องไล่ที่`;
    if (a.cost > p.coins) return 'เหรียญไม่พอ';
    let target = null;
    if (a.target) {
      const t = find(game, msg.target);
      if (!isAlive(t) || t === p) return 'เลือกเป้าหมายไม่ได้';
      target = t.id;
    }
    game.play = { from: p.id, action: msg.action, target, block: null };
    emit(game, 'claim', { id: p.id, action: msg.action, target });
    if (a.cost) pay(game, p.id, -a.cost);
    openRespond(game);
    return null;
  }

  function doRespond(game, p, msg) {
    const { step, play } = game;
    if (!step.waiting.includes(p.id)) return 'คุณตอบไปแล้ว';
    if (msg.answer === 'challenge') {
      if (!step.canChallenge) return 'ท้าคำสั่งนี้ไม่ได้';
      const a = ACTIONS[play.action];
      challenge(game, p.id, play.from, a.role, {
        ifTrue: a.blockedBy.length ? 'askBlock' : 'resolve',     // ท้าพลาดแล้ว เป้าหมายยังขวางได้
        ifBluff() {
          if (a.cost) pay(game, play.from, a.cost);              // โดนจับได้ คำสั่งยกเลิก คืนค่าใช้จ่าย
          lose(game, play.from, 'next');
        }
      });
      return null;
    }
    if (msg.answer === 'block') {
      if (!canBlock(game, p.id) || !ACTIONS[play.action].blockedBy.includes(msg.role)) return 'ขวางคำสั่งนี้ไม่ได้';
      step.block = step.block || { id: p.id, role: msg.role };
    } else if (msg.answer !== 'pass') return 'คำตอบไม่ถูกต้อง';
    step.waiting = step.waiting.filter(x => x !== p.id);
    if (!step.waiting.length || (step.block && !step.canChallenge)) closeRespond(game);
    return null;
  }

  function doBlock(game, p, msg) {
    const { step, play } = game;
    if (!step.waiting.includes(p.id)) return 'คุณตอบไปแล้ว';
    if (msg.answer === 'challenge') {
      challenge(game, p.id, play.block.id, play.block.role, {
        ifTrue: 'blocked',
        ifBluff: () => lose(game, play.block.id, 'resolve')      // ขวางปลอม คำสั่งเดิมเดินต่อ
      });
      return null;
    }
    if (msg.answer !== 'pass') return 'คำตอบไม่ถูกต้อง';
    step.waiting = step.waiting.filter(x => x !== p.id);
    if (!step.waiting.length) blocked(game);
    return null;
  }

  function doLose(game, p, msg) {
    if (game.step.id !== p.id) return 'ยังไม่ใช่คุณ';
    if (!Number.isInteger(msg.index) || !p.cards[msg.index] || p.cards[msg.index].lost) return 'เลือกการ์ดใบนี้ไม่ได้';
    flip(game, p, msg.index, game.step.after);
    return null;
  }

  function doExchange(game, p, msg) {
    if (game.step.id !== p.id) return 'ยังไม่ใช่คุณ';
    const mine = live(p);
    const pool = [...mine.map(c => c.role), ...game.step.drawn];
    const keep = msg.keep;
    const good = Array.isArray(keep) && keep.length === mine.length && new Set(keep).size === keep.length
      && keep.every(i => Number.isInteger(i) && i >= 0 && i < pool.length);
    if (!good) return `ต้องเลือก ${mine.length} ใบ`;
    mine.forEach((card, i) => { card.role = pool[keep[i]]; });
    game.deck.push(...pool.filter((_, i) => !keep.includes(i)));
    shuffle(game.deck);
    emit(game, 'swapped', { id: p.id });
    nextTurn(game);
    return null;
  }

  // ---------- รอใครอยู่ / หมดเวลา / ออกกลางเกม ----------
  function waitingFor(game) {
    if (game.phase === 'action') return [current(game).id];
    if (game.phase === 'respond' || game.phase === 'block') return [...game.step.waiting];
    if (game.phase === 'lose' || game.phase === 'exchange') return [game.step.id];
    return [];
  }

  // เล่นแทนคนที่ไม่ตอบ ด้วยทางเลือกที่ปลอดภัยที่สุด
  function timeout(game) {
    const seq = game.seq;
    for (const id of waitingFor(game)) {
      if (game.seq !== seq) return;
      const p = find(game, id);
      if (game.phase === 'action') {
        const others = alive(game).filter(x => x !== p);
        move(game, id, p.coins >= LIMITS.mustEvictAt
          ? { seq, action: 'evict', target: others[randomInt(others.length)].id }
          : { seq, action: 'sell' });
      } else if (game.phase === 'lose') move(game, id, { seq, index: p.cards.findIndex(c => !c.lost) });
      else if (game.phase === 'exchange') move(game, id, { seq, keep: live(p).map((_, i) => i) });
      else move(game, id, { seq, answer: 'pass' });
    }
  }

  function removePlayer(game, id) {
    const p = find(game, id);
    if (!isAlive(p) || game.phase === 'over') return;
    const { phase, step, play } = game;
    p.cards.forEach(c => { c.lost = true; });
    emit(game, 'left', { id });
    if (phase === 'exchange' && (step.id === id || alive(game).length === 1)) {
      game.deck.push(...step.drawn);
      shuffle(game.deck);
      return nextTurn(game);
    }
    if (alive(game).length === 1) return nextTurn(game);
    if (phase === 'action') { if (current(game) === p) nextTurn(game); return; }
    if (play.from === id) return nextTurn(game);
    if (phase === 'lose') { if (step.id === id) follow(game, step.after); return; }
    if (phase === 'exchange') return;
    if (play.target === id) { const { cost } = ACTIONS[play.action]; if (cost) pay(game, play.from, cost); return nextTurn(game); }
    if (phase === 'block' && play.block.id === id) return resolve(game);
    if (step.block && step.block.id === id) step.block = null;
    step.waiting = step.waiting.filter(x => x !== id);
    if (!step.waiting.length) { if (phase === 'block') blocked(game); else closeRespond(game); }
  }

  // ---------- สิ่งที่ผู้เล่นคนหนึ่งมีสิทธิ์เห็น ----------
  // การ์ดที่ยังไม่หงายของคนอื่นเป็น null ข้อมูลจริงไม่เคยออกจากเซิร์ฟเวอร์
  function viewFor(game, viewerId) {
    const me = find(game, viewerId);
    return {
      meId: viewerId, seq: game.seq, phase: game.phase, winner: game.winner,
      turnId: current(game).id, deck: game.deck.length, copies: game.copies,
      play: game.play && { ...game.play, block: game.phase === 'block' || game.play.block ? game.play.block : null },
      waiting: waitingFor(game),
      players: game.players.map(p => ({
        id: p.id, name: p.name, coins: p.coins,
        cards: p.cards.map(c => ({ lost: c.lost, role: c.lost || p.id === viewerId ? c.role : null }))
      })),
      ask: isAlive(me) ? askFor(game, me) : null,
      events: game.events.slice()
    };
  }
  // คำถามที่ผู้เล่นคนนี้ต้องตอบตอนนี้ (null = ไม่ต้องทำอะไร)
  function askFor(game, me) {
    if (!waitingFor(game).includes(me.id)) return null;
    if (game.phase === 'respond') return { type: 'respond', canChallenge: game.step.canChallenge, blockRoles: canBlock(game, me.id) ? ACTIONS[game.play.action].blockedBy : [] };
    if (game.phase === 'block') return { type: 'respond', canChallenge: true, blockRoles: [] };
    if (game.phase === 'exchange') return { type: 'exchange', keep: live(me).length, roles: [...live(me).map(c => c.role), ...game.step.drawn] };
    return { type: game.phase };
  }

  const api = { createGame, move, timeout, removePlayer, viewFor, waitingFor, randomInt };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameLogic = api;
})(globalThis);
