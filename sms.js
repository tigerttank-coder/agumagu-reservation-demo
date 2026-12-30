/* =====================================================================
   아구마구 문자(SMS) 문구·링크 도우미 (사장님 화면 전용)
   ---------------------------------------------------------------------
   · 문자 문구는 모두 이 파일 한 곳에서 만듭니다.
   · sms: 링크는 OS마다 문법이 달라요.
       iOS  : sms:<번호>&body=<문구>
       Android / 그 외 : sms:<번호>?body=<문구>
   · 무료 웹 버전은 문자 앱을 열어 수신번호·문구를 채워 줄 뿐, 자동 발송은 하지 않습니다.
     (완전 자동 발송은 추후 SMS/알림톡 API 연동 시 가능)
   ===================================================================== */
(function (root) {
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* 'YYYY-MM-DD' → '12월 30일 (수)' */
  function dateLabel(ymd) {
    if (!ymd) return '';
    var p = String(ymd).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return Number(p[1]) + '월 ' + Number(p[2]) + '일 (' + w + ')';
  }

  function isIOS(ua) {
    ua = ua || (typeof navigator !== 'undefined' ? navigator.userAgent : '');
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) return true;
    return false;
  }

  function digitsOf(phone) { return String(phone == null ? '' : phone).replace(/\D/g, ''); }

  /* OS에 맞는 sms: 링크 만들기 */
  function buildUrl(phone, msg, ua) {
    var d = digitsOf(phone);
    var enc = encodeURIComponent(String(msg == null ? '' : msg));
    return isIOS(ua) ? ('sms:' + d + '&body=' + enc) : ('sms:' + d + '?body=' + enc);
  }

  function shopName(cfg) { return (cfg && cfg.SHOP_NAME) || '아구마구'; }
  function shopPhone(cfg) { return (cfg && cfg.SHOP_PHONE) || '010-0000-0000'; }

  /* 매장 예약 수락 / 포장 주문 수락 */
  function acceptMsg(order, cfg) {
    var nm = shopName(cfg);
    var menu = String(order.menuText || '').trim();
    if (order.type === 'takeout') {
      return '[' + nm + '] ' + order.name + '님, ' + order.time + ' 포장 주문 예약이 완료 되었습니다. (주문번호 ' + order.orderNo + ') 메뉴: ' + menu;
    }
    return '[' + nm + '] ' + order.name + '님, ' + dateLabel(order.date) + ' ' + order.time + ' (' + order.party + '명) 예약이 완료 되었습니다. (주문번호 ' + order.orderNo + ') 메뉴: ' + menu;
  }

  /* 불가(거절) 안내 — 사유는 선택 */
  function rejectMsg(order, reason, cfg) {
    var nm = shopName(cfg);
    var r = String(reason == null ? '' : reason).trim();
    return '[' + nm + '] ' + order.name + '님, 지금 예약이 불가능 합니다.' + (r ? ' (사유: ' + r + ')' : '') + ' 문의: ' + shopPhone(cfg);
  }

  /* 시간 조정 제안 */
  function proposeMsg(order, newTime, cfg) {
    var nm = shopName(cfg);
    return '[' + nm + '] ' + order.name + '님, ' + order.time + '은 어려워 ' + newTime + '으로 가능할까요? 주문 확인 화면에서 수락/취소 부탁드립니다. 문의: ' + shopPhone(cfg);
  }

  root.AgumaguSms = {
    isIOS: isIOS,
    buildUrl: buildUrl,
    acceptMsg: acceptMsg,
    rejectMsg: rejectMsg,
    proposeMsg: proposeMsg,
    dateLabel: dateLabel,
    digitsOf: digitsOf,
    pad2: pad2
  };
})(typeof window !== 'undefined' ? window : globalThis);
