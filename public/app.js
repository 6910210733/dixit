// app.js: หน้าแรก และจุดเริ่มต้นของเว็บ
const Home = (() => {
  let bots = memory.get('localStorage', 'bots') || 3;
  const invited = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

  function panel(id) {
    for (const x of ['pickMode', 'botForm', 'friendForm']) $(x).hidden = x !== id;
    const saved = memory.get('localStorage', 'room');
    $('resumeBtn').hidden = id !== 'pickMode' || !saved;
    if (saved) $('resumeBtn').textContent = `กลับเข้าห้อง ${saved.code}`;
    $('friendError').textContent = '';
  }
  function open() { panel('pickMode'); show('home'); }

  // ชื่อเดียวใช้ร่วมกันทั้งสองโหมด และจำไว้ครั้งหน้า
  function setName(name) { document.querySelectorAll('.nameBox').forEach(box => { box.value = name; }); }
  function readName(id) {
    const name = $(id).value.trim();
    if (!name) { $(id).focus(); notice('ใส่ชื่อก่อน'); return null; }
    memory.set('localStorage', 'name', name);
    setName(name);
    return name;
  }

  function setBots(n) {
    bots = Math.min(9, Math.max(1, n));
    $('botCount').textContent = bots;
    $('botLess').disabled = bots === 1;
    $('botMore').disabled = bots === 9;
    memory.set('localStorage', 'bots', bots);
  }
  $('botLess').onclick = () => setBots(bots - 1);
  $('botMore').onclick = () => setBots(bots + 1);
  $('modeBot').onclick = () => panel('botForm');
  $('modeFriends').onclick = () => {
    panel('friendForm');
    Online.connect().catch(error => { $('friendError').textContent = error.message; });
  };
  document.querySelectorAll('.back').forEach(b => { b.onclick = () => panel('pickMode'); });

  $('botForm').onsubmit = event => {
    event.preventDefault();
    const name = readName('botName');
    if (name) LocalGame.start(name, bots);
  };

  async function enter(button, job) {
    $('friendError').textContent = '';
    $('createBtn').disabled = $('joinBtn').disabled = true;
    const error = await job();
    $('createBtn').disabled = $('joinBtn').disabled = false;
    $('friendError').textContent = error || '';
  }
  $('createBtn').onclick = () => {
    const name = readName('friendName');
    if (name) enter($('createBtn'), () => Online.create(name));
  };
  $('friendForm').onsubmit = event => {
    event.preventDefault();
    const name = readName('friendName');
    if (!name) return;
    const code = $('codeInput').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) { $('friendError').textContent = 'รหัสห้องมี 4 ตัว เป็นอังกฤษหรือตัวเลข'; $('codeInput').focus(); return; }
    enter($('joinBtn'), () => Online.join(code, name));
  };
  async function resume(saved) {
    const error = await Online.rejoin(saved);
    if (error) { if (!error.includes('เซิร์ฟเวอร์')) Online.forget(); notice(error); open(); }
  }
  $('resumeBtn').onclick = () => resume(memory.get('localStorage', 'room'));

  setName(memory.get('localStorage', 'name') || '');
  setBots(bots);
  open();
  if (invited) {
    // เปิดจากลิงก์ชวน: ใส่แค่ชื่อแล้วเข้าได้เลย
    $('codeInput').value = invited;
    $('friendTitle').textContent = `เพื่อนชวนเข้าห้อง ${invited}`;
    $('friendForm').classList.add('invited');
    $('modeFriends').onclick();
  }
  const tab = memory.get('sessionStorage', 'room');
  if (tab && (!invited || invited === tab.code)) resume(tab);
  return { open };
})();
