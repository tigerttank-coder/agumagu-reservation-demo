# AGUMAGU · 아구마구 — QR 예약·포장 데모

요리비아구찜 → **AGUMAGU(아구마구)** 리뉴얼 오픈(1월 15일 금요일)에 맞춘 **무료** QR 매장 예약·포장 주문 데모입니다.
폰으로 QR을 찍어 신청하면 **3~5초 안에** 사장님 태블릿 보드에 딩동 알람이 뜨고,
`✅ 수락 · 완료 문자` / `✕ 불가 · 안내 문자` 버튼을 누르면 **문자 앱에 수신번호·문구가 채워져 열립니다.**

> ⚠️ 데모입니다. 실제 주문이 접수되지 않는 테스트용 사이트이며, 입력한 이름·전화번호는 데모용 구글 시트에만 저장됩니다.
> 테스트 시에는 **본인 번호만** 입력해 주세요.

## 실행 주소 (GitHub Pages)

| 화면 | 주소 |
| --- | --- |
| QR 허브 (친구 시연용) | https://tigerttank-coder.github.io/agumagu-reservation-demo/qr.html |
| 손님용 · 매장 예약 | https://tigerttank-coder.github.io/agumagu-reservation-demo/index.html?mode=dine |
| 손님용 · 포장 주문 | https://tigerttank-coder.github.io/agumagu-reservation-demo/index.html?mode=takeout |
| 사장님 태블릿 보드 | https://tigerttank-coder.github.io/agumagu-reservation-demo/admin.html |
| 주문 내역 구글 시트 | https://docs.google.com/spreadsheets/d/19o2M20Sq6PzjEIlaWGHDVKSUgxE9Hc_rU5QWy5jITnk/edit |

- **데모 PIN**: `0000` (사장님 보드 입장 · 쓰기 요청에 사용)
- **QR 이미지**: `assets/qr-dine.png`, `assets/qr-takeout.png` (저장소에 PNG로 들어 있어 외부 CDN 없이 바로 인쇄 가능)
- **간판 이미지**: `assets/agumagu-sign.jpg`

## 3단계 시연 순서

1. 태블릿에서 `admin.html` → PIN `0000` → **🔔 영업 시작 · 알람 켜기**
2. 폰으로 `qr.html`의 **매장 예약 QR** 또는 **포장 주문 QR**을 찍고 이름·휴대폰 번호·메뉴를 골라 신청
3. 3~5초 안에 태블릿에 **딩동 차임벨 + 새 주문 알림 팝업** → **✅ 수락 · 완료 문자** → 폰 화면이 **✅ 예약 완료!** 로 자동 전환되고, 문자 앱에 완료 문구가 채워져 열립니다.

## 동작 방식 (무료 구성)

```
폰(index.html) ── 쓰기: text/plain POST ──▶ Google Apps Script (/exec)
       ▲                                        │  LockService + 검증(메뉴·가격·품절·정원)
       └── 읽기: JSONP 3.5초 폴링 ◀────────────┤  구글 시트 '아구마구 예약·포장 데모'에 행 추가/갱신
태블릿(admin.html) ── 같은 /exec 를 3.5초마다 JSONP 폴링 ──┘
```

- **무료 한도**: GitHub Pages(무료) + Google Apps Script(무료 일일 실행 시간 한도 내) + Google Sheets(무료).
  손님 1명 화면 + 태블릿 1대가 약 3.5초마다 조회해도 데모 규모에서는 무료 한도 안에서 충분합니다.
- **동기화 간격**: `config.js`의 `POLL_MS = 3500` (3.5초). 실제 예약이 몰리는 매장용으로는 아래처럼 업그레이드합니다.
- **CORS**: Apps Script 특성상 읽기는 JSONP(script 태그), 쓰기는 `Content-Type: text/plain` POST(프리플라이트 없음) 후 재조회로 반영을 확인합니다.
- **문자(SMS)**: 무료 웹 버전은 `sms:` 링크로 **문자 앱을 열어 수신번호·문구를 채워 줄 뿐 자동 발송하지 않습니다**(전송 1번 터치).
  - iOS: `sms:<번호>&body=<문구>` / Android·기타: `sms:<번호>?body=<문구>` (자동 판별)
  - 완전 자동 발송은 추후 SMS/알림톡 API(알리고·네이버 클라우드 SENS·솔라피 등) 연동 시 `api.js`에 함수 하나를 추가하면 됩니다.
