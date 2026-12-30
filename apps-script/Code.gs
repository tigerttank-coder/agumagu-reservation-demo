/* =====================================================================
   아구마구 QR 예약·포장 데모 — Google Apps Script 백엔드 (v1)
   ---------------------------------------------------------------------
   저장소
     · 구글 시트 '아구마구 예약·포장 데모' (탭: 주문_예약내역) — 주문·예약 내역
     · Script Properties — 설정(영업 ON/OFF·시간대 최대 팀 수·품절 메뉴), 주문번호 시퀀스, ADMIN_PIN
     · CacheService — 접수 실패 사유를 5분간 보관(같은 주문 id 로 조회하면 사유를 돌려줍니다)

   공개 GET (JSONP: ?callback=함수명 지원)
     ?action=settings              영업 설정·품절·시간대별 접수 팀 수(개인정보 없음)
     ?action=order&id=<id>         주문 1건의 상태·요약(전화번호는 마스킹해서만 반환)
     ?action=list&pin=<pin>        사장님용 전체 목록(PIN 일치 시에만, 전체 전화번호 포함)

   POST (Content-Type: text/plain JSON — CORS 프리플라이트 없음)
     {action:'create'}             손님 예약·포장 접수 (서버에서 메뉴·가격·품절·시간·정원 검증)
     {action:'status', pin?, ...}  사장님 상태 변경(확인/시간 제안/거절/방문·픽업 완료/취소),
                                    손님은 PIN 없이 '제안된 시간 수락(confirmed)'·'취소(canceled)'만 가능
     {action:'settings', pin}      설정 변경
     {action:'reset', pin}         데모 주문 초기화(행 삭제 + 주문번호 0부터)

   모든 쓰기는 LockService.getScriptLock() 으로 감쌉니다.
   무료 웹 앱이라 응답은 3~5초 폴링(읽기 JSONP + 쓰기 text/plain POST)으로 동기화합니다.
   ===================================================================== */

var SPREADSHEET_ID = '19o2M20Sq6PzjEIlaWGHDVKSUgxE9Hc_rU5QWy5jITnk';
var SHEET_NAME = '주문_예약내역';
var HEADERS = ['주문번호', '구분', '상태', '희망날짜', '희망시간', '인원', '메뉴내역', '합계금액', '이름', '전화번호', '요청사항', '조정시간', '거절사유', '접수시각', '확인시각', 'ID'];
var SETTINGS_KEY = 'agumagu_settings_v1';
var SEQ_A_KEY = 'agumagu_seq_a';
var SEQ_P_KEY = 'agumagu_seq_p';
var TZ = 'Asia/Seoul';

/* 기존 요리비아구찜 메뉴 기준 12종 (손님 화면 menu.js 와 같은 id·이름·가격 — 오픈 시 변경 가능, 가격은 서버에서 다시 계산합니다) */
var MENU = {
  m1:  { name: '아구찜',                     price: 36000, spicy: true },
  m2:  { name: '살마니아구찜',               price: 35000, spicy: true },
  m3:  { name: '통문어 아구 해물찜',          price: 51000, spicy: true },
  m4:  { name: '알곤이찜',                   price: 37000, spicy: true },
  m5:  { name: '낙지해물찜',                 price: 41000, spicy: true },
  m6:  { name: '해물뼈찜',                   price: 44000, spicy: true },
  m7:  { name: '직화뼈구이',                 price: 37000, spicy: true },
  m8:  { name: '통문어데침',                 price: 30000 },
  m9:  { name: '낙지데침',                   price: 30000 },
  m10: { name: '물냉면 / 비빔냉면 + 갈비',    price: 11000, choice: ['물냉면', '비빔냉면'] },
  m11: { name: '냉묵사발',                   price: 6500 },
  m12: { name: '계란찜',                     price: 5000 }
};

/* 매장 예약 시간 슬롯: 11:30 ~ 22:30 (30분 단위) */
var SLOTS = (function () {
  var out = ['11:30'];
  for (var h = 12; h <= 22; h++) {
    out.push((h < 10 ? '0' + h : h) + ':00');
    out.push((h < 10 ? '0' + h : h) + ':30');
  }
  return out;
})();

