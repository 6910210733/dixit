// cards.js: ข้อมูลตัวละครและคำสั่ง
// ถ้าอยากแก้ชื่อ คำอธิบาย หรือรูป แก้ที่ไฟล์นี้ที่เดียว ทุกหน้าจอจะเปลี่ยนตาม

const ROLES = {
  toad:      { name: 'เถ้าแก่คางคก',   img: 'assets/toad.svg',      power: 'เก็บค่าแผง รับ 3 เหรียญ', guard: 'ขวางการขอทุนตลาด' },
  mole:      { name: 'ตุ่นมือมืด',      img: 'assets/mole.svg',      power: 'จ่าย 3 เหรียญ ขุดถล่มแผงคนอื่น 1 แผง', guard: '' },
  otter:     { name: 'นากมือไว',       img: 'assets/otter.svg',     power: 'ล้วงกระเป๋าคนอื่น 2 เหรียญ', guard: 'ขวางการล้วงกระเป๋า' },
  chameleon: { name: 'กิ้งก่าร้อยหน้า', img: 'assets/chameleon.svg', power: 'จั่ว 2 ใบ เลือกเก็บ แล้วคืนที่เหลือ', guard: 'ขวางการล้วงกระเป๋า' },
  turtle:    { name: 'ป้าเต่ายาม', img: 'assets/turtle.svg',    power: '', guard: 'ขวางการขุดถล่ม' }
};

// role      = ตัวละครที่ต้องอ้างว่ามี (ไม่มี role แปลว่าใครก็ทำได้ และท้าพิสูจน์ไม่ได้)
// blockedBy = ตัวละครที่ใช้ขวางคำสั่งนี้ได้
// cost      = ค่าใช้จ่าย, gain = เหรียญที่ได้, target = ต้องเลือกเป้าหมาย
const ACTIONS = {
  sell:  { name: 'ขายของ',       gain: 1, blockedBy: [], desc: 'รับ 1 เหรียญ ไม่มีใครขวางได้' },
  fund:  { name: 'ขอทุนตลาด',    gain: 2, blockedBy: ['toad'], desc: 'รับ 2 เหรียญ' },
  evict: { name: 'ไล่ที่',        cost: 7, target: true, blockedBy: [], desc: 'เป้าหมายเสีย 1 แผง ขวางหรือท้าไม่ได้' },
  rent:  { name: 'เก็บค่าแผง',    role: 'toad', gain: 3, blockedBy: [], desc: 'รับ 3 เหรียญ' },
  dig:   { name: 'ขุดถล่ม',       role: 'mole', cost: 3, target: true, blockedBy: ['turtle'], desc: 'เป้าหมายเสีย 1 แผง' },
  pick:  { name: 'ล้วงกระเป๋า',   role: 'otter', target: true, blockedBy: ['otter', 'chameleon'], desc: 'เอา 2 เหรียญจากเป้าหมาย' },
  swap:  { name: 'เปลี่ยนหน้า',   role: 'chameleon', blockedBy: [], desc: 'จั่ว 2 ใบแล้วเลือกเก็บ' }
};

const MUST_EVICT_AT = 10;   // มี 10 เหรียญขึ้นไป ต้องไล่ที่เท่านั้น

// สำรับมีตัวละครละกี่ใบ: คนเยอะต้องเพิ่มการ์ด ไม่งั้นแจกคนละ 2 ใบไม่พอ
function copiesPerRole(playerCount) {
  if (playerCount <= 6) return 3;    // 15 ใบ
  if (playerCount <= 8) return 4;    // 20 ใบ
  return 5;                          // 25 ใบ
}
