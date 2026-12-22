// server.js: เปิดเว็บและรับส่งข้อความกับผู้เล่นผ่าน Socket.IO
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./roomManager');

function createServer(times) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/shared', express.static(path.join(__dirname, '../shared')));
  app.use(express.static(path.join(__dirname, '../public')));
  app.get('/healthz', (req, res) => res.send('ok'));

  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 10000 });

  const rooms = new RoomManager(room => {
    for (const player of room.players) {
      if (player.socket) player.socket.emit('state', rooms.stateFor(room, player));
    }
  }, times);

  io.on('connection', socket => {
    let room = null, player = null;
    let tokens = 30, last = Date.now();                 // กันส่งรัว: เฉลี่ย 10 ข้อความต่อวินาที

    // รับข้อความหนึ่งชนิด ตอบกลับด้วย { ok } หรือ { error } เสมอ
    function on(event, handler) {
      socket.on(event, (data, reply) => {
        const answer = typeof reply === 'function' ? reply : () => {};
        const now = Date.now();
        tokens = Math.min(30, tokens + (now - last) / 100);
        last = now;
        if (tokens < 1) return answer({ error: 'ส่งเร็วเกินไป' });
        tokens -= 1;
        try {
          const result = handler(data && typeof data === 'object' ? data : {});
          answer(typeof result === 'string' ? { error: result } : { ok: true, ...result });
        } catch (error) {
          console.error(event, error);
          answer({ error: 'เซิร์ฟเวอร์ขัดข้อง' });
        }
      });
    }
    function enter(result) {
      if (result.error) return result.error;
      if (player && player !== result.player) detach(true);
      ({ room, player } = result);
      const old = player.socket;
      player.socket = socket;
      if (old && old !== socket) { old.emit('replaced'); old.disconnect(); }
      socket.emit('state', rooms.stateFor(room, player));
      return { code: room.code, token: player.token };
    }
    function detach(leaving) {
      if (!player || player.socket !== socket) return;
      const r = room, p = player;
      room = player = null;
      p.socket = null;
      if (leaving) rooms.leave(r, p); else rooms.disconnect(r, p);
    }
    const inRoom = handler => data => player && room.players.includes(player) ? handler(data) : 'คุณไม่ได้อยู่ในห้อง';

    on('create', data => enter(rooms.create(data.name)));
    on('join', data => enter(rooms.join(data.code, data.name)));
    on('rejoin', data => enter(rooms.rejoin(data.code, data.token)));
    on('leave', inRoom(() => { detach(true); return {}; }));
    on('start', inRoom(() => rooms.start(room, player) || {}));
    on('lobby', inRoom(() => rooms.backToLobby(room, player) || {}));
    on('move', inRoom(data => rooms.move(room, player, data) || {}));
    socket.on('disconnect', () => detach(false));
  });

  return { server, io, rooms };
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().server.listen(port, () => {
    console.log(`ตลาดลวงเปิดแล้วที่ http://localhost:${port}`);
    for (const list of Object.values(require('os').networkInterfaces())) {
      for (const net of list) if (net.family === 'IPv4' && !net.internal) console.log(`เครื่องอื่นใน Wi-Fi เดียวกัน: http://${net.address}:${port}`);
    }
  });
}

module.exports = { createServer };
