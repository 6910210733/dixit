// roomManager.js: ดูแลห้อง ผู้เล่นในห้อง และเวลา ไม่รู้จัก Socket.IO โดยตรง
const crypto = require('crypto');
const Game = require('../shared/gameLogic');
const { LIMITS } = require('../shared/rules');

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';       // ตัดตัวที่อ่านสับสน เช่น O กับ 0
const DEFAULT_TIMES = {
  action: 60000, respond: 20000, block: 20000, lose: 40000, exchange: 45000,
  offline: 4000,            // ถ้าคนที่ต้องตอบหลุดอยู่ รอแค่นี้
  lobbyGrace: 60000,        // หลุดในล็อบบี้นานเท่านี้ ถือว่าออก
  hostGrace: 15000,         // หัวห้องหลุดนานเท่านี้ ส่งต่อให้คนอื่น
  emptyRoom: 10 * 60000     // ห้องที่ไม่มีใครออนไลน์ ลบทิ้ง
};

class RoomManager {
  // onChange(room) ถูกเรียกทุกครั้งที่ห้องเปลี่ยน ให้ server.js ส่งข้อมูลใหม่ออกไป
  constructor(onChange, times = {}) {
    this.rooms = new Map();
    this.onChange = onChange;
    this.times = { ...DEFAULT_TIMES, ...times };
  }

