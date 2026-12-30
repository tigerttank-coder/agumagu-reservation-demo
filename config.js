/* =====================================================================
   AGUMAGU · 아구마구 예약·포장 데모 — 공통 설정
   ---------------------------------------------------------------------
   MODE          'gas'  : Google Apps Script 무료 백엔드 + 3.5초 폴링
                   'firebase' / 'supabase' : 나중에 <1초 실시간으로 바꿀 때 (api.js에 어댑터만 추가)
   API_BASE_URL  Apps Script 웹 앱 배포 주소(…/exec)
   POLL_MS       화면이 서버를 다시 읽는 간격(ms). 무료 폴링 데모는 3500ms(3.5초)
   DEMO_PIN      데모용 사장님 PIN (Apps Script Script Properties 의 ADMIN_PIN 과 같아야 합니다)
   SHEET_URL     실제 주문이 쌓이는 구글 시트(보기용 링크)

   ↓↓ 매장 정보는 여기 한 곳만 고치면 화면·문자 문구·QR 허브에 모두 반영됩니다 ↓↓
   ===================================================================== */
window.AGUMAGU_CONFIG = {
  MODE: 'gas',
  API_BASE_URL: 'https://script.google.com/macros/s/AKfycbxBu1hhzeqgv7Kc-PJG2sXfflpv_GfdekHDvZbM1WlGbAQuf0hu-11UICPwmTIQs0oF/exec',
  POLL_MS: 3500,
  DEMO_PIN: '0000',

  SHOP_NAME: '아구마구',
  SHOP_EN: 'AGUMAGU',
  SHOP_SUBTITLE: '요리비아구찜 → AGUMAGU · 1월 15일(금) 리뉴얼 오픈',
  SHOP_ADDRESS: '서울 강서구 화곡로68길 132, 1층 (등촌동)',
  SHOP_PHONE: '02-2658-0517',
  SHOP_HOURS: '월~토 11:30 ~ 24:00 (LO 23:00) · 매달 1·3번째 일요일 휴무',

  SHEET_URL: 'https://docs.google.com/spreadsheets/d/19o2M20Sq6PzjEIlaWGHDVKSUgxE9Hc_rU5QWy5jITnk/edit'
};
