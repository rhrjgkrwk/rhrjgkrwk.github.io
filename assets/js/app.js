/* 바다한입 — 공통 스크립트 (물때 계산기·필터·채비 추천·광고 슬롯) */
(function () {
  'use strict';

  var CFG = window.BADA_CONFIG || {};
  var DATA = CFG.dataBase || '/data';

  /* ------------------------------------------------------------ helpers */
  function el(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function fetchJSON(path) {
    if (!window.fetch) return Promise.reject(new Error('fetch 미지원'));
    return fetch(path, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  }

  function stash(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function unstash(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch (e) { return null; } }

  function cacheJSON(key, path) {
    var hit = unstash(key);
    if (hit) return Promise.resolve(hit);
    return fetchJSON(path).then(function (data) { stash(key, data); return data; });
  }

  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function fmtDate(iso) {
    var d = new Date(iso + 'T00:00:00+09:00');
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')';
  }

  /* ------------------------------------------------------------ 광고 슬롯 */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = qsa('.ad-slot');
    if (!slots.length) return;
    var enabled = ads.enabled && ads.client;
    if (enabled) {
      if (!document.querySelector('script[data-adsense]')) {
        var s = document.createElement('script');
        s.async = true;
        s.setAttribute('data-adsense', '1');
        s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.client);
        s.crossOrigin = 'anonymous';
        document.head.appendChild(s);
      }
      slots.forEach(function (slot) {
        Array.prototype.forEach.call(slot.querySelectorAll('.adsbygoogle'), function (ins) {
          ins.setAttribute('data-ad-client', ads.client);
          try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
        });
      });
    } else {
      slots.forEach(function (slot) {
        slot.classList.add('ad-slot--placeholder');
        var label = slot.querySelector('.ad-note');
        if (label) label.hidden = false;
      });
    }
  }

  /* ------------------------------------------------------------ 제휴 링크 */
  // 쿠팡파트너스 랜딩 URL 형식. lptag에 추적 ID를 넣으면 도착 페이지에서 24시간 제휴 쿠키(trac_lptag)가 설정된다.
  // (link.coupang.com/a/… 는 파트너스 대시보드가 발급한 링크별 코드용이라 추적 ID를 넣어 만든 주소는 추적되지 않는다.)
  function affiliateURL(partnerId) {
    return 'https://link.coupang.com/re/AFFSDP?lptag=' + encodeURIComponent(partnerId) +
      '&subid=badahanip-web';
  }

  // 제휴 링크 하나를 살아 있는 링크로 바꾼다. 도착지가 쿠팡 홈(키워드 검색 결과가 아님)이라
  // '최저가 보기' 대신 '둘러보기'로 표기한다.
  function decorateAffiliateLink(node, keyword) {
    var aff = CFG.coupang || {};
    if (!node || !aff.enabled || !aff.partnerId) return false;
    var kw = keyword || node.getAttribute('data-coupang') || '낚시채비';
    node.setAttribute('data-coupang', kw);
    node.setAttribute('data-coupang-keyword', kw);
    node.setAttribute('href', affiliateURL(aff.partnerId));
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'nofollow sponsored noopener');
    node.textContent = '쿠팡에서 ' + kw + ' 둘러보기 →';
    node.hidden = false;
    return true;
  }

  function initAffiliate() {
    var aff = CFG.coupang || {};
    if (!aff.enabled || !aff.partnerId) return;
    qsa('.gear-card .cta .p').forEach(function (note) { note.hidden = true; });
    qsa('[data-coupang]').forEach(function (node) { decorateAffiliateLink(node); });
  }

  /* ------------------------------------------------------------ 물때 계산기 */
  function buildChart(svg, events, series) {
    if (!svg || !events || events.length < 2) return;
    var W = 600, H = 150, PAD = 8;
    var points = [];
    // 만조·간조 사이를 코사인으로 잇어 조위 곡선을 만든다
    for (var i = 0; i < events.length - 1; i++) {
      var a = events[i], b = events[i + 1];
      var ta = toMin(a[1]), tb = toMin(b[1]), ha = a[2], hb = b[2];
      var steps = 12;
      for (var s = 0; s <= steps; s++) {
        var f = s / steps;
        var t = ta + (tb - ta) * f;
        var ease = (1 - Math.cos(Math.PI * f)) / 2;
        points.push([t, ha + (hb - ha) * ease]);
      }
    }
    if (!points.length) return;
    var hs = points.map(function (p) { return p[1]; });
    var minH = Math.min.apply(null, hs), maxH = Math.max.apply(null, hs);
    var span = maxH - minH || 1;
    var d = points.map(function (p, idx) {
      var x = PAD + (p[0] / 1440) * (W - PAD * 2);
      var y = H - PAD - ((p[1] - minH) / span) * (H - PAD * 2);
      return (idx ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var area = d + ' L' + (W - PAD) + ',' + H + ' L' + PAD + ',' + H + ' Z';

    var ns = 'http://www.w3.org/2000/svg';
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var defs = document.createElementNS(ns, 'defs');
    defs.innerHTML = '<linearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#0f7a8a" stop-opacity="0.22"/>' +
      '<stop offset="100%" stop-color="#0f7a8a" stop-opacity="0.02"/></linearGradient>';
    svg.appendChild(defs);
    var areaEl = document.createElementNS(ns, 'path');
    areaEl.setAttribute('d', area);
    areaEl.setAttribute('class', 'area');
    svg.appendChild(areaEl);
    var curve = document.createElementNS(ns, 'path');
    curve.setAttribute('d', d);
    curve.setAttribute('class', 'curve');
    svg.appendChild(curve);
    [0, 6, 12, 18].forEach(function (h) {
      var x = PAD + (h * 60 / 1440) * (W - PAD * 2);
      var line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      line.setAttribute('y1', H - PAD); line.setAttribute('y2', PAD);
      line.setAttribute('class', 'axis');
      line.setAttribute('stroke-dasharray', '2 4');
      svg.appendChild(line);
      var label = document.createElementNS(ns, 'text');
      label.setAttribute('x', x + 3);
      label.setAttribute('y', H - 2);
      label.textContent = (h < 10 ? '0' + h : h) + '시';
      svg.appendChild(label);
    });
    if (series && series.range_cm) svg.setAttribute('aria-label', '조위 곡선, 조차 ' + series.range_cm + 'cm');
  }

  function toMin(hhmm) {
    if (!hhmm) return 0;
    var p = String(hhmm).split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  function renderTide(row, stationName) {
    var title = el('tide-title'), sub = el('tide-sub'), list = el('tide-events');
    if (!list) return;
    var events = row[5] || [];
    if (title) title.textContent = stationName + ' · ' + fmtDate(row[0]) + ' 물때 ' + row[2];
    if (sub) {
      sub.textContent = row[3] + ' · 조차 약 ' + Math.round(row[4]) + 'cm · ' +
        (events.length ? '만조·간조 ' + events.length + '회' : '정보 없음');
    }
    list.innerHTML = '';
    events.forEach(function (e) {
      var li = document.createElement('li');
      li.className = e[0] === 'H' ? 'high' : 'low';
      li.innerHTML = '<div class="k">' + (e[0] === 'H' ? '만조' : '간조') + '</div>' +
        '<div class="t">' + e[1] + '</div>' +
        '<div class="h">조위 ' + (e[2] > 0 ? '+' : '') + Math.round(e[2]) + 'cm</div>';
      list.appendChild(li);
    });
    buildChart(el('tide-chart'), events, { range_cm: row[4] });
  }

  function initTideCalculator() {
    var form = el('tide-form');
    if (!form) return;
    var stationSel = el('station'), dateSel = el('date'), status = el('tide-status');

    cacheJSON('bada-site', DATA + '/site.json').then(function (site) {
      var stations = site.stations || [];
      stationSel.innerHTML = '';
      stations.forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.slug;
        o.textContent = s.name + ' (' + s.region_name + ')';
        stationSel.appendChild(o);
      });
      var params = new URLSearchParams(location.search);
      var want = params.get('station') || site.default_station || (stations[0] && stations[0].slug);
      if (want) stationSel.value = want;
      return loadStation(stationSel.value, params.get('date'));
    }).catch(function () {
      if (status) status.textContent = '물때표를 불러오지 못했습니다. 새로고침해 주세요.';
    });

    function loadStation(slug, dateWanted) {
      if (status) status.textContent = '불러오는 중…';
      return cacheJSON('bada-tide-' + slug, DATA + '/tide/' + slug + '.json').then(function (data) {
        var series = data.series || [];
        dateSel.innerHTML = '';
        series.forEach(function (row) {
          var o = document.createElement('option');
          o.value = row[0];
          o.textContent = row[0] + ' ' + row[2] + ' (' + row[3] + ')';
          dateSel.appendChild(o);
        });
        var pick = dateWanted && series.some(function (r) { return r[0] === dateWanted; })
          ? dateWanted : (data.today || (series[0] && series[0][0]));
        dateSel.value = pick;
        var row = series.filter(function (r) { return r[0] === dateSel.value; })[0] || series[0];
        if (row) renderTide(row, data.name);
        if (status) status.textContent = '';
        var history = new URLSearchParams(location.search);
        history.set('station', slug);
        history.set('date', dateSel.value);
        try { window.history.replaceState(null, '', '?' + history.toString()); } catch (e) {}
      });
    }

    stationSel.addEventListener('change', function () {
      loadStation(stationSel.value, dateSel.value);
    });
    dateSel.addEventListener('change', function () {
      var slug = stationSel.value;
      cacheJSON('bada-tide-' + slug, DATA + '/tide/' + slug + '.json').then(function (data) {
        var row = (data.series || []).filter(function (r) { return r[0] === dateSel.value; })[0];
        if (row) renderTide(row, data.name);
      });
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
  }

  /* ------------------------------------------------------------ 포인트 필터 */
  function initPointFilter() {
    var bar = el('point-filter');
    if (!bar) return;
    var items = qsa('[data-point]');
    var empty = el('point-empty');
    var state = { region: 'all', method: 'all' };
    qsa('.chip', bar).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var group = chip.getAttribute('data-group');
        state[group] = chip.getAttribute('data-value');
        qsa('.chip[data-group="' + group + '"]', bar).forEach(function (c) {
          c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
        });
        var shown = 0;
        items.forEach(function (item) {
          var okRegion = state.region === 'all' || item.getAttribute('data-region') === state.region;
          var okMethod = state.method === 'all' || (item.getAttribute('data-method') || '').indexOf(state.method) > -1;
          var show = okRegion && okMethod;
          item.hidden = !show;
          if (show) shown++;
        });
        if (empty) empty.hidden = shown > 0;
        var count = el('point-count');
        if (count) count.textContent = shown;
      });
    });
  }

  /* ------------------------------------------------------------ 채비 추천 */
  // 계산 결과 아래의 '추천 채비 한 번에 준비하기' 카드 — 고른 어종의 대표 프리셋 준비물을 모아 보여준다.
  function renderRigGearCard(sp, presets) {
    var aff = CFG.coupang || {};
    if (!aff.enabled || !aff.partnerId) return;
    var card = el('rig-gear-card'), list = el('rig-gear-list'), summary = el('rig-gear-summary');
    if (!card) return;
    var p = presets && presets[0];
    if (p) {
      var rows = [
        ['낚싯대', p.rod], ['릴', p.reel], ['줄', p.line],
        ['봉돌·찌', p.sinker], ['바늘', p.hook], ['미끼', p.bait], ['안전', '구명조끼·집게·자']
      ];
      if (list) {
        list.innerHTML = rows.map(function (r) {
          return '<li><span>' + r[0] + '</span><span class="p">' + r[1] + '</span></li>';
        }).join('');
      }
      if (summary) summary.textContent = sp.name + ' · ' + p.name + ' 기준 준비물입니다.';
    }
    decorateAffiliateLink(el('rig-gear-link'), sp.name + ' 낚시 채비');
    card.hidden = false;
  }

  function initRigCalculator() {
    var form = el('rig-form');
    if (!form) return;
    var speciesSel = el('rig-species'), methodSel = el('rig-method'), monthSel = el('rig-month'),
      phaseSel = el('rig-phase'), out = el('rig-result');

    cacheJSON('bada-site', DATA + '/site.json').then(function (site) {
      (site.species || []).forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.slug;
        o.textContent = s.name;
        speciesSel.appendChild(o);
      });
      if (site.today) {
        monthSel.value = String(site.today.month);
        phaseSel.value = site.today.phase || '중물';
      }
      run();
    });

    function run() {
      cacheJSON('bada-site', DATA + '/site.json').then(function (site) {
        var sp = (site.species || []).filter(function (s) { return s.slug === speciesSel.value; })[0];
        if (!sp || !out) return;
        var presets = (site.rig_presets || []).filter(function (p) {
          return (sp.presets || []).indexOf(p.slug) > -1;
        });
        var month = parseInt(monthSel.value, 10);
        var banned = (sp.closed_months || []).indexOf(month) > -1;
        var advice = (site.tide_advice || {})[phaseSel.value] || {};
        var html = '';

        if (banned) {
          html += '<div class="callout callout--warn"><strong>' + sp.name + '은(는) ' + month +
            '월이 금어기입니다.</strong> ' + (sp.closed_text || '') +
            ' — 이 기간에는 포획하지 말고 방류하세요. 시·도 고시로 기간이 달라질 수 있습니다.</div>';
        }
        if (sp.min_size_cm) {
          html += '<p class="page-desc" style="margin:12px 0"><strong>금지체장</strong> ' +
            sp.size_note + ' (이 크기 이하는 방류)</p>';
        }
        if (advice.title) {
          html += '<div class="card" style="margin-bottom:14px"><h3>' + advice.title + '</h3>' +
            '<p>' + (advice.text || '') + '</p><p class="meta">봉돌: ' + (advice.sinker || '표준') + '</p></div>';
        }
        if (!presets.length) {
          html += '<div class="notice">이 어종은 낚시보다 어업·채집 대상에 가깝습니다. ' +
            '별도 채비 추천이 없으니 지역 규제를 먼저 확인하세요.</div>';
        }
        presets.forEach(function (p) {
          html += '<div class="card" style="margin-bottom:14px"><h3>' + p.name + '</h3>' +
            '<dl class="kv">' +
            '<dt>낚싯대</dt><dd>' + p.rod + '</dd>' +
            '<dt>릴</dt><dd>' + p.reel + '</dd>' +
            '<dt>줄</dt><dd>' + p.line + '</dd>' +
            '<dt>채비</dt><dd>' + p.rig + '</dd>' +
            '<dt>봉돌·찌</dt><dd>' + p.sinker + '</dd>' +
            '<dt>바늘</dt><dd>' + p.hook + '</dd>' +
            '<dt>미끼</dt><dd>' + p.bait + '</dd>' +
            '</dl><p class="meta" style="margin-top:10px">' + p.tip + '</p></div>';
        });
        out.innerHTML = html;
        renderRigGearCard(sp, presets);
      });
    }

    [speciesSel, methodSel, monthSel, phaseSel].forEach(function (node) {
      if (node) node.addEventListener('change', run);
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  }

  /* ------------------------------------------------------------ init */
  function boot() {
    initAds();
    initAffiliate();
    initTideCalculator();
    initPointFilter();
    initRigCalculator();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