  cleanName(raw) {
    const name = String(raw ?? '').normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
    return [...name].slice(0, 12).join('');
  }
  newCode() {
    let code;
    do { code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); } while (this.rooms.has(code));
    return code;
  }
  addPlayer(room, name) {
    let unique = name;
    for (let i = 2; room.players.some(p => p.name === unique); i++) unique = `${[...name].slice(0, 10).join('')} ${i}`;
    // id เปิดเผยได้ ส่วน token เป็นความลับของเจ้าตัว ใช้ยืนยันตอนกลับเข้าห้อง
    const player = { id: crypto.randomUUID().slice(0, 8), token: crypto.randomUUID(), name: unique, online: true, timers: {} };
    room.players.push(player);
    return player;
  }

  create(rawName) {
    const name = this.cleanName(rawName);
    if (!name) return { error: 'ใส่ชื่อก่อน' };
    if (this.rooms.size >= 500) return { error: 'เซิร์ฟเวอร์เต็ม ลองใหม่ภายหลัง' };
    const room = { code: this.newCode(), hostId: null, players: [], game: null, deadline: null, timer: null, emptyTimer: null };
    const player = this.addPlayer(room, name);
    room.hostId = player.id;
    this.rooms.set(room.code, room);
    this.onChange(room);
    return { room, player };
  }

  join(rawCode, rawName) {
    const name = this.cleanName(rawName);
    if (!name) return { error: 'ใส่ชื่อก่อน' };
    const room = this.rooms.get(String(rawCode ?? '').trim().toUpperCase());
    if (!room) return { error: 'ไม่พบห้องนี้ ตรวจรหัสอีกครั้ง' };
    if (room.game) return { error: 'ห้องนี้กำลังเล่นอยู่ รอจบรอบแล้วเข้าใหม่' };
    if (room.players.length >= LIMITS.maxPlayers) return { error: 'ห้องเต็มแล้ว' };
    const player = this.addPlayer(room, name);
    clearTimeout(room.emptyTimer);
    this.onChange(room);
    return { room, player };
  }

  rejoin(rawCode, token) {
    const room = this.rooms.get(String(rawCode ?? '').toUpperCase());
    const player = room && typeof token === 'string' && room.players.find(p => p.token === token);
    if (!player) return { error: 'ห้องนี้ปิดไปแล้ว' };
    player.online = true;
    for (const t of Object.values(player.timers)) clearTimeout(t);
    clearTimeout(room.emptyTimer);
    if (room.game) this.schedule(room);
    this.onChange(room);
    return { room, player };
  }

  disconnect(room, player) {
    if (!this.rooms.has(room.code) || !room.players.includes(player)) return;
    player.online = false;
    player.timers.host = setTimeout(() => {
      const next = room.players.find(p => p.online);
      if (room.hostId === player.id && next) { room.hostId = next.id; this.onChange(room); }
    }, this.times.hostGrace);
    player.timers.lobby = setTimeout(() => { if (!room.game && !player.online) this.leave(room, player); }, this.times.lobbyGrace);
    if (!room.players.some(p => p.online)) room.emptyTimer = setTimeout(() => this.close(room), this.times.emptyRoom);
    if (room.game) this.schedule(room);
    this.onChange(room);
  }

  leave(room, player) {
    if (!room.players.includes(player)) return;
    for (const t of Object.values(player.timers)) clearTimeout(t);
    if (room.game) { Game.removePlayer(room.game, player.id); this.schedule(room); }
    room.players = room.players.filter(p => p !== player);
    if (!room.players.length) return this.close(room);
    if (room.hostId === player.id) room.hostId = (room.players.find(p => p.online) || room.players[0]).id;
    this.onChange(room);
  }

  close(room) {
    clearTimeout(room.timer);
    clearTimeout(room.emptyTimer);
    for (const p of room.players) for (const t of Object.values(p.timers)) clearTimeout(t);
    this.rooms.delete(room.code);
  }

  start(room, player) {
    if (room.hostId !== player.id) return 'เฉพาะหัวห้องเริ่มเกมได้';
    if (room.game) return 'เกมเริ่มไปแล้ว';
    const ready = room.players.filter(p => p.online);
    if (ready.length < LIMITS.minPlayers) return 'ต้องมีอย่างน้อย 2 คน';
    for (const p of room.players.filter(x => !x.online)) this.leave(room, p);
    room.game = Game.createGame(room.players);
    this.schedule(room);
    this.onChange(room);
    return null;
  }

  backToLobby(room, player) {
    if (room.hostId !== player.id) return 'รอหัวห้องเปิดรอบใหม่';
    if (!room.game || room.game.phase !== 'over') return 'เกมยังไม่จบ';
    room.game = null;
    room.deadline = null;
    clearTimeout(room.timer);
    for (const p of room.players.filter(x => !x.online)) this.leave(room, p);
    this.onChange(room);
    return null;
  }

  move(room, player, msg) {
    if (!room.game) return 'เกมยังไม่เริ่ม';
    const error = Game.move(room.game, player.id, msg);
    if (error) return error;
    this.schedule(room);
    this.onChange(room);
    return null;
  }

  // ตั้งนาฬิกาของจังหวะปัจจุบัน จังหวะเดิมไม่เริ่มนับใหม่
  schedule(room) {
    const { game } = room;
    if (!game || game.phase === 'over') { clearTimeout(room.timer); room.deadline = null; return; }
    if (room.clockSeq !== game.seq || room.clockGame !== game) {
      room.clockSeq = game.seq;
      room.clockGame = game;
      room.deadline = Date.now() + this.times[game.phase];
    }
    const waiting = Game.waitingFor(game);
    const someoneHere = room.players.some(p => p.online && waiting.includes(p.id));
    const until = someoneHere ? room.deadline : Math.min(room.deadline, Date.now() + this.times.offline);
    clearTimeout(room.timer);
    room.timer = setTimeout(() => { Game.timeout(game); this.schedule(room); this.onChange(room); }, Math.max(0, until - Date.now()));
  }

  // ข้อมูลที่ส่งให้ผู้เล่นหนึ่งคน ไม่มี token และไม่มีการ์ดลับของใคร
  stateFor(room, player) {
    return {
      code: room.code, meId: player.id, hostId: room.hostId,
      players: room.players.map(({ id, name, online }) => ({ id, name, online })),
      msLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      view: room.game ? Game.viewFor(room.game, player.id) : null
    };
  }
}

module.exports = { RoomManager };
