/* =====================================================================
   아구마구 메뉴·시간 슬롯 데이터 (손님 화면 · 사장님 화면 공용)
   ---------------------------------------------------------------------
   ★ 기존 요리비아구찜 메뉴 기준 · 오픈 시 변경 가능
     (menu.js 의 items 와 apps-script/Code.gs 의 MENU 표를 같은 id·이름·가격으로 함께 고칩니다)
   가격은 표시용이며, 실제 합계는 Apps Script(Code.gs)에서 같은 표로 다시 계산합니다.
   ===================================================================== */
window.AGUMAGU_MENU = {
  sampleMenuNote: '기존 요리비아구찜 메뉴 기준 · 오픈 시 변경 가능',
  categories: [
    {
      id: 'main',
      title: '메인 찜·구이',
      items: [
        { id: 'm1', name: '아구찜', price: 36000, spicy: true },
        { id: 'm2', name: '살마니아구찜', price: 35000, spicy: true },
        { id: 'm3', name: '통문어 아구 해물찜', price: 51000, spicy: true },
        { id: 'm4', name: '알곤이찜', price: 37000, spicy: true },
        { id: 'm5', name: '낙지해물찜', price: 41000, spicy: true },
        { id: 'm6', name: '해물뼈찜', price: 44000, spicy: true },
        { id: 'm7', name: '직화뼈구이', price: 37000, spicy: true }
      ]
    },
    {
      id: 'side',
      title: '데침·사이드·식사',
      items: [
        { id: 'm8', name: '통문어데침', price: 30000 },
        { id: 'm9', name: '낙지데침', price: 30000 },
        { id: 'm10', name: '물냉면 / 비빔냉면 + 갈비', price: 11000, choice: ['물냉면', '비빔냉면'], sub: '물냉면 · 비빔냉면 선택' },
        { id: 'm11', name: '냉묵사발', price: 6500 },
        { id: 'm12', name: '계란찜', price: 5000 }
      ]
    }
  ],
  /* 매장 예약 시간 슬롯: 11:30 ~ 22:30 (30분 단위, 23개) */
  slots: ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30'],
  spicyOptions: ['순한맛', '보통', '매운맛']
};

/* 메뉴 id → 아이템 객체 */
window.AGUMAGU_ITEMS = (function () {
  var map = {};
  window.AGUMAGU_MENU.categories.forEach(function (c) {
    c.items.forEach(function (it) { map[it.id] = it; });
  });
  return map;
})();

/* 공용 포맷 도우미 */
window.AGUMAGU_UTIL = {
  won: function (n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; },
  pad2: function (n) { return (n < 10 ? '0' : '') + n; },
  /* 'YYYY-MM-DD' → '12월 30일 (수)' */
  dateLabel: function (ymd) {
    if (!ymd) return '';
    var p = ymd.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return Number(p[1]) + '월 ' + Number(p[2]) + '일 (' + w + ')';
  },
  /* 'YYYY-MM-DD' → '12/30 (수)' */
  dateShort: function (ymd) {
    if (!ymd) return '';
    var p = ymd.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return Number(p[1]) + '/' + Number(p[2]) + ' (' + w + ')';
  },
  /* 'HH:MM' + 분 → 'HH:MM' (24시 넘으면 23:59로 고정) */
  addMinutes: function (hhmm, mins) {
    var p = String(hhmm || '0:0').split(':');
    var t = Number(p[0]) * 60 + Number(p[1]) + mins;
    if (t > 23 * 60 + 59) t = 23 * 60 + 59;
    return window.AGUMAGU_UTIL.pad2(Math.floor(t / 60)) + ':' + window.AGUMAGU_UTIL.pad2(t % 60);
  },
  /* 'YYYY-MM-DD HH:mm:ss' (KST) → Date */
  parseKst: function (s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) - 9, Number(m[5]), Number(m[6] || 0)));
  },
  /* 전화번호 입력 자동 포맷: 숫자만 받아 010-1234-5678 / 010-123-4567 */
  formatPhone: function (raw) {
    var d = String(raw || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  },
  isValidPhone: function (raw) {
    var d = String(raw || '').replace(/\D/g, '');
    return /^01[0-9]{8,9}$/.test(d);
  },
  phoneDigits: function (raw) { return String(raw || '').replace(/\D/g, ''); }
};
