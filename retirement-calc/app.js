/* ============================================================
   retirement-calc/app.js — 화면 배선 (계산은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var COUPANG_PARTNER = 'AF8739977';
  var state = { wageMode: 'monthly', benefitMode: 'statutory', receive: 'lump' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }
  function setText(id, text) { var e = $(id); if (e) e.textContent = text; }
  function setHtml(id, html) { var e = $(id); if (e) e.innerHTML = html; }

  function parseNum(v) {
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원₩%]/g, '');
    if (!s) return 0;
    var mult = 1;
    if (/억$/.test(s)) { mult = 100000000; s = s.replace(/억$/, ''); }
    else if (/만$/.test(s)) { mult = 10000; s = s.replace(/만$/, ''); }
    var n = parseFloat(s);
    return isFinite(n) ? n * mult : 0;
  }
  function comma(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    v = Math.round(v);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }
  function won(n) { return comma(n) + '원'; }
  function shortWon(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var a = Math.abs(v);
    var out;
    if (a >= 100000000) {
      var eok = Math.floor(a / 100000000);
      var man = Math.round((a % 100000000) / 10000);
      out = comma(eok) + '억' + (man ? ' ' + comma(man) + '만' : '');
    } else if (a >= 10000) {
      out = comma(Math.round(a / 10000)) + '만';
    } else {
      out = comma(a);
    }
    return (neg ? '-' : '') + out;
  }
  function pct(v, digits) {
    var d = digits == null ? 1 : digits;
    return (Math.round(Number(v) * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  function readInputs() {
    var Calc = global.RetireCalc;
    var days = Calc.serveDays(val('start-date'), val('end-date'));
    var ten = Calc.tenure(days);
    var monthDays = parseNum(val('month-days')) || 91;
    var monthly = parseNum(val('monthly-wage'));
    var dailyInput = parseNum(val('daily-wage'));
    var daily = state.wageMode === 'daily' ? Math.max(0, dailyInput) : Calc.avgDailyWage(monthly, monthDays);
    var statutory = Calc.severancePay(daily, days);
    var dcBalance = parseNum(val('dc-balance'));
    var severance = state.benefitMode === 'dc' ? Math.max(0, Math.round(dcBalance)) : statutory;
    return {
      days: days,
      years: ten.years,
      yearsFloat: ten.yearsFloat,
      monthDays: monthDays,
      monthly: monthly,
      daily: daily,
      statutory: statutory,
      dcBalance: dcBalance,
      dcGain: parseNum(val('dc-gain')),
      severance: severance,
      receive: state.receive
    };
  }

  function receiveFactor() {
    var R = global.RetireCalc.PENSION_RATE;
    return state.receive === 'p1_10' ? R.p1_10 : (state.receive === 'p11' ? R.p11 : R.lump);
  }

  function render() {
    var Calc = global.RetireCalc;
    if (!Calc) return;
    var o = readInputs();
    var r = Calc.retireTax({ severance: o.severance, years: o.years });
    var factor = receiveFactor();
    var selectedTax = Math.round(r.total * factor);
    var selectedNet = r.severance - selectedTax;

    /* ------------------------------------------------ 헤드라인 */
    var labels = {
      lump: '일시금 실수령액',
      p1_10: '연금(1~10년차) 총 실수령액',
      p11: '연금(11년차 이후) 총 실수령액'
    };
    setText('headline-label', labels[o.receive]);
    setText('headline-net', comma(selectedNet));
    setText('headline-note', o.days > 0
      ? '재직 ' + comma(o.days) + '일 · 근속 ' + o.years + '년'
      : '입사일·퇴사일을 확인하세요');
    setText('headline-sub', o.severance > 0
      ? '퇴직급여 ' + won(r.severance) + ' − 세금 ' + won(selectedTax) +
        (factor < 1 ? ' (퇴직소득세의 ' + pct(factor * 100, 0) + ' 적용)' : '')
      : '퇴직급여가 0원입니다. 급여·기간을 확인하세요.');

    setText('stat-severance', shortWon(r.severance));
    setText('stat-tax', shortWon(selectedTax));
    setText('stat-effective', pct(o.severance > 0 ? selectedTax / o.severance * 100 : 0, 2).replace('%', ''));
    setText('stat-marginal', String(r.marginalRate));

    /* ------------------------------------------------ 계산 상세 */
    setText('kv-days', comma(o.days) + '일');
    setText('kv-years', o.years + '년 (1년 미만 버림)');
    setText('kv-daily', won(Math.round(o.daily)));
    setText('kv-severance', won(r.severance));
    setText('kv-tenure-ded', won(r.tenureDeduction));
    setText('kv-converted', won(r.convertedSalary));
    setText('kv-conv-ded', won(r.convertedDeduction));
    setText('kv-base', won(r.taxBase) + ' (한계세율 ' + r.marginalRate + '%)');
    setText('kv-annual', won(r.annualTax));
    setText('kv-tax', won(r.tax));
    setText('kv-local', won(r.localTax));
    setText('kv-total', won(r.total));
    setText('detail-formula', '환산급여 = (' + comma(r.severance) + ' − ' + comma(r.tenureDeduction) +
      ') ÷ ' + r.years + ' × 12 = ' + comma(r.convertedSalary) + '원 / 과세표준 = ' +
      comma(r.convertedSalary) + ' − ' + comma(r.convertedDeduction) + ' = ' + comma(r.taxBase) + '원');

    /* ------------------------------------------------ DC·IRP 운용수익 안내 */
    var dcNote = $('dc-note');
    if (dcNote) {
      if (state.benefitMode === 'dc') {
        var gain = o.dcGain;
        var asPension = Calc.savingsGainTax(gain, 'pension', 60);
        var asLump = Calc.savingsGainTax(gain, 'other', 0);
        var limit = Calc.withdrawalLimit(o.severance, 1);
        dcNote.hidden = false;
        dcNote.innerHTML = '운용수익 ' + won(gain) + ' → 연금수령 시 <b>' + won(asPension.tax) +
          '</b>(' + asPension.ratePct + '%), 연금외수령 시 <b>' + won(asLump.tax) +
          '</b>(16.5%). 1년차 연금수령한도는 ' + shortWon(limit) + '원입니다.';
      } else {
        dcNote.hidden = true;
        dcNote.textContent = '';
      }
    }

    /* ------------------------------------------------ 수령방식 비교 */
    var plans = Calc.receivePlans({ severance: o.severance, years: o.years });
    var best = plans.reduce(function (a, b) { return b.tax < a.tax ? b : a; }, plans[0]);
    setHtml('plans-body', plans.map(function (p) {
      var on = Math.abs(p.tax - Math.round(r.total * factor)) < 1;
      return '<tr' + (on ? ' class="is-best"' : '') + '>' +
        '<td>' + p.label + '<br><em>' + p.span + '</em></td>' +
        '<td>' + pct(p.ratePct, 0) + '</td>' +
        '<td>' + comma(p.tax) + '원' + (p.tax === best.tax ? ' <span class="badge badge--good">세금 최소</span>' : '') + '</td>' +
        '<td class="num-strong">' + comma(p.net) + '원</td>' +
        '<td>' + (p.saved > 0 ? comma(p.saved) + '원' : '−') + '</td>' +
        '</tr>';
    }).join(''));
    setText('plans-note', '같은 퇴직급여라도 연금으로 받으면 퇴직소득세를 ' +
      pct(plans[0].ratePct - plans[2].ratePct, 0) + '까지 줄일 수 있습니다. 연금 11년차 이후 수령분은 세금이 ' +
      won(plans[2].saved) + ' 줄어듭니다(단, 연금수령 요건·한도를 지켜야 합니다).');

    /* ------------------------------------------------ 근속연수 곡선 */
    var curve = Calc.tenureCurve(o.severance, 3, 30);
    setHtml('curve-body', curve.map(function (row) {
      var on = row.years === o.years;
      return '<tr' + (on ? ' class="is-best"' : '') + '><td>' + row.years + '년' +
        (on ? ' <span class="badge badge--accent">내 조건</span>' : '') + '</td>' +
        '<td>' + comma(Math.round(o.severance / row.years)) + '원</td>' +
        '<td>' + comma(row.tax) + '원</td>' +
        '<td class="num-strong">' + comma(row.net) + '원</td>' +
        '<td>' + pct(row.effectiveRate, 2) + '</td></tr>';
    }).join(''));
  }

  /* ------------------------------------------------ 광고·제휴 */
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
      var href = a.getAttribute('href') || '';
      if (href.indexOf('link.coupang.com') < 0) {
        a.setAttribute('href', 'https://link.coupang.com/re/AFFSDP?lptag=' + COUPANG_PARTNER + '&subid=' + subid);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'nofollow sponsored noopener');
    }
  }

  /* ------------------------------------------------ 입력 배선 */
  function bind() {
    ['start-date', 'end-date', 'monthly-wage', 'daily-wage', 'month-days', 'dc-balance', 'dc-gain']
      .forEach(function (id) {
        var e = $(id);
        if (!e) return;
        e.addEventListener('input', render);
        e.addEventListener('change', render);
        e.addEventListener('blur', function () {
          if (/wage|balance|gain|month-days/.test(id)) {
            var v = parseNum(e.value);
            if (v) e.value = comma(v);
            render();
          }
        });
      });

    var wageSeg = document.querySelectorAll('#wage-mode button');
    for (var i = 0; i < wageSeg.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.wageMode = btn.getAttribute('data-mode');
          for (var k = 0; k < wageSeg.length; k++) {
            wageSeg[k].setAttribute('aria-pressed', wageSeg[k] === btn ? 'true' : 'false');
          }
          var monthlyField = $('monthly-field');
          var dailyField = $('daily-field');
          if (monthlyField) monthlyField.hidden = state.wageMode !== 'monthly';
          if (dailyField) dailyField.hidden = state.wageMode !== 'daily';
          render();
        });
      })(wageSeg[i]);
    }

    var benefitSeg = document.querySelectorAll('#benefit-mode button');
    for (var j = 0; j < benefitSeg.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.benefitMode = btn.getAttribute('data-mode');
          for (var k = 0; k < benefitSeg.length; k++) {
            benefitSeg[k].setAttribute('aria-pressed', benefitSeg[k] === btn ? 'true' : 'false');
          }
          var wrap = $('dc-field');
          if (wrap) wrap.hidden = state.benefitMode !== 'dc';
          render();
        });
      })(benefitSeg[j]);
    }

    var recSeg = document.querySelectorAll('#receive-mode button');
    for (var m = 0; m < recSeg.length; m++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.receive = btn.getAttribute('data-mode');
          for (var k = 0; k < recSeg.length; k++) {
            recSeg[k].setAttribute('aria-pressed', recSeg[k] === btn ? 'true' : 'false');
          }
          render();
        });
      })(recSeg[m]);
    }
  }

  function init() {
    initAds();
    initAffiliate();
    bind();
    render();
  }

  global.RetireApp = { render: render, readInputs: readInputs, state: state };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
