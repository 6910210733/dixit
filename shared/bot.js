// bot.js: สมองของบอท เห็นเฉพาะข้อมูลที่ผู้เล่นคนหนึ่งเห็น (view) บอทจึงโกงดูไพ่ไม่ได้
(function (root) {
  const { ACTIONS, LIMITS } = typeof require === 'function' ? require('./rules') : root.Rules;
  const chance = p => Math.random() < p;
  const VALUE = { toad: 5, turtle: 4, otter: 3.5, mole: 3.5, chameleon: 2 };   // ใบไหนน่าเก็บ

  function decide(view) {
    const me = view.players.find(p => p.id === view.meId);
    const mine = me.cards.filter(c => !c.lost).map(c => c.role);
    const cardsLeft = p => p.cards.filter(c => !c.lost).length;
    const rivals = view.players.filter(p => p.id !== me.id && cardsLeft(p) > 0);
    const seq = view.seq;

    if (view.ask.type === 'action') return { seq, ...chooseAction() };
    if (view.ask.type === 'respond') return { seq, ...chooseAnswer() };
    if (view.ask.type === 'lose') {
      const options = me.cards.map((c, index) => ({ ...c, index })).filter(c => !c.lost);
      options.sort((a, b) => VALUE[a.role] - VALUE[b.role]);
      return { seq, index: options[0].index };
    }
    // เปลี่ยนหน้า: เก็บใบมีค่า และเลี่ยงตัวซ้ำ
    const order = view.ask.roles.map((role, i) => ({ role, i })).sort((a, b) => VALUE[b.role] - VALUE[a.role]);
    const keep = [];
    for (const allowTwin of [false, true]) for (const c of order) {
      if (keep.length < view.ask.keep && !keep.includes(c) && (allowTwin || !keep.some(k => k.role === c.role))) keep.push(c);
    }
    return { seq, keep: keep.map(c => c.i) };

    // ---------- เลือกคำสั่ง ----------
    function threat(p) { return cardsLeft(p) * 3 + p.coins + Math.random() * 4; }
    function chooseAction() {
      const leader = [...rivals].sort((a, b) => threat(b) - threat(a))[0];
      if (me.coins >= LIMITS.mustEvictAt || (me.coins >= 7 && chance(0.85))) return { action: 'evict', target: leader.id };
      const rich = [...rivals].filter(p => p.coins > 0).sort((a, b) => b.coins + Math.random() * 3 - a.coins - Math.random() * 3)[0];
      const honest = role => mine.includes(role);
      const bluff = mine.length === 1 ? 0.22 : 0.38;         // เหลือใบเดียวจะกล้าบลัฟน้อยลง
      const weights = [
        ['sell', 1],
        ['fund', 1.4],
        ['rent', honest('toad') ? 6 : 6 * bluff],
        ['pick', !rich ? 0 : (honest('otter') ? 4.5 : 4.5 * bluff) * (rich.coins > 1 ? 1 : 0.4)],
        ['dig', me.coins < 3 ? 0 : honest('mole') ? 6 : 5 * bluff],
        ['swap', honest('chameleon') ? 2.4 : 2.4 * bluff]
      ];
      let r = Math.random() * weights.reduce((s, w) => s + w[1], 0);
      const action = (weights.find(w => (r -= w[1]) <= 0) || weights[0])[0];
      return { action, target: action === 'pick' ? rich.id : ACTIONS[action].target ? leader.id : undefined };
    }

    // ---------- ตอบคำสั่งของคนอื่น ----------
    function chooseAnswer() {
      const { play } = view;
      const facingBlock = view.phase === 'block';
      const claimed = facingBlock ? play.block.role : ACTIONS[play.action].role;
      const aimedAtMe = play.target === me.id;
      const { canChallenge, blockRoles } = view.ask;

      const real = blockRoles.find(r => mine.includes(r));
      if (real && chance(0.92)) return { answer: 'block', role: real };

      if (canChallenge) {
        // นับใบที่รู้แน่ว่าไม่ได้อยู่กับเขา: ในมือเรา + ที่หงายแล้ว
        const seen = mine.filter(r => r === claimed).length
          + view.players.flatMap(p => p.cards).filter(c => c.lost && c.role === claimed).length;
        if (seen >= view.copies) return { answer: 'challenge' };
        const mineToFight = facingBlock ? play.from === me.id : aimedAtMe;
        let p = 0.05 + 0.3 * (seen / view.copies);
        if (mineToFight) p += 0.16; else p /= Math.max(1, rivals.length / 2);
        if (!facingBlock && play.action === 'dig' && aimedAtMe && mine.length === 1) p += 0.2;
        if (chance(p)) return { answer: 'challenge' };
      }
      if (blockRoles.length) {
        const p = play.action === 'dig' ? (mine.length === 1 ? 0.7 : 0.35) : aimedAtMe ? 0.2 : 0.12 / rivals.length;
        if (chance(p)) return { answer: 'block', role: blockRoles[Math.floor(Math.random() * blockRoles.length)] };
      }
      return { answer: 'pass' };
    }
  }

  const api = { decide };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Bot = api;
})(globalThis);
