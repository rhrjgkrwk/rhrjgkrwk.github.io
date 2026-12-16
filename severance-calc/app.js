/* ============================================================
   severance-calc — 화면 배선 (calc.js 사용)
   ============================================================ */
(function () {
  'use strict';

  var S = window.SeveranceCalc;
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

  function formatInputs() {
    ['months-wage', 'bonus', 'annual-leave', 'upper', 'lower'].forEach(function (id) {
      var el = $(id);
      if (el && String(el.value).replace(/[,\s원]/g, '')) {
        el.value = comma(String(el.value).replace(/[,\s원]/g, ''));
      }
    });
  }

  function read() {
    return {
      joinDate: ($('join-date') || {}).value || '',
      leaveDate: ($('leave-date') || {}).value || '',
      monthsWage: n('months-wage'),
      bonus: n('bonus'),
      annualLeave: n('annual-leave'),
      periodDays: n('period-days') || 91,
      age: n('age'),
      insuredDays: n('insured-days'),
      disabled: !!($('disabled') && $('disabled').checked),
      upper: n('upper'),
      lower: n('lower')
    };
  }

  function render() {
    var input = read();
    var r = S.calculate(input);

    text('total-package', manwon(r.totalPackage));
    text('severance', manwon(r.severance));
    text('retire-tax', manwon(r.retireTax.totalTax));
    text('daily-benefit', comma(r.dailyBenefit) + '원');
    text('unemployment-total', manwon(r.unemploymentTotal));
    text('period-note', r.serveDays > 0
      ? '재직 ' + r.tenureYears + '년 (' + comma(r.serveDays) + '일)'
      : '재직기간 -');

    var base = Math.max(1, r.severance || 1);
    var bars = [];
    function bar(label, amount, cls) {
      bars.push('<li><div class="row"><span>' + label + '</span><b>' + won(amount) + '</b></div>' +
        '<div class="track"><div class="fill ' + (cls || '') + '" style="width:' +
        Math.max(0, Math.min(100, amount / base * 100)).toFixed(1) + '%"></div></div></li>');
    }
    if (r.severance > 0) {
      bar('퇴직금 세전', r.severance, '');
      bar('퇴직소득세·지방소득세', r.retireTax.totalTax, 'fill--alt');
      bar('퇴직금 세후', r.netSeverance, '');
    }
    bars.push('<li><div class="row"><span>실업급여 ' + r.benefitDays + '일분</span><b>' +
      won(r.unemploymentTotal) + '</b></div><div class="track"><div class="fill fill--alt" style="width:' +
      Math.max(0, Math.min(100, r.unemploymentTotal / base * 100)).toFixed(1) + '%"></div></div></li>');
    html('breakdown', bars.join(''));

    html('severance-rows', [
      ['재직일수', comma(r.serveDays) + '일'],
      ['근속연수', r.tenureYears + '년 (' + r.tenureYearsFloat + ')'],
      ['1일 평균임금', won(r.avgDailyWage)],
      ['퇴직금 (세전)', won(r.severance)],
      ['근속연수공제', won(r.retireTax.tenureDeduction)],
      ['환산급여', won(r.retireTax.convertedSalary)],
      ['환산급여공제', won(r.retireTax.convertedDeduction)],
      ['과세표준', won(r.retireTax.taxBase)],
      ['퇴직소득세', won(r.retireTax.incomeTax)],
      ['지방소득세', won(r.retireTax.localTax)],
      ['퇴직금 세후', won(r.netSeverance)]
    ].map(function (row, i, arr) {
      var cls = (i === arr.length - 1) ? ' class="is-total"' : '';
      return '<tr' + cls + '><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
    }).join(''));

    html('benefit-rows', [
      ['1일 평균임금의 60%', won(r.dailyBenefitRaw)],
      ['적용 사유', r.benefitReason],
      ['1일 구직급여', won(r.dailyBenefit)],
      ['소정급여일수', r.benefitDays + '일 (' + r.benefitWeeks + '주)'],
      ['고용보험 피보험기간', r.insuredYears + '년'],
      ['실업급여 총액', won(r.unemploymentTotal)],
      ['월평균 환산', won(r.monthlyAverageBenefit)]
    ].map(function (row, i, arr) {
      var cls = (i === arr.length - 2) ? ' class="is-total"' : '';
      return '<tr' + cls + '><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
    }).join(''));

    var checks = [
      { ok: r.insuredDaysOk !== false && input.insuredDays >= 180, title: '피보험단위기간 180일 이상', desc: '이직 전 18개월 중 ' + comma(input.insuredDays) + '일' },
      { ok: r.serveDays >= 365, title: '1년 이상 근무 (퇴직금 발생 요건)', desc: comma(r.serveDays) + '일 재직' },
      { ok: true, title: '비자발적 이직', desc: '권고사직·계약만료·정리해고 등 — 자발적 퇴사는 원칙적으로 제외' },
      { ok: true, title: '재취업 활동 가능', desc: '근로 의사·능력이 있고 적극적으로 구직 활동을 해야 함' },
      { ok: true, title: '신청 기한 12개월', desc: '이직일 다음 날부터 12개월 안에 소정급여일수를 모두 받아야 함' }
    ];
    html('eligibility', checks.map(function (c) {
      return '<li class="' + (c.ok ? 'is-ok' : 'is-no') + '"><span class="mark">' + (c.ok ? '✓' : '!') +
        '</span><span><b>' + c.title + '</b><span class="desc">' + c.desc + '</span></span></li>';
    }).join(''));

    var notes = [];
    if (!r.eligible) notes.push('피보험단위기간이 180일 미만이면 구직급여 수급 자격이 없습니다. 실업급여 총액을 0원으로 표시했습니다.');
    if (r.severance === 0) notes.push('재직기간이 1년 미만이면 법정 퇴직금이 발생하지 않습니다.');
    if (r.benefitReason === '상한액 적용') notes.push('평균임금의 60%가 상한액을 넘어 2026년 상한 68,100원이 적용되었습니다.');
    if (r.benefitReason === '하한액 적용') notes.push('평균임금의 60%가 하한액보다 낮아 2026년 하한 66,048원이 적용되었습니다.');
    notes.push('퇴직소득세는 퇴직금을 연금으로 받으면 70%(60세 이후 60%) 감면됩니다. IRP로 이전하면 과세가 미뤄집니다.');
    notes.push('실업급여는 수급자격 인정 후 7일 대기기간이 있어 첫 지급은 그 이후부터입니다.');
    html('notes', notes.map(function (t) { return '<li><span>안내</span><span style="font-weight:600;text-align:left">' + t + '</span></li>'; }).join(''));

    window.__svLast = r;
    return r;
  }

  function summaryText() {
    var r = window.__svLast || render();
    return [
      '[퇴직금·실업급여 모의계산]',
      '재직: ' + comma(r.serveDays) + '일 (' + r.tenureYears + '년)',
      '1일 평균임금: ' + won(r.avgDailyWage),
      '퇴직금 세전: ' + won(r.severance) + ' / 세후: ' + won(r.netSeverance),
      '1일 구직급여: ' + won(r.dailyBenefit) + ' × ' + r.benefitDays + '일 = ' + won(r.unemploymentTotal),
      '합계(세후 퇴직금 + 실업급여): ' + won(r.totalPackage)
    ].join('\n');
  }

  function init() {
    if (!S) return;
    formatInputs();
    ['join-date', 'leave-date', 'months-wage', 'bonus', 'annual-leave', 'period-days', 'age', 'insured-days', 'upper', 'lower'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', render);
    });
    var dis = $('disabled');
    if (dis) dis.addEventListener('change', render);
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

  window.__svRender = render;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
