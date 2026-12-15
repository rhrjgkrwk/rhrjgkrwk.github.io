/* 페이스 계산기 — UI 배선 (계산은 calc.js) */
(function () {
  'use strict';
  var P = window.PaceCalc;
  var T = window.Tools;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    mode: 'goal',
    distKm: 10,
    goalSec: 2700,
    paceSec: 270,
    gap: 1,
    weight: 68
  };

  var el = {
    modeGoal: $('mode-goal'), modePace: $('mode-pace'),
    distSelect: $('dist-select'), distCustomWrap: $('dist-custom-wrap'), distCustom: $('dist-custom'),
    goalField: $('goal-field'), goalInput: $('goal-input'),
    paceField: $('pace-field'), paceInput: $('pace-input'),
    weight: $('weight'), gapSelect: $('split-gap-select'),
    note: $('input-note'),
    outPace: $('out-pace'), outSub: $('out-sub'), resultNote: $('result-note'),
    out5k: $('out-5k'), out10k: $('out-10k'), outHalf: $('out-half'), outFull: $('out-full'),
    splitBody: $('split-body'), splitNote: $('split-note'),
    zoneBody: $('zone-body'),
    calOut: $('cal-out'), calSub: $('cal-sub'),
    shoeWeekly: $('shoe-weekly'), shoeUsed: $('shoe-used'),
    shoePct: $('shoe-pct'), shoeBar: $('shoe-bar'),
    shoeRemain: $('shoe-remain'), shoeWeeks: $('shoe-weeks'), shoeDate: $('shoe-date'),
    copy: $('copy-btn')
  };

  function readDist() {
    if (el.distSelect.value === 'custom') {
      var v = T.parseNumber(el.distCustom.value, { max: 200 });
      return v > 0 ? v : 10;
    }
    return parseFloat(el.distSelect.value) || 10;
  }

  function setMode(mode) {
    var prev = state.mode;
    state.mode = mode;
    el.modeGoal.setAttribute('aria-pressed', mode === 'goal' ? 'true' : 'false');
    el.modePace.setAttribute('aria-pressed', mode === 'pace' ? 'true' : 'false');
    el.goalField.hidden = mode !== 'goal';
    el.paceField.hidden = mode !== 'pace';
    if (mode !== prev) {
      computeFromInputs();
      if (mode === 'goal') el.goalInput.value = P.fmtTime(state.goalSec);
      if (mode === 'pace') el.paceInput.value = P.fmtPace(state.paceSec);
    }
    recompute();
  }

  function computeFromInputs() {
    state.distKm = readDist();
    if (state.mode === 'goal') {
      var g = P.parseTime(el.goalInput.value);
      if (isFinite(g)) state.goalSec = g;
      state.paceSec = P.paceFromGoal(state.distKm, state.goalSec);
    } else {
      var p = P.parseTime(el.paceInput.value);
      if (isFinite(p)) state.paceSec = p;
      state.goalSec = P.goalFromPace(state.paceSec, state.distKm);
    }
  }

  function validate() {
    var msgs = [];
    if (state.mode === 'goal' && !isFinite(P.parseTime(el.goalInput.value))) {
      msgs.push('기록을 "45:00" 또는 "3:30:00" 형식으로 입력하세요.');
    }
    if (state.mode === 'pace' && !isFinite(P.parseTime(el.paceInput.value))) {
      msgs.push('페이스를 "4:30" 형식으로 입력하세요.');
    }
    if (state.paceSec && state.paceSec < 120) msgs.push('km당 2분보다 빠른 페이스는 마라톤 기록으로 보기 어렵습니다. 입력을 확인하세요.');
    if (state.paceSec && state.paceSec > 1200) msgs.push('km당 20분보다 느린 페이스입니다. 입력을 확인하세요.');
    el.note.textContent = msgs.join(' ');
    return msgs.length === 0;
  }

  function renderResults() {
    var pace = state.paceSec, dist = state.distKm;
    el.outPace.textContent = P.fmtPace(pace);
    var speed = P.speedKmh(pace);
    el.outSub.textContent = dist + 'km를 ' + P.fmtTime(state.goalSec) + '에 완주하는 페이스 · 시속 ' +
      (isFinite(speed) ? speed.toFixed(1) : '–') + 'km/h';
    el.resultNote.textContent = state.mode === 'goal' ? '목표 기록 기준' : '입력 페이스 기준';

    el.out5k.textContent = P.fmtTime(state.mode === 'goal' ? state.goalSec * 5 / dist : P.goalFromPace(pace, 5));
    el.out10k.textContent = P.fmtTime(state.mode === 'goal' ? state.goalSec * 10 / dist : P.goalFromPace(pace, 10));
    el.outHalf.textContent = P.fmtTime(P.goalFromPace(pace, P.DISTANCES.half));
    el.outFull.textContent = P.fmtTime(P.goalFromPace(pace, P.DISTANCES.full));
  }

  function renderSplits() {
    var s = P.buildSplits(state.distKm, state.paceSec, state.gap);
    var html = '';
    for (var i = 0; i < s.rows.length; i++) {
      var r = s.rows[i];
      html += '<tr><td>' + r.label + (r.partial ? ' <em>마지막 구간</em>' : '') + '</td>' +
        '<td>' + P.fmtTime(r.splitSec) + '</td>' +
        '<td><strong>' + P.fmtTime(r.cumSec) + '</strong></td>' +
        '<td>' + P.fmtPace(state.paceSec) + '</td></tr>';
    }
    el.splitBody.innerHTML = html || '<tr><td colspan="4">거리를 확인하세요.</td></tr>';
    el.splitNote.textContent = '스플릿 ' + state.gap + 'km 단위 · 균등 페이스 기준. 초 단위 반올림으로 구간 합계가 총 기록과 1초 내에서 차이날 수 있습니다.';
  }

  function renderZones() {
    var zones = P.trainingZones(state.paceSec);
    var html = '';
    zones.forEach(function (z) {
      html += '<tr><td>' + z.name + '</td><td>' + z.fast + ' ~ ' + z.slow + '</td><td><em>' + z.why + '</em></td></tr>';
    });
    el.zoneBody.innerHTML = html;
  }

  function renderCalories() {
    var w = T.parseNumber(el.weight.value, { max: 250 });
    state.weight = w || 0;
    var kcal = P.calories(state.weight, state.distKm);
    el.calOut.textContent = T.comma(Math.round(kcal / 10) * 10);
    el.calSub.textContent = '체중 ' + T.comma(state.weight) + 'kg × ' + state.distKm + 'km · 1.036kcal/kg/km 근사';
  }

  function renderShoe() {
    var weekly = T.parseNumber(el.shoeWeekly.value, { max: 400 });
    var used = T.parseNumber(el.shoeUsed.value, { max: 5000 });
    var life = P.shoeLife(weekly, used, 600);
    el.shoePct.textContent = Math.round(life.worn) + '%';
    el.shoeBar.style.width = Math.min(100, life.worn).toFixed(0) + '%';
    el.shoeBar.style.background = life.worn >= 100 ? '#c0392b' : (life.worn >= 80 ? '#b7791f' : '');
    el.shoeRemain.textContent = T.comma(life.remainKm) + 'km';
    if (isFinite(life.weeks) && life.weeks > 0) {
      el.shoeWeeks.textContent = life.weeks.toFixed(1) + '주 (약 ' + Math.round(life.months) + '개월)';
    } else if (life.remainKm <= 0) {
      el.shoeWeeks.textContent = '지금 교체할 때';
    } else {
      el.shoeWeeks.textContent = '주당 거리를 입력하세요';
    }
    var d = new Date();
    d.setDate(d.getDate() + Math.round((isFinite(life.weeks) ? life.weeks : 0) * 7));
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    el.shoeDate.textContent = life.remainKm <= 0 ? '이미 수명 초과' :
      d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' 무렵';
  }

  function recompute() {
    computeFromInputs();
    validate();
    renderResults();
    renderSplits();
    renderZones();
    renderCalories();
  }

  function copyResult() {
    var text = '목표: ' + state.distKm + 'km ' + P.fmtTime(state.goalSec) + '\n' +
      '페이스: ' + P.fmtPace(state.paceSec) + '/km (' + P.speedKmh(state.paceSec).toFixed(1) + 'km/h)\n' +
      '5km ' + el.out5k.textContent + ' · 10km ' + el.out10k.textContent +
      ' · 하프 ' + el.outHalf.textContent + ' · 풀 ' + el.outFull.textContent + '\n' +
      '칼로리: ' + el.calOut.textContent + 'kcal';
    T.copy(text);
  }

  /* ----------------------------------------------------- 이벤트 */
  el.modeGoal.addEventListener('click', function () { setMode('goal'); });
  el.modePace.addEventListener('click', function () { setMode('pace'); });
  el.distSelect.addEventListener('change', function () {
    el.distCustomWrap.hidden = el.distSelect.value !== 'custom';
    if (el.distSelect.value !== 'custom') {
      state.distKm = parseFloat(el.distSelect.value);
      if (state.mode === 'pace') state.goalSec = P.goalFromPace(state.paceSec, state.distKm);
    }
    recompute();
  });
  el.distCustom.addEventListener('input', recompute);
  el.goalInput.addEventListener('input', recompute);
  el.paceInput.addEventListener('input', recompute);
  el.gapSelect.addEventListener('change', function () { state.gap = parseInt(el.gapSelect.value, 10) || 1; renderSplits(); });
  el.weight.addEventListener('input', renderCalories);
  el.weight.addEventListener('blur', function () {
    var v = T.parseNumber(el.weight.value, { max: 250 });
    if (v) el.weight.value = T.comma(v);
    renderCalories();
  });
  el.shoeWeekly.addEventListener('input', renderShoe);
  el.shoeUsed.addEventListener('input', renderShoe);
  el.copy.addEventListener('click', copyResult);

  /* 초기 상태 */
  state.gap = parseInt(el.gapSelect.value, 10) || 1;
  el.distCustomWrap.hidden = true;
  setMode('goal');
  renderShoe();
})();