/* ------------------------------ 진입점 ------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || '';
  var out;
  try {
    if (action === 'settings') out = pubSettings_();
    else if (action === 'order') out = pubOrder_(p.id);
    else if (action === 'list') out = listForAdmin_(p.pin);
    else if (action === 'ping') out = { ok: true, pong: true, serverTime: fmtKst_(new Date(), 'yyyy-MM-dd HH:mm:ss') };
    else out = { ok: false, error: 'unknown_action' };
  } catch (err) {
    out = { ok: false, error: 'server', message: String(err && err.message || err).slice(0, 200) };
  }
  return respond_(out, p.callback);
}

function doPost(e) {
  var body = (e && e.postData && e.postData.contents) || '';
  var data = null;
  try { data = JSON.parse(body); } catch (err) { data = null; }
  if (!data || typeof data !== 'object') return respond_({ ok: false, error: 'bad_body' });

  var action = data.action || '';
  var out;
  try {
    if (action === 'create') out = handleCreate_(data);
    else if (action === 'status') out = handleStatus_(data);
    else if (action === 'settings') out = handleSettings_(data);
    else if (action === 'reset') out = handleReset_(data);
    else out = { ok: false, error: 'unknown_action' };
  } catch (err) {
    out = { ok: false, error: 'server', message: String(err && err.message || err).slice(0, 200) };
  }
  return respond_(out);
}

function respond_(obj, cb) {
  var raw = JSON.stringify(obj);
  if (cb && /^[A-Za-z_$][0-9A-Za-z_$.]{0,63}$/.test(cb)) {
    return ContentService.createTextOutput(cb + '(' + raw + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(raw).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------ 공개 조회 ------------------------------ */

function pubSettings_() {
  var s = readSettings_();
  var orders = readOrders_();
  var counts = {};
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    if (o.type === 'dine' && (o.status === 'pending' || o.status === 'confirmed')) {
      var k = o.date + '|' + o.time;
      counts[k] = (counts[k] || 0) + 1;
    }
  }
  var now = new Date();
  return {
    ok: true,
    settings: s,
    slotCounts: counts,
    serverTime: fmtKst_(now, 'yyyy-MM-dd HH:mm'),
    today: fmtKst_(now, 'yyyy-MM-dd'),
    tomorrow: fmtKst_(new Date(now.getTime() + 24 * 3600 * 1000), 'yyyy-MM-dd')
  };
}

function pubOrder_(id) {
  id = String(id || '').toLowerCase();
  if (!/^[a-z0-9]{6,32}$/.test(id)) return { ok: false, error: 'bad_id' };
  var orders = readOrders_();
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].id === id) return { ok: true, order: publicOrder_(orders[i]) };
  }
  /* 접수 실패 사유(품절·마감 등)가 5분간 캐시에 있으면 함께 돌려줍니다 */
  var cached = null;
  try { cached = CacheService.getScriptCache().get('r_' + id); } catch (err) {}
  if (cached) {
    try { return JSON.parse(cached); } catch (err) {}
  }
  return { ok: false, error: 'not_found' };
}

/* 손님 공개 응답 — 전화번호는 절대 원문으로 내보내지 않고 마스킹만 반환 */
function publicOrder_(o) {
  return {
    id: o.id,
    orderNo: o.orderNo,
    type: o.type,
    status: o.status,
    date: o.date,
    time: o.time,
    party: o.party,
    menuText: o.menuText,
    total: o.total,
    name: o.name,
    phoneMasked: maskPhone_(o.phone),
    note: o.note,
    proposedTime: o.proposedTime,
    rejectReason: o.rejectReason,
    createdAt: o.createdAt,
    confirmedAt: o.confirmedAt
  };
}

function listForAdmin_(pin) {
  if (!checkPin_(pin)) return { ok: false, error: 'bad_pin' };
  var orders = readOrders_();
  var full = [];
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    var c = {};
    for (var k in o) c[k] = o[k];
    full.push(c);
  }
  return {
    ok: true,
    orders: full,
    settings: readSettings_(),
    serverTime: fmtKst_(new Date(), 'yyyy-MM-dd HH:mm:ss')
  };
}

/* ------------------------------ 쓰기: 접수 ------------------------------ */

