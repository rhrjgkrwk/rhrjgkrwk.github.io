/* ============================================================
   health-calc/app.js — 화면 배선 (계산은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var COUPANG_PARTNER = 'AF8739977';
  var state = { sex: 'male', goal: 'lose' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }

  function parseNum(v) {
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원₩%kgcm]/gi, '');
    if (!s) return 0;
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function comma(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    v = Math.round(v);
    var neg = v < 0;
    return (neg ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function round1(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    return (Math.round(v * 10) / 10).toFixed(1);
  }
  function setText(id, text) { var e = $(id); if (e) e.textContent = text; }
  function setHtml(id, html) { var e = $(id); if (e) e.innerHTML = html; }
  function setWidth(id, pct) {
    var e = $(id);
    if (!e) return;
    e.style.width = Math.max(0, Math.min(100, pct)) + '%';
  }

  function readInputs() {
    return {
      sex: state.sex,
      goal: state.goal,
      age: parseNum(val('age')) || 30,
      heightCm: parseNum(val('height')) || 170,
      weightKg: parseNum(val('weight')) || 65,
      activity: val('activity') || 'light',
      formula: val('formula') || 'mifflin',
      rateKgPerWeek: Math.abs(parseNum(val('rate'))),
      targetBodyFatPct: parseNum(val('target-bf')),
      proteinPerKg: parseNum(val('protein')),
      fatPct: parseNum(val('fat')),
      bodyFatPct: parseNum(val('bf-input')),
      neckCm: parseNum(val('neck')),
      waistCm: parseNum(val('waist')),
      hipCm: parseNum(val('hip'))
    };
  }

  function render() {
    var Calc = global.HealthCalc;
    if (!Calc) return;
    var o = readInputs();
    var r = Calc.analyze(o);

    /* -------------------------------------------------- 헤드라인 */
    setText('tdee-note', '활동계수 ×' + r.activityFactor);
    setText('tdee-value', comma(r.tdee));
    setText('bmr-value', comma(r.bmr.used));
    setText('target-value', comma(r.target.kcal));
    setText('bmi-value', round1(r.bmi));
    setText('bmi-cat', r.bmiCategory.label);
    setText('bf-value', round1(r.bodyFat));

    var rate = r.rateKgPerWeek;
    var aim;
    if (r.goal === 'lose') {
      aim = '목표 ' + comma(r.target.kcal) + ' kcal · 하루 ' + comma(Math.abs(r.target.delta)) +
        ' kcal 적자 · 주 ' + round1(rate).replace('.0', '') + 'kg 감량';
      setText('goal-note', r.target.capped
        ? '목표 칼로리가 최소 권장량(' + comma(r.target.floor) + 'kcal)에 걸렸습니다. 감량 속도를 낮추는 편이 안전합니다.'
        : '감량 목표는 TDEE에서 하루 ' + comma(Math.abs(r.target.delta)) + 'kcal를 뺀 값입니다. 2주 뒤 체중 변화로 실제 값을 보정하세요.');
    } else if (r.goal === 'gain') {
      aim = '목표 ' + comma(r.target.kcal) + ' kcal · 하루 ' + comma(Math.abs(r.target.delta)) +
        ' kcal 초과 · 주 ' + round1(rate).replace('.0', '') + 'kg 증량';
      setText('goal-note', '증량은 하루 200~300kcal 초과가 일반적입니다. 급하게 늘리면 지방으로 붙기 쉽습니다.');
    } else {
      aim = '목표 = 유지 칼로리 · 체중 유지';
      setText('goal-note', '유지 목표에서는 TDEE와 같은 칼로리를 먹습니다. 체중이 2주 이상 변하면 활동계수를 다시 점검하세요.');
    }
    setText('tdee-sub', aim);

    /* -------------------------------------------------- 탄단지 */
    var m = r.macros;
    setText('macro-protein-g', Math.round(m.proteinG) + 'g');
    setText('macro-fat-g', Math.round(m.fatG) + 'g');
    setText('macro-carb-g', Math.round(m.carbG) + 'g');
    setText('macro-protein-kcal', comma(m.proteinKcal));
    setText('macro-fat-kcal', comma(m.fatKcal));
    setText('macro-carb-kcal', comma(m.carbKcal));
    setText('macro-protein-pct', Math.round(m.proteinPct));
    setText('macro-fat-pct', Math.round(m.fatPct));
    setText('macro-carb-pct', Math.round(m.carbPct));
    setWidth('bar-protein', m.proteinPct);
    setWidth('bar-fat', m.fatPct);
    setWidth('bar-carb', m.carbPct);
    setText('macro-sum', comma(m.proteinKcal + m.fatKcal + m.carbKcal));

    setText('meal-protein', Math.round(m.perMeal.proteinG) + 'g');
    setText('meal-fat', Math.round(m.perMeal.fatG) + 'g');
    setText('meal-carb', Math.round(m.perMeal.carbG) + 'g');
    setText('meal-kcal', comma(r.target.kcal / 3) + ' kcal');
    setText('protein-per-kg', round1(m.proteinPerKg).replace('.0', '') + ' g/kg');
    setText('macro-note', r.goal === 'lose'
      ? '감량기에는 단백질을 체중당 1.6~2.2g으로 유지하면 근손실을 줄일 수 있습니다.'
      : (r.goal === 'gain'
        ? '증량기에는 단백질 체중당 1.6~2.0g과 충분한 탄수화물이 훈련 회복에 유리합니다.'
        : '유지기에는 단백질 체중당 1.2~1.6g이면 충분합니다.'));

    /* -------------------------------------------------- BMR 표 */
    var usedKey = o.formula;
    var formulaRows = [
      { key: 'mifflin', label: 'Mifflin-St Jeor', value: r.bmr.mifflin, note: '표준·오차 가장 작음' },
      { key: 'harris', label: 'Harris-Benedict', value: r.bmr.harris, note: '1984 개정식' },
      { key: 'katch', label: 'Katch-McArdle', value: r.bmr.katch, note: '제지방량 기반' }
    ];
    setHtml('bmr-body', formulaRows.map(function (row) {
      var on = row.key === usedKey;
      return '<tr' + (on ? ' class="is-best"' : '') + '><td>' + row.label +
        (on ? ' <span class="badge badge--accent">사용 중</span>' : '') + '</td><td class="num-strong">' +
        comma(row.value) + ' kcal</td><td>' + comma(row.value * r.activityFactor) + ' kcal</td><td><em>' +
        row.note + '</em></td></tr>';
    }).join(''));

    setHtml('activity-body', r.activityTable.map(function (a) {
      var on = a.key === o.activity;
      return '<tr' + (on ? ' class="is-best"' : '') + '><td>' + a.label +
        (on ? ' <span class="badge badge--accent">현재</span>' : '') + '<br><em>' + a.desc + '</em></td><td>×' +
        a.factor + '</td><td class="num-strong">' + comma(a.tdee) + ' kcal</td><td>' + comma(a.tdee - 550) +
        ' kcal</td><td>' + comma(a.tdee + 275) + ' kcal</td></tr>';
    }).join(''));

    /* -------------------------------------------------- 체지방 */
    setText('bf-used', round1(r.bodyFat) + '%');
    setText('bf-source', r.bodyFatSource);
    setText('bf-deurenberg', round1(r.bodyFatDeurenberg) + '%');
    setText('bf-navy', r.bodyFatNavy == null ? '측정값 부족' : round1(r.bodyFatNavy) + '%');
    setText('lean-mass', round1(r.leanMass) + 'kg');
    setText('fat-mass', round1(r.fatMass) + 'kg');
    setText('ffmi-value', round1(r.ffmi));

    setText('target-bf-label', round1(r.targetBodyFatPct).replace('.0', '') + '%');
    setText('target-weight', round1(r.targetWeight) + 'kg');
    var delta = r.weightDelta;
    setText('target-delta', (delta < 0 ? '−' : (delta > 0 ? '+' : '')) + Math.abs(delta).toFixed(2) + 'kg');
    setText('target-weeks', r.weeks > 0 && isFinite(r.weeks)
      ? '약 ' + Math.round(r.weeks) + '주'
      : '이미 목표 범위');
    setText('normal-range', round1(r.normalWeight.min) + ' ~ ' + round1(r.normalWeight.max) + 'kg');
    setText('bmi-judge', round1(r.bmi) + ' · ' + r.bmiCategory.label);

    syncButtons();
  }

  function syncButtons() {
    var sexes = document.querySelectorAll('#sex-seg button');
    for (var i = 0; i < sexes.length; i++) {
      sexes[i].setAttribute('aria-pressed', sexes[i].getAttribute('data-sex') === state.sex ? 'true' : 'false');
    }
    var goals = document.querySelectorAll('#goal-seg button');
    for (var j = 0; j < goals.length; j++) {
      goals[j].setAttribute('aria-pressed', goals[j].getAttribute('data-goal') === state.goal ? 'true' : 'false');
    }
  }

  function setSex(sex) { state.sex = sex === 'female' ? 'female' : 'male'; render(); }
  function setGoal(goal) {
    state.goal = ['lose', 'maintain', 'gain'].indexOf(goal) >= 0 ? goal : 'lose';
    var rateEl = $('rate');
    if (rateEl && state.goal === 'maintain') rateEl.value = '0';
    if (rateEl && state.goal === 'gain' && parseNum(rateEl.value) === 0.5) rateEl.value = '0.25';
    if (rateEl && state.goal === 'lose' && parseNum(rateEl.value) < 0.3) rateEl.value = '0.5';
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

  function bind() {
    ['age', 'height', 'weight', 'activity', 'formula', 'rate', 'target-bf', 'protein', 'fat',
      'bf-input', 'neck', 'waist', 'hip'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('input', render);
      e.addEventListener('change', render);
    });
    var sexes = document.querySelectorAll('#sex-seg button');
    for (var i = 0; i < sexes.length; i++) {
      (function (btn) { btn.addEventListener('click', function () { setSex(btn.getAttribute('data-sex')); }); })(sexes[i]);
    }
    var goals = document.querySelectorAll('#goal-seg button');
    for (var j = 0; j < goals.length; j++) {
      (function (btn) { btn.addEventListener('click', function () { setGoal(btn.getAttribute('data-goal')); }); })(goals[j]);
    }
  }

  function init() {
    initAds();
    initAffiliate();
    bind();
    render();
  }

  global.HealthApp = { render: render, setSex: setSex, setGoal: setGoal, readInputs: readInputs, state: state };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : this);
