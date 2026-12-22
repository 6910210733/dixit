// local.js: โหมดเล่นกับบอท เกมทั้งหมดรันในเบราว์เซอร์นี้ ไม่ต้องใช้อินเทอร์เน็ต
const LocalGame = (() => {
  const NAMES = ['ส้ม', 'มะนาว', 'องุ่น', 'ชมพู่', 'อัญชัน', 'มะขาม', 'ฝรั่ง', 'เผือก', 'มังคุด'];
  let game = null, round = 0;

  function start(name, bots) {
    const mine = ++round;
    const names = NAMES.map(n => n === name ? n + ' 2' : n);
    game = GameLogic.createGame([{ id: 'me', name }, ...names.slice(0, bots).map((n, i) => ({ id: 'bot' + i, name: n }))]);
    Table.open({
      tag: `บอท ${bots} ตัว`,
      againLabel: 'เล่นอีกรอบ',
      isHost: () => true,
      async move(msg) {
        const error = GameLogic.move(game, 'me', msg);
        if (error) return { error };
        update(mine);
        return {};
      },
      leave() { round += 1; Table.close(); Home.open(); },
      again: () => start(name, bots)
    });
    update(mine);
  }

  // ส่งภาพล่าสุดให้โต๊ะ รอ animation จบ แล้วให้บอทตัวหนึ่งคิด
  async function update(mine) {
    Table.push({ view: GameLogic.viewFor(game, 'me'), msLeft: null });
    const { seq } = game, count = GameLogic.waitingFor(game).length;
    await Table.idle();
    await wait(game.phase === 'action' ? 900 : 450);
    // ระหว่างรอ ถ้าเกมเดินไปแล้ว รอบนี้ไม่ต้องทำอะไร
    if (mine !== round || seq !== game.seq || count !== GameLogic.waitingFor(game).length) return;
    const bots = GameLogic.waitingFor(game).filter(id => id !== 'me');
    if (!bots.length) return;
    const id = bots[GameLogic.randomInt(bots.length)];
    if (GameLogic.move(game, id, Bot.decide(GameLogic.viewFor(game, id)))) return;
    update(mine);
  }

  return { start };
})();