function handleCreate_(d) {
  var cid = String(d.id || '').toLowerCase();
  if (!/^[a-z0-9]{8,24}$/.test(cid)) cid = '';

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return failCreate_(cid, 'busy');
  try {
    var s = readSettings_();
    var type = d.type === 'takeout' ? 'takeout' : (d.type === 'dine' ? 'dine' : '');
    if (!type) return failCreate_(cid, 'bad_type');
    if (type === 'dine' && !s.dineOpen) return failCreate_(cid, 'closed_dine');
    if (type === 'takeout' && !s.takeoutOpen) return failCreate_(cid, 'closed_takeout');

    var name = cleanText_(d.name, 20);
    var phone = normalizePhone_(d.phone);
    var note = cleanText_(d.note, 200);
    if (!name) return failCreate_(cid, 'name_required');
    if (!phone) return failCreate_(cid, 'phone_required');

    var items = Array.isArray(d.items) ? d.items : [];
    if (!items.length) return failCreate_(cid, 'items_required');
    if (items.length > 20) return failCreate_(cid, 'too_many_items');

    var total = 0, parts = [], qtyTotal = 0, i;
    for (i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var m = MENU[it.id];
      if (!m) return failCreate_(cid, 'bad_item');
      if (s.soldOut.indexOf(it.id) >= 0) return failCreate_(cid, 'sold_out');
      var qty = parseInt(it.qty, 10);
      if (!(qty >= 1 && qty <= 20)) return failCreate_(cid, 'bad_qty');
      qtyTotal += qty;
      total += m.price * qty;
      var opt = '';
      if (m.spicy) opt = (it.option === '순한맛' || it.option === '매운맛') ? it.option : '보통';
      else if (m.choice) opt = (m.choice.indexOf(it.option) >= 0) ? it.option : m.choice[0];
      parts.push(m.name + (opt ? ' (' + opt + ')' : '') + ' ×' + qty);
    }
    if (qtyTotal > 30) return failCreate_(cid, 'too_many_items');
    var menuText = parts.join(', ');

    var now = new Date();
    var today = fmtKst_(now, 'yyyy-MM-dd');
    var tomorrow = fmtKst_(new Date(now.getTime() + 24 * 3600 * 1000), 'yyyy-MM-dd');
    var date = String(d.date || today);
    var time = String(d.time || '');
    var party = 0;
    var orders = readOrders_();

    if (type === 'dine') {
      if (date !== today && date !== tomorrow) return failCreate_(cid, 'bad_date');
      if (SLOTS.indexOf(time) < 0) return failCreate_(cid, 'bad_time');
      if (date === today && time <= fmtKst_(now, 'HH:mm')) return failCreate_(cid, 'past_time');
      party = parseInt(d.party, 10);
      if (!(party >= 1 && party <= 12)) return failCreate_(cid, 'bad_party');
      var used = 0;
      for (i = 0; i < orders.length; i++) {
        var o = orders[i];
        if (o.type === 'dine' && (o.status === 'pending' || o.status === 'confirmed') && o.date === date && o.time === time) used++;
      }
      if (used >= s.maxPerSlot) return failCreate_(cid, 'slot_full');
    } else {
      if (date !== today && date !== tomorrow) date = today;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return failCreate_(cid, 'bad_time');
      if (date === today && time <= fmtKst_(now, 'HH:mm')) return failCreate_(cid, 'past_time');
      party = 0;
    }

    var id = cid;
    if (!id) id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    for (i = 0; i < orders.length; i++) {
      if (orders[i].id === id) return failCreate_(cid, 'duplicate_id');
    }

    var order = {
      orderNo: nextOrderNo_(type),
      type: type,
      status: 'pending',
      date: date,
      time: time,
      party: party,
      menuText: menuText,
      total: total,
      name: name,
      phone: phone,
      note: note,
      proposedTime: '',
      rejectReason: '',
      createdAt: fmtKst_(now, 'yyyy-MM-dd HH:mm:ss'),
      confirmedAt: '',
      id: id
    };
    appendOrder_(order);
    try { CacheService.getScriptCache().remove('r_' + id); } catch (err) {}
    return { ok: true, order: publicOrder_(order) };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function failCreate_(cid, code) {
  var out = { ok: false, error: code };
  if (cid) {
    try { CacheService.getScriptCache().put('r_' + cid, JSON.stringify(out), 300); } catch (err) {}
  }
  return out;
}

/* ------------------------------ 쓰기: 상태 변경 ------------------------------ */

function handleStatus_(d) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, error: 'busy' };
  try {
    var id = String(d.id || '').toLowerCase();
    if (!/^[a-z0-9]{6,32}$/.test(id)) return { ok: false, error: 'bad_id' };
    var orders = readOrders_();
    var idx = -1, i;
    for (i = 0; i < orders.length; i++) if (orders[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, error: 'not_found' };
    var o = orders[idx];
    var staff = checkPin_(d.pin);
    var status = String(d.status || '');
    var meta = d.meta && typeof d.meta === 'object' ? d.meta : {};
    var nowStr = fmtKst_(new Date(), 'yyyy-MM-dd HH:mm:ss');

    if (staff) {
      if (status === 'confirmed') {
        if (o.status !== 'pending' && o.status !== 'proposed') return { ok: false, error: 'bad_state' };
        o.status = 'confirmed';
        o.confirmedAt = nowStr;
        o.rejectReason = '';
        o.proposedTime = '';
      } else if (status === 'proposed') {
        if (o.status !== 'pending' && o.status !== 'proposed') return { ok: false, error: 'bad_state' };
        var nt = String(meta.proposedTime || '');
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(nt)) return { ok: false, error: 'bad_time' };
        o.status = 'proposed';
        o.proposedTime = nt;
        o.rejectReason = '';
      } else if (status === 'rejected') {
        if (o.status !== 'pending' && o.status !== 'proposed' && o.status !== 'confirmed' && o.status !== 'rejected') return { ok: false, error: 'bad_state' };
        o.status = 'rejected';
        o.rejectReason = cleanText_(meta.reason, 100);
        o.proposedTime = '';
      } else if (status === 'completed') {
        if (o.status !== 'confirmed') return { ok: false, error: 'bad_state' };
        o.status = 'completed';
      } else if (status === 'canceled') {
        o.status = 'canceled';
        o.rejectReason = cleanText_(meta.reason, 100);
      } else {
        return { ok: false, error: 'bad_status' };
      }
    } else {
      /* 손님 자가 처리 — 자기 주문의 '제안된 시간 수락' 또는 '대기·제안 상태에서 취소'만 가능 */
      if (status === 'confirmed') {
        if (o.status !== 'proposed' || !o.proposedTime) return { ok: false, error: 'bad_state' };
        o.time = o.proposedTime;
        o.proposedTime = '';
        o.status = 'confirmed';
        o.confirmedAt = nowStr;
      } else if (status === 'canceled') {
        if (o.status !== 'proposed' && o.status !== 'pending') return { ok: false, error: 'bad_state' };
        var wasProposed = o.status === 'proposed';
        o.status = 'canceled';
        o.rejectReason = wasProposed ? '고객이 시간 조정 제안을 거절함' : '고객이 요청을 취소함';
      } else {
        return { ok: false, error: 'pin_required' };
      }
    }

    writeOrderMutable_(o, idx);
    return { ok: true, order: staff ? o : publicOrder_(o) };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

/* ------------------------------ 쓰기: 설정·초기화 ------------------------------ */

function handleSettings_(d) {
  if (!checkPin_(d.pin)) return { ok: false, error: 'bad_pin' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, error: 'busy' };
  try {
    var s = readSettings_();
    var patch = d.patch && typeof d.patch === 'object' ? d.patch : {};
    if (patch.dineOpen !== undefined) s.dineOpen = !!patch.dineOpen;
    if (patch.takeoutOpen !== undefined) s.takeoutOpen = !!patch.takeoutOpen;
    if (patch.maxPerSlot !== undefined) s.maxPerSlot = clampInt_(patch.maxPerSlot, 1, 8, 3);
    if (patch.soldOut !== undefined && Array.isArray(patch.soldOut)) {
      var keep = [];
      for (var i = 0; i < patch.soldOut.length; i++) {
        var id = String(patch.soldOut[i]);
        if (MENU[id] && keep.indexOf(id) < 0) keep.push(id);
      }
      s.soldOut = keep;
    }
    s.updatedAt = fmtKst_(new Date(), 'yyyy-MM-dd HH:mm:ss');
    saveSettings_(s);
    return { ok: true, settings: s };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function handleReset_(d) {
  if (!checkPin_(d.pin)) return { ok: false, error: 'bad_pin' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, error: 'busy' };
  try {
    var sh = sheet_();
    var last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
    var props = PropertiesService.getScriptProperties();
    props.setProperty(SEQ_A_KEY, '0');
    props.setProperty(SEQ_P_KEY, '0');
    return { ok: true, reset: true };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

/* ------------------------------ 시트 ------------------------------ */

function sheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  if (ss.getSpreadsheetTimeZone() !== TZ) {
    try { ss.setSpreadsheetTimeZone(TZ); } catch (err) {}
  }
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  /* 전화번호 열은 항상 텍스트(앞자리 0 유지) */
  try { sh.getRange(2, 10, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@'); } catch (err) {}
  return sh;
}

function readOrders_() {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i];
    if (!r[15]) continue;
    out.push({
      orderNo: String(r[0] || ''),
      type: String(r[1] || ''),
      status: String(r[2] || ''),
      date: cellText_(r[3], 'yyyy-MM-dd'),
      time: cellText_(r[4], 'HH:mm'),
      party: parseInt(r[5], 10) || 0,
      menuText: String(r[6] || ''),
      total: parseInt(r[7], 10) || 0,
      name: String(r[8] || ''),
      phone: String(r[9] || ''),
      note: String(r[10] || ''),
      proposedTime: cellText_(r[11], 'HH:mm'),
      rejectReason: String(r[12] || ''),
      createdAt: cellText_(r[13], 'yyyy-MM-dd HH:mm:ss'),
      confirmedAt: cellText_(r[14], 'yyyy-MM-dd HH:mm:ss'),
      id: String(r[15] || '')
    });
  }
  return out;
}

function cellText_(v, fmt) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return fmtKst_(v, fmt);
  return String(v);
}

function appendOrder_(o) {
  var sh = sheet_();
  var row = [o.orderNo, o.type, o.status, o.date, o.time, o.party || '', o.menuText, o.total, o.name, o.phone, o.note, o.proposedTime, o.rejectReason, o.createdAt, o.confirmedAt, o.id];
  sh.appendRow(row);
}

/* 바뀔 수 있는 칸만 갱신 (상태·희망시간·조정시간·거절사유·확인시각) */
function writeOrderMutable_(o, idx) {
  var sh = sheet_();
  var r = idx + 2;
  sh.getRange(r, 3).setValue(o.status);
  sh.getRange(r, 5).setValue(o.time);
  sh.getRange(r, 12).setValue(o.proposedTime);
  sh.getRange(r, 13).setValue(o.rejectReason);
  sh.getRange(r, 15).setValue(o.confirmedAt);
}

/* ------------------------------ 설정·번호·유틸 ------------------------------ */

function readSettings_() {
  var raw = PropertiesService.getScriptProperties().getProperty(SETTINGS_KEY);
  var s = null;
  try { s = JSON.parse(raw); } catch (err) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  var soldOut = [];
  if (Array.isArray(s.soldOut)) {
    for (var i = 0; i < s.soldOut.length; i++) if (MENU[s.soldOut[i]]) soldOut.push(s.soldOut[i]);
  }
  return {
    dineOpen: s.dineOpen !== false,
    takeoutOpen: s.takeoutOpen !== false,
    maxPerSlot: clampInt_(s.maxPerSlot, 1, 8, 3),
    soldOut: soldOut,
    updatedAt: s.updatedAt || ''
  };
}

function saveSettings_(s) {
  PropertiesService.getScriptProperties().setProperty(SETTINGS_KEY, JSON.stringify(s));
}

function nextOrderNo_(type) {
  var props = PropertiesService.getScriptProperties();
  var key = type === 'dine' ? SEQ_A_KEY : SEQ_P_KEY;
  var cur = parseInt(props.getProperty(key), 10) || 0;
  cur += 1;
  props.setProperty(key, String(cur));
  var prefix = type === 'dine' ? 'A' : 'P';
  return prefix + '-' + (cur < 10 ? '0' + cur : String(cur));
}

function adminPin_() {
  var props = PropertiesService.getScriptProperties();
  var v = props.getProperty('ADMIN_PIN');
  if (!v) {
    v = '0000';
    props.setProperty('ADMIN_PIN', v);
  }
  return v;
}

function checkPin_(pin) {
  return String(pin === undefined || pin === null ? '' : pin) === adminPin_();
}

function clampInt_(v, min, max, def) {
  var n = parseInt(v, 10);
  if (!isFinite(n)) return def;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function cleanText_(v, max) {
  var s = String(v === undefined || v === null ? '' : v).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return s.slice(0, max);
}

/* 휴대폰 번호 정규화: 숫자만 남겨 01로 시작하는 10~11자리만 허용 → 010-1234-5678 형식 */
function normalizePhone_(v) {
  var d = String(v === undefined || v === null ? '' : v).replace(/\D/g, '');
  if (!/^01[0-9]{8,9}$/.test(d)) return '';
  if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
}

/* 공개 응답용 마스킹: 010-1234-5678 → 010-****-5678 */
function maskPhone_(v) {
  var d = String(v === undefined || v === null ? '' : v).replace(/\D/g, '');
  if (d.length < 9) return '';
  var stars = '';
  for (var i = 0; i < d.length - 7; i++) stars += '*';
  return d.slice(0, 3) + '-' + stars + '-' + d.slice(-4);
}

function fmtKst_(date, fmt) {
  return Utilities.formatDate(date, TZ, fmt);
}

/* ------------------------------ 최초 1회 설정용 (편집기에서 실행) ------------------------------ */
function setupDemo() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_PIN')) props.setProperty('ADMIN_PIN', '0000');
  props.setProperty(SEQ_A_KEY, '0');
  props.setProperty(SEQ_P_KEY, '0');
  saveSettings_({ dineOpen: true, takeoutOpen: true, maxPerSlot: 3, soldOut: [], updatedAt: fmtKst_(new Date(), 'yyyy-MM-dd HH:mm:ss') });
  sheet_();
  return 'ok';
}
