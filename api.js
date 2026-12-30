/* =====================================================================
   아구마구 (AGUMAGU) 백엔드 어댑터 — 모든 서버 통신은 이 파일 하나에 모여 있습니다.
   ---------------------------------------------------------------------
   어댑터 인터페이스 (UI는 이 모양만 알고 있으면 됩니다)
     getSettings()
     listOrders(pin)
     getOrder(id)
     createOrder(payload)
     updateOrderStatus(id, status, meta, opts)
     updateSettings(patch, pin)
     resetDemo(pin)

   지금은 MODE = 'gas' (Google Apps Script 무료 웹 앱)
     · 읽기 : JSONP(script 태그) — CORS 없이 어디서든 동작
     · 쓰기 : fetch(text/plain POST, no-cors) — CORS 프리플라이트가 없음. 응답은 읽지 않고
              이어지는 조회(주문 id 조회 / 목록 조회)로 실제 반영을 확인합니다.
     · 동기화 간격 : config.js 의 POLL_MS = 3500 (3.5초)

   나중에 <1초 실시간으로 바꿀 때
     · config.js 의 MODE 를 'firebase' 또는 'supabase' 로 바꾸고, 아래와 똑같은 모양의
       어댑터(예: firebaseAdapter)를 추가해 window.AgumaguAPI 로 돌려주면 됩니다.
       UI 코드(index.html / admin.html)는 한 줄도 바꾸지 않아도 됩니다.
   ===================================================================== */
(function () {
  var CFG = window.AGUMAGU_CONFIG || {};
  var API_URL = CFG.API_BASE_URL || '';
  var POLL_MS = CFG.POLL_MS || 3500;

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function genId() {
    /* 주문 id — 손님이 먼저 만들고 서버에 함께 보냅니다. 이 id를 아는 사람만 그 주문 1건을 조회할 수 있습니다. */
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = 'o';
    for (var i = 0; i < 11; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }

  /* ------------------------------ JSONP 읽기 ------------------------------ */
  function jsonp(params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!API_URL) { reject(new Error('api_not_configured')); return; }
      var cb = '__agumagu_cb_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { finish(null, new Error('timeout')); }, timeoutMs || 9000);

      function cleanup() {
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
        clearTimeout(timer);
      }
      function finish(data, err) {
        if (done) return;
        done = true;
        cleanup();
        if (err) reject(err); else resolve(data || {});
      }

      window[cb] = function (data) { finish(data); };
      s.onerror = function () { finish(null, new Error('network')); };

      var q = ['callback=' + encodeURIComponent(cb)];
      for (var k in params) {
        if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null) {
          q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
        }
      }
      q.push('_=' + Date.now());
      s.src = API_URL + (API_URL.indexOf('?') < 0 ? '?' : '&') + q.join('&');
      document.head.appendChild(s);
    });
  }

  /* ------------------------------ POST 쓰기 ------------------------------ */
  function post(body) {
    if (!API_URL) return Promise.reject(new Error('api_not_configured'));
    return fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function () { return true; });
  }

  /* ------------------------------ GAS 어댑터 ------------------------------ */
  var gasAdapter = {
    mode: 'gas',
    pollMs: POLL_MS,

    getSettings: function () {
      return jsonp({ action: 'settings' });
    },

    listOrders: function (pin) {
      return jsonp({ action: 'list', pin: pin || CFG.DEMO_PIN || '' });
    },

    getOrder: function (id) {
      return jsonp({ action: 'order', id: id });
    },

    createOrder: function (payload) {
      var p = {};
      for (var k in payload) p[k] = payload[k];
      if (!p.id) p.id = genId();
      p.action = 'create';

      return post(p).then(function () {
        /* 쓰기 응답은 no-cors라 읽을 수 없으므로, 같은 id로 조회될 때까지 짧게 기다립니다(보통 0.5~2초).
           서버가 거절하면 5분간 캐시에 남긴 사유(품절·마감·전화번호 오류 등)를 order 조회로 돌려받습니다. */
        var deadline = Date.now() + 12000;
        function poll() {
          if (Date.now() > deadline) return { ok: false, error: 'timeout' };
          return wait(650).then(function () {
            return jsonp({ action: 'order', id: p.id }, 6000).then(function (r) {
              if (r && r.ok && r.order) return { ok: true, order: r.order };
              if (r && r.ok === false && r.error && r.error !== 'not_found') return r;
              return poll();
            });
          }).catch(function () { return poll(); });
        }
        return poll();
      });
    },

    updateOrderStatus: function (id, status, meta, opts) {
      opts = opts || {};
      var body = { action: 'status', id: id, status: status, meta: meta || {} };
      if (opts.pin) body.pin = opts.pin;

      return post(body).then(function () {
        var deadline = Date.now() + 10000;
        function poll() {
          if (Date.now() > deadline) return { ok: false, error: 'timeout' };
          return wait(600).then(function () {
            if (opts.pin) {
              return jsonp({ action: 'list', pin: opts.pin }, 6000).then(function (l) {
                if (l && l.ok && l.orders) {
                  for (var i = 0; i < l.orders.length; i++) {
                    if (l.orders[i].id === id) {
                      if (l.orders[i].status === status) return { ok: true, order: l.orders[i], all: l };
                      break;
                    }
                  }
                }
                return poll();
              }).catch(function () { return poll(); });
            }
            return jsonp({ action: 'order', id: id }, 6000).then(function (r) {
              if (r && r.ok && r.order && r.order.status === status) return { ok: true, order: r.order };
              return poll();
            }).catch(function () { return poll(); });
          });
        }
        return poll();
      });
    },

    updateSettings: function (patch, pin) {
      return post({ action: 'settings', pin: pin || CFG.DEMO_PIN || '', patch: patch || {} }).then(function () {
        return wait(500);
      }).then(function () {
        return jsonp({ action: 'settings' });
      });
    },

    resetDemo: function (pin) {
      return post({ action: 'reset', pin: pin || CFG.DEMO_PIN || '' }).then(function () {
        return wait(600);
      }).then(function () {
        return { ok: true };
      });
    },

    _genId: genId
  };

  window.AgumaguAPI = gasAdapter;
})();