- **개인정보**
  - 손님 공개 조회(`?action=order&id=...`)는 전화번호를 **마스킹(`010-****-5678`)만** 반환합니다.
  - 전체 전화번호는 PIN 인증을 통과한 사장님 목록(`?action=list&pin=...`)에만 반환됩니다.
  - 구글 시트에는 전화번호 열을 텍스트 형식으로 저장해 앞자리 `0`이 사라지지 않게 했습니다.

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 손님용 QR 예약·포장 주문 (모드 탭·메뉴·시간 슬롯·휴대폰 번호·실시간 주문 상태) |
| `admin.html` | 사장님 태블릿 보드 (PIN 입장·딩동 알람·수락/시간 조정/불가 + 문자 연동·설정·CSV) |
| `qr.html` | QR 허브 (매장 예약/포장 QR 2장 + 태블릿 보드 안내 + 3단계 시연 순서) |
| `config.js` | **매장 정보 한 곳** (상호·주소·전화·영업시간·PIN·폴링 간격·시트 주소) |
| `menu.js` | 메뉴·가격·시간 슬롯 데이터 (화면 표시용) |
| `api.js` | **모든 백엔드 통신 어댑터** (교체 지점) |
| `sms.js` | 문자 문구 템플릿 + iOS/Android `sms:` 링크 생성 |
| `chime.js` | Web Audio 딩동 차임벨·완료 차임(외부 음원 없음) |
| `styles.css` | 레트로 마퀴 테마 (크림 `#FAF4E6` · 마퀴 레드 `#B42318` · 웨이브 틸 `#0F6E6E` · 벌브 앰버 `#D97706`) |
| `assets/` | 간판 이미지, QR PNG 2장 |
| `apps-script/Code.gs` | Google Apps Script 백엔드 (시트 저장·검증·PIN 보호·JSONP/POST) |

## 매장 정보·메뉴 바꾸기 (1분)

1. `config.js` — `SHOP_NAME`, `SHOP_SUBTITLE`, `SHOP_ADDRESS`, `SHOP_PHONE`, `SHOP_HOURS`만 실제 정보로 고치면 화면·QR 허브·문자 문구에 모두 반영됩니다.
2. `menu.js` — `categories`의 메뉴 이름·가격·품절 옵션을 실제 메뉴로 교체합니다.
3. `apps-script/Code.gs` — 같은 메뉴·가격을 `MENU` 표에도 똑같이 고친 뒤 새 버전으로 재배포합니다(서버가 금액을 다시 계산합니다).
4. `SHOP_PHONE`은 기본값이 실제 매장 번호 `02-2658-0517`이며, 바꾸면 불가·제안 문자 문의처도 함께 바뀝니다.

## 3~5초 폴링 → 1초 이하 실시간으로 업그레이드

UI는 `api.js`의 아래 7개 함수 모양만 알고 있습니다. `config.js`의 `MODE`를 바꾸고 같은 모양의 어댑터를 `api.js`에 하나 더 넣으면 **HTML은 한 줄도 고치지 않습니다.**

```js
getSettings()
listOrders(pin)
getOrder(id)
createOrder(payload)
updateOrderStatus(id, status, meta, opts)
updateSettings(patch, pin)
resetDemo(pin)
```

- **Firebase Firestore**: `onSnapshot` 구독으로 `<1초` 실시간 반영 (무료 Spark 요금제 내 데모 가능)
- **Supabase Realtime**: Postgres 테이블 + Realtime 구독 (무료 티어)
- `Code.gs`의 검증 로직(메뉴·가격·품절·정원·PIN)은 서버 규칙(Security Rules / Edge Function)으로 옮기면 됩니다.

## Apps Script 재배포 (코드 수정 후)

1. script.google.com에서 이 프로젝트(`agumagu_reservation_v1`)를 엽니다.
2. `Code.gs` 전체를 새 내용으로 붙여넣고 저장(💾).
3. **배포 → 배포 관리 → ✏️ 수정 → 버전 [새 버전] → 배포**.
4. `/exec` 주소가 그대로면 `config.js`는 고칠 것이 없습니다.

주문 시트 초기화가 필요하면 사장님 보드 **⚙️ 설정 → 🧹 데모 주문 초기화**를 누르면 됩니다(주문번호도 `A-01`·`P-01`부터 다시 시작).

## QR 다시 만들기

```bash
python3 - <<'PY'
import qrcode
base = "https://tigerttank-coder.github.io/agumagu-reservation-demo/index.html"
qrcode.make(base + "?mode=dine").save("assets/qr-dine.png")
qrcode.make(base + "?mode=takeout").save("assets/qr-takeout.png")
PY
```
