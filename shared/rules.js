// rules.js: ตัวละครและคำสั่งทั้งหมด ใช้ร่วมกันทั้งเซิร์ฟเวอร์และเบราว์เซอร์
// อยากแก้ชื่อหรือคำอธิบาย แก้ที่ไฟล์นี้ที่เดียว
(function (root) {
  const ROLES = {
    toad:      { name: 'เถ้าแก่คางคก',   power: 'เก็บค่าแผง ได้ 3 เหรียญ', guard: 'ขวางการขอทุน' },
    mole:      { name: 'ตุ่นมือมืด',      power: 'จ่าย 3 เหรียญ ขุดถล่มแผงคนอื่น', guard: '' },
    otter:     { name: 'นากมือไว',       power: 'ล้วงกระเป๋าคนอื่น 2 เหรียญ', guard: 'ขวางการล้วงกระเป๋า' },
    chameleon: { name: 'กิ้งก่าร้อยหน้า', power: 'จั่ว 2 ใบ เลือกเก็บ แล้วคืนที่เหลือ', guard: 'ขวางการล้วงกระเป๋า' },
    turtle:    { name: 'ป้าเต่ายาม',     power: '', guard: 'ขวางการขุดถล่ม' }
  };

  // role      = ตัวละครที่ต้องอ้าง (ไม่มี = ใครก็ทำได้ และท้าไม่ได้)
  // blockedBy = ตัวละครที่ใช้ขวางได้
  const ACTIONS = {
    sell:  { name: 'ขายของ',     gain: 1, blockedBy: [], hint: 'ได้ 1' },
    fund:  { name: 'ขอทุน',      gain: 2, blockedBy: ['toad'], hint: 'ได้ 2' },
    evict: { name: 'ไล่ที่',      cost: 7, target: true, blockedBy: [], hint: 'จ่าย 7' },
    rent:  { name: 'เก็บค่าแผง',  role: 'toad', gain: 3, blockedBy: [], hint: 'ได้ 3' },
    dig:   { name: 'ขุดถล่ม',     role: 'mole', cost: 3, target: true, blockedBy: ['turtle'], hint: 'จ่าย 3' },
    pick:  { name: 'ล้วงกระเป๋า', role: 'otter', target: true, blockedBy: ['otter', 'chameleon'], hint: 'เอา 2' },
    swap:  { name: 'เปลี่ยนหน้า', role: 'chameleon', blockedBy: [], hint: 'จั่ว 2 ใบ' }
  };

  const LIMITS = { minPlayers: 2, maxPlayers: 10, startCoins: 2, mustEvictAt: 10 };

  // คนเยอะต้องเพิ่มการ์ด ไม่งั้นแจกคนละ 2 ใบไม่พอ
  const copiesPerRole = count => count <= 6 ? 3 : count <= 8 ? 4 : 5;

  const api = { ROLES, ACTIONS, LIMITS, copiesPerRole };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Rules = api;
})(globalThis);
