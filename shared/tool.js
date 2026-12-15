/* ============================================================
   Web Tools — shared runtime (UI helpers only, 계산 로직 없음)
   ============================================================ */
(function () {
  'use strict';

  var CFG = {
    adsense: { client: 'ca-pub-9274941720298569' },
    coupang: { partnerId: 'AF8739977' }
  };

  function qsa(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  /* ---------------------------------------------------- 숫자/문자 포맷 */
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function comma(n, digits) {
    var d = digits == null ? 0 : digits;
    var v = num(n);
    var neg = v < 0;
    var fixed = Math.abs(v).toFixed(d);
    var parts = fixed.split('.');
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var out = intPart + (parts[1] ? '.' + parts[1] : '');
    return (neg ? '-' : '') + out;
  }
  function won(n) { return comma(Math.round(num(n))) + '원'; }
  function wonShort(n) {
    n = Math.round(num(n));
    if (Math.abs(n) >= 100000000) return (n / 100000000).toFixed(n % 100000000 === 0 ? 0 : 2) + '억원';
    if (Math.abs(n) >= 10000) return comma(Math.round(n / 10000)) + '만원';
    return comma(n) + '원';
  }
  function pct(n, digits) { return comma(n, digits == null ? 1 : digits) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, num(v))); }

  /* ---------------------------------------------------- 광고 슬롯 */
  function initAds() {
    var slots = qsa('[data-ad]');
    if (!slots.length) return;
    slots.forEach(function (slot) {
      var ins = slot.querySelector('ins.adsbygoogle');
      var id = slot.getAttribute('data-ad') || '';
      var note = slot.querySelector('.ad-note');
      var numeric = /^\d{6,}$/.test(id);
      if (ins && numeric) {
        ins.setAttribute('data-ad-client', CFG.adsense.client);
        ins.setAttribute('data-ad-slot', id);
        ins.setAttribute('data-ad-format', 'auto');
        ins.setAttribute('data-full-width-responsive', 'true');
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 승인 전 */ }
      } else {
        if (ins) ins.style.display = 'none';
        if (note) note.hidden = false;
      }
    });
  }

  /* ---------------------------------------------------- 쿠팡 파트너스 */
  function initAffiliate() {
    qsa('a[data-coupang]').forEach(function (a) {
      var subid = a.getAttribute('data-subid') || 'webtools';
      var current = a.getAttribute('href') || '';
      if (current.indexOf('link.coupang.com') < 0) {
        current = 'https://link.coupang.com/re/AFFSDP?lptag=' + encodeURIComponent(CFG.coupang.partnerId) +
          '&subid=' + encodeURIComponent(subid);
        a.setAttribute('href', current);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'nofollow sponsored noopener');
    });
  }

  /* ---------------------------------------------------- 토스트/복사 */
  var toastEl = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('is-on'); }, 1800);
  }
  function copy(text) {
    if (!text) { toast('복사할 내용이 없습니다'); return; }
    var done = function () { toast('복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (e) { toast('복사에 실패했습니다'); }
    document.body.removeChild(ta);
  }

  /* ---------------------------------------------------- 탭 */
  function initTabs(root) {
    var scope = root || document;
    qsa('[data-tabs]', scope).forEach(function (tabs) {
      var buttons = qsa('[role="tab"]', tabs);
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          buttons.forEach(function (b) {
            var on = b === btn;
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            var panel = document.getElementById(b.getAttribute('aria-controls'));
            if (panel) panel.hidden = !on;
          });
          if (window.location.hash !== '#' + btn.id) {
            history.replaceState(null, '', '#' + btn.id);
          }
        });
      });
      var active = buttons.filter(function (b) { return b.getAttribute('aria-selected') === 'true'; })[0];
      if (active) {
        var panel = document.getElementById(active.getAttribute('aria-controls'));
        if (panel) panel.hidden = false;
      }
    });
  }

  /* ---------------------------------------------------- 입력 유틸 */
  function bindNumber(input, onChange, opts) {
    if (!input) return;
    var o = opts || {};
    input.addEventListener('input', function () { onChange(parseNumber(input.value, o)); });
    input.addEventListener('blur', function () {
      var v = parseNumber(input.value, o);
      if (o.format !== false && v) input.value = comma(v);
      onChange(v);
    });
    var v0 = parseNumber(input.value, o);
    if (o.format !== false && v0) input.value = comma(v0);
  }
  function parseNumber(str, opts) {
    var o = opts || {};
    if (str == null) return 0;
    var s = String(str).replace(/[,\s원₩]/g, '');
    if (!s) return 0;
    var mult = 1;
    if (/억$/.test(s)) { mult = 100000000; s = s.replace(/억$/, ''); }
    else if (/만$/.test(s)) { mult = 10000; s = s.replace(/만$/, ''); }
    var n = parseFloat(s);
    if (!isFinite(n)) n = 0;
    var out = n * mult;
    if (o.max != null) out = Math.min(o.max, out);
    if (o.min != null) out = Math.max(o.min, out);
    return Math.round(out);
  }
  function todayStamp() {
    var d = new Date();
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  window.Tools = {
    CFG: CFG, qsa: qsa, num: num, comma: comma, won: won, wonShort: wonShort, pct: pct,
    clamp: clamp, toast: toast, copy: copy, initTabs: initTabs, bindNumber: bindNumber,
    parseNumber: parseNumber, todayStamp: todayStamp
  };

  document.addEventListener('DOMContentLoaded', function () {
    initAds();
    initAffiliate();
    initTabs();
  });
})();
