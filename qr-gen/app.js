/* ============================================================
   qr-gen/app.js — 화면 배선 (QR 생성은 qr.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var COUPANG_PARTNER = 'AF8739977';
  var state = { tab: 'text', fg: '#000000', bg: '#ffffff', code: null };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value == null ? '' : e.value) : ''; }
  function checked(id) { var e = $(id); return !!(e && e.checked); }
  function setText(id, text) { var e = $(id); if (e) e.textContent = text == null ? '' : String(text); }
  function setHtml(id, html) { var e = $(id); if (e) e.innerHTML = html; }
  function show(id, visible) { var e = $(id); if (e) e.hidden = !visible; }

  function clampInt(v, lo, hi, fallback) {
    var n = parseInt(String(v).replace(/[^0-9-]/g, ''), 10);
    if (!isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  function normalizeHex(v, fallback) {
    var s = String(v == null ? '' : v).trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(s)) return '#' + s.replace('#', '').toLowerCase();
    if (/^#?[0-9a-fA-F]{3}$/.test(s)) {
      var t = s.replace('#', '');
      return '#' + t[0] + t[0] + t[1] + t[1] + t[2] + t[2];
    }
    return fallback;
  }

  function numComma(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function luminance(hex) {
    var h = hex.replace('#', '');
    var rgb = [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; });
    var lin = rgb.map(function (c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }
  function contrastRatio(a, b) {
    var l1 = luminance(a), l2 = luminance(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  /* ---------------------------------------------------- 데이터 만들기 */
  function buildPayload() {
    var QRGen = global.QRGen;
    if (!QRGen) return '';
    if (state.tab === 'wifi') {
      var ssid = val('wifi-ssid').trim();
      if (!ssid) return '';
      return QRGen.wifiPayload({
        ssid: ssid,
        password: val('wifi-password'),
        security: val('wifi-security') || 'WPA',
        hidden: checked('wifi-hidden')
      });
    }
    if (state.tab === 'vcard') {
      var name = val('v-name').trim();
      if (!name) return '';
      return QRGen.vcardPayload({
        name: name,
        org: val('v-org').trim(),
        title: val('v-title').trim(),
        phone: val('v-phone').trim(),
        email: val('v-email').trim(),
        url: val('v-url').trim(),
        address: val('v-address').trim()
      });
    }
    return val('qr-text').replace(/\s+$/, '');
  }

  function renderOptions() {
    return {
      size: clampInt(val('size'), 128, 2048, 512),
      margin: clampInt(val('margin'), 0, 16, 4),
      fg: normalizeHex(val('fg-hex'), '#000000'),
      bg: normalizeHex(val('bg-hex'), '#ffffff')
    };
  }

  /* ---------------------------------------------------- SVG 만들기 */
  function toSvg(code, o) {
    var n = code.size;
    var margin = o.margin;
    var total = n + margin * 2;
    var d = '';
    for (var y = 0; y < n; y++) {
      var x = 0;
      while (x < n) {
        if (!code.modules[y][x]) { x++; continue; }
        var start = x;
        while (x < n && code.modules[y][x]) x++;
        var w = x - start;
        d += 'M' + (start + margin) + ' ' + (y + margin) + 'h' + w + 'v1h-' + w + 'z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + o.size + '" height="' + o.size +
      '" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR 코드">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + o.bg + '"/>' +
      '<path fill="' + o.fg + '" d="' + d + '"/></svg>';
  }

  /* ---------------------------------------------------- 캔버스 그리기 */
  function drawCanvas(code, o) {
    var el = $('qr-canvas');
    if (!el || typeof el.getContext !== 'function') return false;
    var ctx = null;
    try { ctx = el.getContext('2d'); } catch (e) { return false; }
    if (!ctx) return false;
    var total = code.size + o.margin * 2;
    var size = o.size;
    el.width = size;
    el.height = size;
    var cell = size / total;
    ctx.fillStyle = o.bg;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = o.fg;
    for (var y = 0; y < code.size; y++) {
      for (var x = 0; x < code.size; x++) {
        if (!code.modules[y][x]) continue;
        var x0 = Math.round((x + o.margin) * cell);
        var y0 = Math.round((y + o.margin) * cell);
        var x1 = Math.round((x + o.margin + 1) * cell);
        var y1 = Math.round((y + o.margin + 1) * cell);
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      }
    }
    return true;
  }

  /* ---------------------------------------------------- 메인 렌더 */
  function render() {
    var QRGen = global.QRGen;
    if (!QRGen) return;
    var o = renderOptions();
    var payload = buildPayload();
    var errEl = $('qr-error');

    if (!payload) {
      state.code = null;
      if (errEl) {
        errEl.textContent = state.tab === 'wifi' ? '와이파이 이름(SSID)을 입력하세요.'
          : (state.tab === 'vcard' ? '이름을 입력하세요.' : '링크나 텍스트를 입력하세요.');
        errEl.hidden = false;
      }
      setText('qr-version', '—');
      setText('qr-modules', '—');
      setText('qr-bytes', '0');
      clearCanvas();
      disable(true);
      return;
    }

    var code;
    try {
      code = QRGen.encode(payload, { ecl: val('ecl') || 'M' });
    } catch (e) {
      state.code = null;
      if (errEl) {
        var eclNow = val('ecl') || 'M';
        var limit = QRGen.maxBytes ? QRGen.maxBytes(eclNow) : 0;
        errEl.textContent = '내용이 너무 길어 QR로 만들 수 없습니다. ' + eclNow + ' 기준 최대 ' +
          (limit ? numComma(limit) + '바이트(한글 약 ' + numComma(Math.floor(limit / 3)) + '자)' : '') +
          '입니다. 글자 수를 줄이거나 오류정정 수준을 낮추세요.';
        errEl.hidden = false;
      }
      setText('qr-version', '—');
      setText('qr-modules', '—');
      clearCanvas();
      disable(true);
      return;
    }

    state.code = code;
    drawCanvas(code, o);

    if (errEl) errEl.hidden = true;
    setText('qr-version', code.version);
    setText('qr-modules', code.size + '×' + code.size);
    setText('qr-ecl', code.ecl);
    setText('qr-bytes', code.bytes);
    disable(false);

    /* 대비 경고 */
    var ratio = contrastRatio(o.fg, o.bg);
    var note = $('contrast-note');
    if (note) {
      if (ratio < 3) {
        note.textContent = '대비가 ' + ratio.toFixed(2) + ':1로 낮습니다. 스캔이 안 될 수 있으니 코드 색을 더 어둡게 하세요.';
      } else if (luminance(o.fg) > luminance(o.bg)) {
        note.textContent = '코드가 배경보다 밝습니다(반전). 일부 스캐너가 인식하지 못할 수 있습니다.';
      } else {
        note.textContent = '대비 ' + ratio.toFixed(1) + ':1 — 스캔에 충분합니다. 인쇄 전 실제 크기로 한 번 확인하세요.';
      }
    }
    return code;
  }

  function clearCanvas() {
    var el = $('qr-canvas');
    if (!el || typeof el.getContext !== 'function') return;
    try {
      var ctx = el.getContext('2d');
      if (ctx) {
        var o = renderOptions();
        ctx.fillStyle = o.bg;
        ctx.fillRect(0, 0, el.width || 0, el.height || 0);
      }
    } catch (e) { /* 미리보기 없음 */ }
  }

  function disable(flag) {
    ['btn-png', 'btn-svg', 'btn-copy'].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = flag;
    });
  }

  /* ---------------------------------------------------- 다운로드 */
  function fileName(ext) {
    return state.tab === 'wifi' ? 'wifi-qr.' + ext : (state.tab === 'vcard' ? 'contact-qr.' + ext : 'qr-code.' + ext);
  }

  function download(blob, name) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch (e) {
      return false;
    }
  }

  function downloadPng() {
    var code = state.code || render();
    if (!code) return;
    var el = $('qr-canvas');
    if (el && typeof el.toBlob === 'function') {
      el.toBlob(function (blob) {
        if (blob) { download(blob, fileName('png')); toast('PNG를 저장했습니다'); }
        else { toast('이미지를 만들 수 없습니다'); }
      }, 'image/png');
    } else if (el && typeof el.toDataURL === 'function') {
      try {
        var a = document.createElement('a');
        a.href = el.toDataURL('image/png');
        a.download = fileName('png');
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast('PNG를 저장했습니다');
      } catch (e) { toast('이미지를 만들 수 없습니다'); }
    } else {
      toast('이 브라우저에서는 PNG 저장을 지원하지 않습니다');
    }
  }

  function downloadSvg() {
    var code = state.code || render();
    if (!code) return;
    var o = renderOptions();
    var svg = toSvg(code, o);
    if (!download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), fileName('svg'))) {
      toast('이 브라우저에서는 SVG 저장을 지원하지 않습니다');
    } else {
      toast('SVG를 저장했습니다');
    }
  }

  function copyPayload() {
    var payload = buildPayload();
    if (!payload) { toast('복사할 내용이 없습니다'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(function () { toast('내용을 복사했습니다'); },
        function () { toast('복사에 실패했습니다'); });
    } else {
      try {
        var ta = document.createElement('textarea');
        ta.value = payload;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast('내용을 복사했습니다');
      } catch (e) { toast('복사에 실패했습니다'); }
    }
  }

  /* ---------------------------------------------------- 토스트 */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 1800);
  }

  /* ---------------------------------------------------- 탭 */
  function setTab(tab) {
    state.tab = ['text', 'wifi', 'vcard'].indexOf(tab) >= 0 ? tab : 'text';
    ['text', 'wifi', 'vcard'].forEach(function (key) {
      var panel = $('panel-' + key);
      if (panel) panel.hidden = key !== state.tab;
      var btn = $('tab-' + key);
      if (btn) btn.setAttribute('aria-selected', key === state.tab ? 'true' : 'false');
    });
    render();
  }

  function setColor(which, hex) {
    var norm = normalizeHex(hex, which === 'fg' ? '#000000' : '#ffffff');
    if (which === 'fg') state.fg = norm; else state.bg = norm;
    var hexInput = $(which + '-hex');
    var picker = $(which + '-color');
    if (hexInput) hexInput.value = norm;
    if (picker) picker.value = norm;
    render();
  }

  /* ---------------------------------------------------- 광고/제휴 */
  function initAds() {
    var slots = document.querySelectorAll('[data-ad]');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var id = slot.getAttribute('data-ad') || '';
      var ins = slot.querySelector('ins.adsbygoogle');
      var note = slot.querySelector('.ad-note');
      if (ins && /^\d{6,}$/.test(id)) {
        ins.setAttribute('data-ad-client', ADSENSE_CLIENT);
        ins.setAttribute('data-ad-slot', id);
        ins.setAttribute('data-ad-format', 'auto');
        ins.setAttribute('data-full-width-responsive', 'true');
        try { (global.adsbygoogle = global.adsbygoogle || []).push({}); } catch (e) { /* 승인 전 */ }
      } else if (ins) {
        ins.style.display = 'none';
        if (note) note.hidden = false;
      }
    }
  }
  function initAffiliate() {
    var links = document.querySelectorAll('a[data-coupang]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var subid = a.getAttribute('data-subid') || 'webtools';
      if ((a.getAttribute('href') || '').indexOf('link.coupang.com') < 0) {
        a.setAttribute('href', 'https://link.coupang.com/re/AFFSDP?lptag=' + COUPANG_PARTNER + '&subid=' + subid);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'nofollow sponsored noopener');
    }
  }

  /* ---------------------------------------------------- 배선 */
  function bind() {
    ['qr-text', 'wifi-ssid', 'wifi-password', 'wifi-security', 'wifi-hidden',
      'v-name', 'v-org', 'v-title', 'v-phone', 'v-email', 'v-url', 'v-address',
      'ecl', 'size', 'margin', 'fg-hex', 'bg-hex'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      var evt = (e.tagName === 'SELECT' || e.type === 'checkbox') ? 'change' : 'input';
      e.addEventListener(evt, render);
    });

    var fgPicker = $('fg-color');
    if (fgPicker) fgPicker.addEventListener('input', function () { setColor('fg', fgPicker.value); });
    var bgPicker = $('bg-color');
    if (bgPicker) bgPicker.addEventListener('input', function () { setColor('bg', bgPicker.value); });

    ['text', 'wifi', 'vcard'].forEach(function (key) {
      var btn = $('tab-' + key);
      if (btn) btn.addEventListener('click', function () { setTab(key); });
    });

    var swatches = document.querySelectorAll('#fg-swatches button');
    for (var i = 0; i < swatches.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { setColor('fg', btn.getAttribute('data-fg')); });
      })(swatches[i]);
    }

    var png = $('btn-png');
    if (png) png.addEventListener('click', downloadPng);
    var svg = $('btn-svg');
    if (svg) svg.addEventListener('click', downloadSvg);
    var copy = $('btn-copy');
    if (copy) copy.addEventListener('click', copyPayload);
  }

  function init() {
    state.fg = normalizeHex(val('fg-hex'), '#000000');
    state.bg = normalizeHex(val('bg-hex'), '#ffffff');
    initAds();
    initAffiliate();
    bind();
    setTab(state.tab);
  }

  global.QRApp = {
    render: render,
    setTab: setTab,
    setColor: setColor,
    buildPayload: buildPayload,
    toSvg: toSvg,
    renderOptions: renderOptions,
    state: state
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : this);
