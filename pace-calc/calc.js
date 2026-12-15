/* ============================================================
   PaceCalc — 마라톤·10K 페이스/스플릿 계산 로직 (DOM 비의존)
   모든 함수는 순수 함수이며 quickjs·Node·브라우저 어디서든 동작한다.
   ============================================================ */
(function (g) {
  'use strict';

  var DISTANCES = { '5k': 5, '10k': 10, 'half': 21.0975, 'full': 42.195 };

  /* "1:45:00" / "45:00" / "45:30.5" / "3-30" 형태를 초로 */
  function parseTime(input) {
    if (input == null) return NaN;
    var s = String(input).trim().replace(/\s+/g, '');
    if (!s) return NaN;
    var neg = false;
    if (s.charAt(0) === '-') { neg = true; s = s.slice(1); }
    var parts = s.split(/[:'′"]/).filter(function (p) { return p !== ''; });
    var sec = NaN;
    if (parts.length === 1) {
      var only = parseFloat(parts[0]);
      if (!isFinite(only)) return NaN;
      sec = only;                       // 초 단위 숫자만 입력
    } else if (parts.length === 2) {
      var m = parseFloat(parts[0]), s2 = parseFloat(parts[1]);
      if (!isFinite(m) || !isFinite(s2)) return NaN;
      sec = m * 60 + s2;
    } else if (parts.length === 3) {
      var h = parseFloat(parts[0]), m2 = parseFloat(parts[1]), s3 = parseFloat(parts[2]);
      if (!isFinite(h) || !isFinite(m2) || !isFinite(s3)) return NaN;
      sec = h * 3600 + m2 * 60 + s3;
    }
    if (!isFinite(sec) || sec <= 0) return NaN;
    return neg ? -sec : sec;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* 초 → "h:mm:ss" (1시간 미만이면 "mm:ss") */
  function fmtTime(sec) {
    if (!isFinite(sec)) return '–';
    var s = Math.round(sec);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(ss) : m + ':' + pad2(ss);
  }

  /* 초 → "4'30\"" 페이스 표기 */
  function fmtPace(sec) {
    if (!isFinite(sec) || sec <= 0) return '–';
    var s = Math.round(sec);
    var m = Math.floor(s / 60), ss = s % 60;
    return m + "'" + pad2(ss) + '"';
  }

  function paceFromGoal(distKm, goalSec) {
    if (!(distKm > 0) || !(goalSec > 0)) return NaN;
    return goalSec / distKm;
  }

  function goalFromPace(paceSec, distKm) {
    if (!(distKm > 0) || !(paceSec > 0)) return NaN;
    return paceSec * distKm;
  }

  /* km/h 속도 */
  function speedKmh(paceSec) {
    if (!(paceSec > 0)) return NaN;
    return 3600 / paceSec;
  }

  /* 균등 페이스 기준 구간 스플릿 (gapKm 단위, 마지막 자투리 포함) */
  function kmLabel(v) {
    var s = (Math.round(v * 10000) / 10000).toString();
    return s + 'km';
  }

  function buildSplits(distKm, paceSec, gapKm) {
    var gap = gapKm > 0 ? gapKm : 1;
    var rows = [];
    if (!(distKm > 0) || !(paceSec > 0)) return { rows: rows, totalSec: NaN };
    var done = 0;
    var guard = 0;
    while (done < distKm - 1e-9 && guard++ < 500) {
      var len = Math.min(gap, distKm - done);
      var splitSec = len * paceSec;
      done += len;
      rows.push({
        label: kmLabel(done),
        lenKm: len,
        splitSec: splitSec,
        cumSec: done * paceSec,
        partial: len < gap - 1e-9
      });
    }
    return { rows: rows, totalSec: distKm * paceSec };
  }

  /* 구간별 누적 시각을 더해서 총 기록과 일치하는지(1초 오차) 검증 */
  function splitsConsistent(distKm, paceSec, gapKm) {
    var s = buildSplits(distKm, paceSec, gapKm);
    var sum = 0;
    for (var i = 0; i < s.rows.length; i++) sum += Math.round(s.rows[i].splitSec);
    return Math.abs(sum - Math.round(s.totalSec)) <= s.rows.length;
  }

  /* 리겔 공식: 다른 거리 기록 환산 (지수 1.06) */
  function riegel(fromKm, fromSec, toKm, exp) {
    var e = exp == null ? 1.06 : exp;
    if (!(fromKm > 0) || !(fromSec > 0) || !(toKm > 0)) return NaN;
    return fromSec * Math.pow(toKm / fromKm, e);
  }

  /* 목표 페이스 기반 훈련 존 (% 오프셋) */
  var ZONES = [
    { name: '회복주', lo: 1.18, hi: 1.26, why: '다음 날 컨디션 회복' },
    { name: '이지런', lo: 1.12, hi: 1.18, why: '주간 물량의 70~80%' },
    { name: '롱런', lo: 1.05, hi: 1.10, why: '지구력·연료 대비' },
    { name: '목표 페이스', lo: 1.00, hi: 1.02, why: '레이스 페이스 적응' },
    { name: '템포(역치)', lo: 0.95, hi: 0.97, why: '젖산 역치 향상' },
    { name: '인터벌(5K)', lo: 0.88, hi: 0.93, why: '최대산소섭취량 자극' }
  ];

  function trainingZones(goalPaceSec) {
    if (!(goalPaceSec > 0)) return [];
    return ZONES.map(function (z) {
      return {
        name: z.name,
        why: z.why,
        fastSec: goalPaceSec * z.lo,
        slowSec: goalPaceSec * z.hi,
        fast: fmtPace(goalPaceSec * z.lo),
        slow: fmtPace(goalPaceSec * z.hi)
      };
    });
  }

  /* 칼로리: 러닝 대략 1.036 kcal/kg/km */
  function calories(weightKg, distKm) {
    if (!(weightKg > 0) || !(distKm > 0)) return 0;
    return weightKg * distKm * 1.036;
  }

  /* 러닝화 교체: 남은 수명(km·주) */
  function shoeLife(weeklyKm, usedKm, limitKm) {
    var limit = limitKm > 0 ? limitKm : 600;
    var used = usedKm > 0 ? usedKm : 0;
    var remain = Math.max(0, limit - used);
    var weeks = weeklyKm > 0 ? remain / weeklyKm : NaN;
    return {
      limitKm: limit,
      remainKm: remain,
      weeks: weeks,
      months: isFinite(weeks) ? weeks * 7 / 30.44 : NaN,
      worn: limit > 0 ? Math.min(100, used / limit * 100) : 0
    };
  }

  var API = {
    DISTANCES: DISTANCES,
    parseTime: parseTime,
    fmtTime: fmtTime,
    fmtPace: fmtPace,
    paceFromGoal: paceFromGoal,
    goalFromPace: goalFromPace,
    speedKmh: speedKmh,
    buildSplits: buildSplits,
    splitsConsistent: splitsConsistent,
    riegel: riegel,
    trainingZones: trainingZones,
    calories: calories,
    shoeLife: shoeLife
  };

  g.PaceCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
