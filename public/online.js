// online.js: โหมดเล่นกับเพื่อน คุยกับ server/server.js ผ่าน Socket.IO
const Online = (() => {
  let socket = null, session = null, room = null, loading = null;

  // โหลดตัวช่วยของ Socket.IO จากเซิร์ฟเวอร์เกม ถ้าโหลดไม่ได้แปลว่าไม่ได้เปิดผ่านเซิร์ฟเวอร์
  function connect() {
    loading = loading || new Promise((done, fail) => {
      const script = document.createElement('script');
      script.src = 'socket.io/socket.io.js';
      script.onload = done;
      script.onerror = () => { script.remove(); loading = null; fail(new Error('หน้านี้ยังไม่ได้เปิดผ่านเซิร์ฟเวอร์เกม จึงสร้างห้องไม่ได้ เปิดเซิร์ฟเวอร์ตาม README ก่อน')); };
      document.head.append(script);
    }).then(() => {
      socket = io();
      socket.on('state', receive);
      socket.on('disconnect', () => { if (session) notice('หลุดการเชื่อมต่อ กำลังต่อใหม่', true); });
      socket.on('replaced', () => { const text = 'เปิดเกมนี้ในแท็บอื่นแล้ว'; forget(); goHome(); notice(text); });
      // เน็ตกลับมา: ยืนยันตัวด้วย token แล้วกลับเข้าห้องเดิม
      socket.on('connect', async () => {
        if (!session) return;
        const result = await call('rejoin', session);
        if (result.error) { forget(); goHome(); }
        notice(result.error || 'กลับเข้าห้องแล้ว');
      });
    });
    return loading;
  }
  async function call(event, data = {}) {
    try { return await socket.timeout(8000).emitWithAck(event, data); }
    catch { return { error: 'เซิร์ฟเวอร์ไม่ตอบ ลองอีกครั้ง' }; }
  }
  async function enter(event, data) {
    try { await connect(); } catch (error) { return error.message; }
    if (!socket.active) socket.connect();      // กำลังต่ออยู่แล้วห้ามสั่งซ้ำ
    const result = await call(event, data);
    if (result.error) return result.error;
    session = { code: result.code, token: result.token };
    memory.set('sessionStorage', 'room', session);        // แท็บนี้รีเฟรชแล้วกลับเข้าเอง
    memory.set('localStorage', 'room', session);          // ปิดแล้วเปิดใหม่ มีปุ่มกลับเข้าห้อง
    return null;
  }
  function forget() {
    session = room = null;
    memory.set('sessionStorage', 'room', null);
    memory.set('localStorage', 'room', null);
  }
  function goHome() { Table.close(); Home.open(); }
  async function leave() {
    if (session) await call('leave');
    forget();
    goHome();
  }

  function receive(next) {
    const wasPlaying = Boolean(room?.view);
    room = next;
    if (!next.view) {
      if (wasPlaying) Table.close();
      renderLobby();
      if ($('lobby').hidden) show('lobby');
      return;
    }
    if (!wasPlaying) Table.open({
      tag: 'ห้อง ' + next.code,
      againLabel: 'เปิดรอบใหม่',
      isHost: () => room?.hostId === room?.meId,
      move: msg => call('move', msg),
      leave,
      again: async () => { const r = await call('lobby'); if (r.error) notice(r.error); }
    });
    Table.push(next);
  }

  // ---------- ห้องรอเพื่อน ----------
  const inviteLink = () => `${location.origin}${location.pathname}?room=${room.code}`;
  function renderLobby() {
    const isHost = room.hostId === room.meId, n = room.players.length;
    $('lobbyCode').textContent = room.code;
    $('lobbyCount').textContent = `มาแล้ว ${n} จาก 10 คน`;
    $('lobbySeats').innerHTML = Array.from({ length: 10 }, (_, i) => {
      const p = room.players[i];
      if (!p) return '<li class="empty"><span class="token"><i></i></span><span>ว่าง</span></li>';
      return `<li class="${p.online ? '' : 'off'}">${token(p.name, i)}<span>${esc(p.name)}</span><small>${p.online ? [p.id === room.hostId && 'หัวห้อง', p.id === room.meId && 'คุณ'].filter(Boolean).join(' ') : 'หลุด'}</small></li>`;
    }).join('');
    $('startBtn').hidden = !isHost;
    $('startBtn').disabled = room.players.filter(p => p.online).length < 2;
    $('lobbyHint').textContent = !isHost ? 'รอหัวห้องเริ่มเกม' : n < 2 ? 'ต้องมีเพื่อนอย่างน้อย 1 คนถึงจะเริ่มได้' : 'มาครบแล้วกดเริ่มได้เลย';
    $('localWarn').hidden = !['localhost', '127.0.0.1'].includes(location.hostname);
  }
  $('inviteBtn').onclick = async () => {
    const url = inviteLink();
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'ตลาดลวง', text: `มาเล่นตลาดลวงกัน ห้อง ${room.code}`, url }); } catch { /* ผู้ใช้กดปิดเอง */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); notice('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย'); }
    catch { openSheet(`<h2>ลิงก์ชวนเพื่อน</h2><p class="link">${esc(url)}</p>`); }      // http ธรรมดาบางเครื่องไม่ให้คัดลอก
  };
  $('startBtn').onclick = async () => { const r = await call('start'); if (r.error) notice(r.error); };
  $('lobbyLeave').onclick = leave;

  return {
    connect,
    create: name => enter('create', { name }),
    join: (code, name) => enter('join', { code, name }),
    rejoin: saved => enter('rejoin', saved),
    forget
  };
})();
