/* ============================================================
   capital-gains-calc — 화면 배선 (calc.js 사용)
   ============================================================ */
(function () {
  'use strict';

  var C = window.CapGainsCalc;
  var T = window.Tools || {};

  function $(id) { return document.getElementById(id); }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function html(id, v) { var el = $(id); if (el) el.innerHTML = v; }
  function n(id) {
    var el = $(id);
    if (!el) return 0;
    var raw = String(el.value || '').replace(/[,\s원₩]/g, '');
    var v = Number(raw);
    return isFinite(v) ? Math.round(v) : 0;
  }
  function won(v) {
    if (T.won) return T.won(v);
    return Math.round(Number(v) || 0).toLocaleString('ko-KR') + '원';
  }
  function eok(v) {
    var x = Number(v) || 0;
    if (Math.abs(x) >= 100000000) {
      var e = x / 100000000;
      return (Math.round(e * 100) / 100).toLocaleString('ko-KR') + '억원';
    }
    return won(x);
  }
  function comma(v) {
    if (T.comma) return T.comma(v);
    return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var state = { asset: 'house' };

  function marketingFormat() {
    ['buy-price', 'sale-price', 'expenses'].forEach(function (id) {
      var el = $(id);
      if (el && String(el.value).replace(/[,\s원]/g, '')) {
        el.value = comma(String(el.value).replace(/[,\s원]/g, ''));
      }
    });
  }

  function syncAsset() {
    var isStock = state.asset === 'stock_overseas' || state.asset === 'stock_domestic';
    var houseFields = document.querySelector('[data-house-fields]');
    var stockFields = document.querySelector('[data-stock-fields]');
    if (houseFields) houseFields.hidden = isStock;
    if (stockFields) stockFields.hidden = !isStock;
    var hint = document.querySelector('#acq-tax-hint');
    if (hint && hint.parentNode) hint.parentNode.style.opacity = isStock ? '0.45' : '1';
    Array.prototype.forEach.call(document.querySelectorAll('[data-asset]'), function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-asset') === state.asset ? 'true' : 'false');
    });
  }

  function read() {
    var isStock = state.asset === 'stock_overseas' || state.asset === 'stock_domestic';
    return {
      assetType: state.asset,
      buyDate: ($('buy-date') || {}).value || '',
      saleDate: ($('sale-date') || {}).value || '',
      buyPrice: n('buy-price'),
      salePrice: n('sale-price'),
      expenses: n('expenses'),
      oneHouse: !!($('one-house') && $('one-house').checked) && state.asset === 'house',
      residenceYears: Number(($('residence-years') || {}).value || 0),
      houseCount: isStock ? 1 : Math.max(1, n('house-count')),
      adjustedArea: !!($('adjusted-area') && $('adjusted-area').checked),
      heavySurcharge: !!($('heavy') && $('heavy').checked),
      basicDeductionUsed: isStock
        ? !!($('basic-used-stock') && $('basic-used-stock').checked)
        : (($('basic-used') || {}).value === 'yes')
    };
  }

  function render() {
    var input = read();
    var r = C.calculate(input);

    text('total-tax', won(r.totalTax));
    text('gain', eok(r.gain));
    text('tax-base', eok(r.taxBase));
    text('applied-rate', r.taxBase > 0 ? r.appliedRate + '%' : '-');
    text('effective-rate', r.gain > 0 ? r.effectiveRate + '%' : '-');
    text('period-note', r.holdingDays > 0
      ? '보유 ' + r.holdingYears + '년 ' + r.holdingMonths + '개월 · ' + comma(r.holdingDays) + '일'
      : '보유기간 -');

    if ($('acq-tax-hint')) {
      var acq = C.acquisitionTax(input.buyPrice, input.houseCount, input.adjustedArea);
      text('acq-tax-hint', input.buyPrice > 0 ? won(acq) + ' (참고)' : '-');
    }

    /* 차익 구성 막대 */
    var base = Math.max(1, Math.abs(r.gain));
    var bars = [];
    function bar(label, amount, cls, note) {
      var pct = Math.max(0, Math.min(100, amount / base * 100));
      bars.push('<li><div class="row"><span>' + label + '</span><b>' + won(amount) + '</b></div>' +
        '<div class="track"><div class="fill ' + (cls || '') + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
        (note ? '<span class="hint">' + note + '</span>' : '') + '</li>');
    }
    if (r.gain > 0) {
      if (r.taxableGain !== r.gain) {
        bar('과세대상 차익 (12억 초과분 안분)', r.taxableGain, 'fill--alt',
          '전체 차익 ' + won(r.gain) + ' 중 ' + won(r.gain - r.taxableGain) + '은 과세 제외');
      }
      bar('장기보유특별공제 (' + r.ltRate + '%)', r.ltAmount, '');
      bar('기본공제', r.basicDeduction, '');
      bar('과세표준', r.taxBase, '');
      bar('총 납부세액', r.totalTax, 'fill--alt');
    }
    html('breakdown', bars.join(''));

    /* 상세 표 */
    var rows = [
      ['양도가액', won(r.salePrice)],
      ['취득가액', won(r.buyPrice)],
      ['필요경비', won(r.expenses)],
      ['양도차익', won(r.gain)],
      ['과세대상 양도차익', won(r.taxableGain)],
      ['장기보유특별공제', r.ltRate + '% · ' + won(r.ltAmount)],
      ['기본공제', won(r.basicDeduction)],
      ['과세표준', won(r.taxBase)],
      ['적용 한계세율', r.taxBase > 0 ? r.appliedRate + '%' + (r.surchargeRate ? ' (중과 +' + r.surchargeRate + '%p 포함)' : '') : '-'],
      ['소득세 (산출세액)', won(r.incomeTax)],
      ['지방소득세 (10%)', won(r.localTax)],
      ['총 납부세액', won(r.totalTax)],
      ['세후 양도차익', won(r.afterTaxGain)],
      ['취득세 간이 추정', won(C.acquisitionTax(r.buyPrice, input.houseCount, input.adjustedArea))]
    ];
    html('detail-rows', rows.map(function (row, i) {
      var cls = (row[0] === '총 납부세액') ? ' class="is-total"' : '';
      return '<tr' + cls + '><td>' + row[0] + '</td><td colspan="2">' + row[1] + '</td></tr>';
    }).join(''));

    html('notes', r.notes.map(function (n) { return '<li><span>안내</span><span style="font-weight:600;text-align:left">' + n + '</span></li>'; }).join(''));
    window.__cgLast = r;
    return r;
  }

  function summaryText() {
    var r = window.__cgLast || render();
    return [
      '[양도소득세 간이 계산]',
      '자산: ' + (state.asset === 'house' ? '주택' : state.asset === 'land' ? '토지·상가' : state.asset === 'stock_overseas' ? '해외주식' : '국내 대주주주식'),
      '양도차익: ' + won(r.gain),
      '과세표준: ' + won(r.taxBase),
      '총 납부세액: ' + won(r.totalTax) + ' (소득세 ' + won(r.incomeTax) + ' + 지방소득세 ' + won(r.localTax) + ')',
      '세후 차익: ' + won(r.afterTaxGain)
    ].join('\n');
  }

  function init() {
    if (!C) return;
    marketingFormat();
    syncAsset();
    Array.prototype.forEach.call(document.querySelectorAll('[data-asset]'), function (btn) {
      btn.addEventListener('click', function () {
        state.asset = btn.getAttribute('data-asset');
        syncAsset();
        render();
      });
    });
    ['buy-price', 'sale-price', 'expenses', 'residence-years', 'house-count'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', render);
    });
    ['buy-date', 'sale-date', 'one-house', 'adjusted-area', 'heavy', 'basic-used', 'basic-used-stock'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', render);
    });
    var btn = $('calc-btn');
    if (btn) btn.addEventListener('click', function () {
      marketingFormat();
      render();
      if (window.scrollTo) window.scrollTo({ top: ($('result-section') || {}).offsetTop || 0, behavior: 'smooth' });
    });
    var copy = $('copy-btn');
    if (copy) copy.addEventListener('click', function () {
      var fn = T.copy || function (t) { if (navigator.clipboard) navigator.clipboard.writeText(t); };
      fn(summaryText());
    });
    render();
  }

  window.__cgRender = render;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
