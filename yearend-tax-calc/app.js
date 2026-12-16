/* ============================================================
   yearend-tax-calc — 화면 배선 (calc.js + taxTable.js 사용)
   ============================================================ */
(function () {
  'use strict';

  var Y = window.YearEndTaxCalc;
  var T = window.Tools || {};

  function $(id) { return document.getElementById(id); }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function html(id, v) { var el = $(id); if (el) el.innerHTML = v; }
  function n(id) {
    var el = $(id);
    if (!el) return 0;
    var v = Number(String(el.value || '').replace(/[,\s원₩]/g, ''));
    return isFinite(v) ? Math.round(v) : 0;
  }
  function won(v) {
    if (T.won) return T.won(v);
    return Math.round(Number(v) || 0).toLocaleString('ko-KR') + '원';
  }
  function comma(v) {
    if (T.comma) return T.comma(v);
    return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function manwon(v) {
    var x = Math.round(Number(v) || 0);
    if (Math.abs(x) >= 10000) return comma(Math.round(x / 10000)) + '만원';
    return comma(x) + '원';
  }

  var MONEY_IDS = ['gross', 'national-pension', 'prepaid', 'card', 'cash', 'market', 'transit',
    'housing-loan', 'yellow', 'pension-saving', 'irp', 'insurance', 'medical', 'education', 'rent', 'donation'];

  function formatInputs() {
    MONEY_IDS.forEach(function (id) {
      var el = $(id);
      if (el && String(el.value).replace(/[,\s원]/g, '')) {
        el.value = comma(String(el.value).replace(/[,\s원]/g, ''));
      }
    });
  }

  function syncPension() {
    var auto = $('np-auto');
    var field = $('national-pension');
    if (!auto || !field) return;
    if (auto.checked) {
      field.value = comma(Math.round(n('gross') * 0.0475));
      field.setAttribute('readonly', 'readonly');
    } else {
      field.removeAttribute('readonly');
    }
  }

  function syncPrepaid() {
    var mode = ($('prepaid-mode') || {}).value || 'auto';
    var field = $('prepaid-field');
    if (field) field.hidden = mode !== 'manual';
  }

  function read() {
    var mode = ($('prepaid-mode') || {}).value || 'auto';
    return {
      gross: n('gross'),
      dependents: n('dependents') || 1,
      children: n('children'),
      nationalPension: n('national-pension'),
      card: n('card'),
      cash: n('cash'),
      market: n('market'),
      transit: n('transit'),
      housingLoan: n('housing-loan'),
      yellowUmbrella: n('yellow'),
      pensionSaving: n('pension-saving'),
      irp: n('irp'),
      insurance: n('insurance'),
      medical: n('medical'),
      education: n('education'),
      rent: n('rent'),
      donation: n('donation'),
      prepaidTax: mode === 'manual' ? n('prepaid') : null,
      useStandard: ($('standard') || {}).value === 'yes'
    };
  }

  function groupRow(label) {
    return '<tr class="is-group"><td colspan="3">' + label + '</td></tr>';
  }
  function row(group, item, value, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + group + '</td><td>' + item + '</td><td>' + value + '</td></tr>';
  }

  function render() {
    var input = read();
    var r = Y.calculate(input);

    var isRefund = r.refund >= 0;
    var v = $('refund');
    if (v) {
      v.textContent = won(Math.abs(r.refund));
      v.className = 'v ' + (isRefund ? 'is-refund' : 'is-due');
    }
    text('refund-title', isRefund ? '예상 환급액' : '예상 추납액');
    text('refund-unit', isRefund ? '환급 예상' : '추납 예상');
    text('tax-base', manwon(r.taxBase));
    text('calculated-tax', manwon(r.calculatedTax));
    text('credit-total', manwon(r.creditTotal));
    text('due-total', manwon(r.dueTotal));
    text('prepaid-note', r.prepaid.source === 'table'
      ? '간이세액표 추정 ' + won(r.prepaid.monthly) + '/월'
      : r.prepaid.source === 'manual' ? '직접 입력 ' + won(r.prepaid.incomeTax) : '기납부 정보 없음');

    var base = Math.max(1, r.taxBase || r.gross || 1);
    var bars = [];
    function bar(label, amount, cls) {
      bars.push('<li><div class="row"><span>' + label + '</span><b>' + won(amount) + '</b></div>' +
        '<div class="track"><div class="fill ' + (cls || '') + '" style="width:' +
        Math.max(0, Math.min(100, amount / base * 100)).toFixed(1) + '%"></div></div></li>');
    }
    bar('총급여', r.gross, 'fill--alt');
    bar('소득공제 합계', r.incomeDeductions, '');
    bar('과세표준', r.taxBase, '');
    bar('산출세액', r.calculatedTax, '');
    bar('세액공제 합계', r.creditTotal, '');
    bar('결정세액 (지방세 포함)', r.dueTotal, 'fill--alt');
    html('breakdown', bars.join(''));

    var rows = [];
    rows.push(groupRow('소득공제'));
    rows.push(row('소득공제', '근로소득공제', won(r.earnedDeduction)));
    rows.push(row('', '인적공제 (' + r.dependents + '명)', won(r.personalDeduction)));
    rows.push(row('', '국민연금', won(r.nationalPension)));
    rows.push(row('', '신용카드 등 (사용 ' + won(r.card.total) + ')', won(r.card.deduction)));
    rows.push(row('', '주택임차차입금 (40%)', won(r.housingLoan)));
    rows.push(row('', '노란우산공제', won(r.yellowUmbrella)));
    rows.push(row('', '소득공제 합계', won(r.incomeDeductions), 'is-total'));
    rows.push(groupRow('세액공제'));
    rows.push(row('세액공제', '연금저축·IRP', won(r.credits.pension)));
    rows.push(row('', '보장성보험료', won(r.credits.insurance)));
    rows.push(row('', '의료비', won(r.credits.medical)));
    rows.push(row('', '교육비', won(r.credits.education)));
    rows.push(row('', '월세액', won(r.credits.rent)));
    rows.push(row('', '기부금', won(r.credits.donation)));
    rows.push(row('', '자녀세액공제', won(r.credits.child)));
    rows.push(row('', '근로소득세액공제', won(r.credits.labor)));
    rows.push(row('', '표준세액공제', won(r.credits.standard)));
    rows.push(row('', '세액공제 합계', won(r.creditTotal), 'is-total'));
    rows.push(groupRow('정산'));
    rows.push(row('정산', '산출세액', won(r.calculatedTax)));
    rows.push(row('', '− 세액공제', won(r.creditTotal)));
    rows.push(row('', '결정세액', won(r.determinedTax)));
    rows.push(row('', '지방소득세 (10%)', won(r.localTax)));
    rows.push(row('', '기납부세액 (지방세 포함)', won(r.paidTotal)));
    rows.push(row('', isRefund ? '환급액' : '추납액', won(Math.abs(r.refund)), 'is-total'));
    html('detail-rows', rows.join(''));

    var notes = [];
    notes.push('과세표준 구간 한계세율 ' + r.marginalRate + '% — 소득공제 1만원이 세금 약 ' + comma(r.marginalRate * 100) + '원을 줄입니다.');
    if (r.card.total > 0 && r.card.deduction === 0) notes.push('신용카드 등 사용액이 총급여 25%(' + won(r.card.threshold) + ')를 넘지 않아 소득공제가 없습니다.');
    if (r.card.raw > r.card.limit) notes.push('신용카드 등 소득공제는 한도 ' + won(r.card.limit) + '이 적용되었습니다.');
    if (r.prepaid.source === 'table') notes.push('기납부세액은 2026년 근로소득 간이세액표(월급여·부양가족 기준)로 추정했습니다. 실제 원천징수액과 다를 수 있습니다.');
    if (r.creditTotal >= r.calculatedTax) notes.push('세액공제가 산출세액을 모두 없앴습니다(결정세액 0원). 남은 공제는 이월되지 않습니다.');
    notes.push('부양가족 공제는 나이·소득 요건(연 100만원 이하 등)을 충족해야 합니다. 이 계산기는 인원수만 반영합니다.');
    html('notes', notes.map(function (t) { return '<li><span>안내</span><span style="font-weight:600;text-align:left">' + t + '</span></li>'; }).join(''));

    window.__yeLast = r;
    return r;
  }

  function summaryText() {
    var r = window.__yeLast || render();
    return [
      '[연말정산 모의계산]',
      '총급여: ' + won(r.gross),
      '소득공제: ' + won(r.incomeDeductions) + ' / 과세표준: ' + won(r.taxBase),
      '산출세액: ' + won(r.calculatedTax) + ' − 세액공제 ' + won(r.creditTotal) + ' = 결정세액 ' + won(r.determinedTax),
      '기납부 ' + won(r.paidTotal) + ' 대비 ' + (r.refund >= 0 ? '환급 ' : '추납 ') + won(Math.abs(r.refund))
    ].join('\n');
  }

  function init() {
    if (!Y) return;
    formatInputs();
    syncPension();
    syncPrepaid();
    MONEY_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', function () { if (id === 'gross') syncPension(); render(); });
    });
    ['dependents', 'children', 'standard'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', render);
    });
    var npAuto = $('np-auto');
    if (npAuto) npAuto.addEventListener('change', function () { syncPension(); render(); });
    var mode = $('prepaid-mode');
    if (mode) mode.addEventListener('change', function () { syncPrepaid(); render(); });
    var btn = $('calc-btn');
    if (btn) btn.addEventListener('click', function () {
      formatInputs();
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

  window.__yeRender = render;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
