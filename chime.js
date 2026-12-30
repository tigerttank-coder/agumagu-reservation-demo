/* =====================================================================
   아구마구 차임벨 (Web Audio — 외부 음원 파일 없이 브라우저에서 합성)
   · 손님 화면: 예약 완료 축하 차임(confirm)
   · 사장님 화면: 딩동 차임벨(dingdong) — 새 주문이 올 때마다 반복 재생
   ===================================================================== */
(function () {
  var ctx = null;

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function tone(freq, start, dur, gainPeak, type) {
    var c = ensure();
    if (!c) return;
    try {
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      o.connect(g);
      g.connect(c.destination);
      var t0 = c.currentTime + start;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch (e) {}
  }

  window.AgumaguChime = {
    unlock: function () { ensure(); },
    isSupported: function () { return !!(window.AudioContext || window.webkitAudioContext); },
    /* 손님: 예약 완료 — 맑은 두 음 */
    confirm: function () {
      tone(880, 0, 0.5, 0.18, 'sine');
      tone(1318.51, 0.16, 0.75, 0.18, 'sine');
      tone(1760, 0.16, 0.5, 0.05, 'sine');
    },
    /* 사장님: 딩동 문종 차임벨 */
    dingdong: function () {
      tone(987.77, 0, 0.55, 0.3, 'sine');   /* 딩 (B5) */
      tone(783.99, 0.26, 0.9, 0.28, 'sine'); /* 동 (G5) */
      tone(1975.53, 0, 0.35, 0.06, 'sine');
      tone(1567.98, 0.26, 0.5, 0.05, 'sine');
    }
  };
})();
