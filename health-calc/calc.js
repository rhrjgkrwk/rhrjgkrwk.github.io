/* ============================================================
   health-calc/calc.js — BMR·TDEE·탄단지·체지방률 계산 엔진 (순수 함수)
   공식 출처
   - BMR: Mifflin-St Jeor(1990) / Harris-Benedict 개정(1984) / Katch-McArdle(체지방률 기반)
   - 체지방률: Deurenberg(BMI 추정, 1991) / US Navy 둘레법
   - BMI 판정: 대한비만학회 2022 기준(아시아-태평양)
   ============================================================ */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, num(v))); }

  var ACTIVITY = [
    { key: 'sedentary', factor: 1.2, label: '거의 움직이지 않음', desc: '사무직·재택, 운동 없음' },
    { key: 'light', factor: 1.375, label: '가벼운 활동', desc: '주 1~3회 운동' },
    { key: 'moderate', factor: 1.55, label: '보통 활동', desc: '주 3~5회 운동' },
    { key: 'active', factor: 1.725, label: '활발한 활동', desc: '주 6~7회 운동' },
    { key: 'veryActive', factor: 1.9, label: '매우 활발', desc: '하루 2회 훈련·육체노동' }
  ];

  function activityFactor(key) {
    for (var i = 0; i < ACTIVITY.length; i++) if (ACTIVITY[i].key === key) return ACTIVITY[i].factor;
    return 1.375;
  }

  /** Mifflin-St Jeor (가장 널리 쓰이는 표준식) */
  function bmrMifflin(o) {
    var w = num(o.weightKg), h = num(o.heightCm), a = num(o.age);
    var base = 10 * w + 6.25 * h - 5 * a;
    return o.sex === 'male' ? base + 5 : base - 161;
  }
  /** Harris-Benedict 개정식 (1984) */
  function bmrHarris(o) {
    var w = num(o.weightKg), h = num(o.heightCm), a = num(o.age);
    if (o.sex === 'male') return 88.362 + 13.397 * w + 4.799 * h - 5.677 * a;
    return 447.593 + 9.247 * w + 3.098 * h - 4.330 * a;
  }
  /** Katch-McArdle (제지방량 기반) */
  function bmrKatch(o) {
    var w = num(o.weightKg), bf = clamp(o.bodyFatPct, 0, 70);
    var lbm = w * (1 - bf / 100);
    return 370 + 21.6 * lbm;
  }

  function tdee(bmr, activityKey) {
    return num(bmr) * activityFactor(activityKey);
  }

  function bmi(weightKg, heightCm) {
    var h = num(heightCm) / 100;
    if (h <= 0) return 0;
    return num(weightKg) / (h * h);
  }

  /** 대한비만학회 기준 */
  function bmiCategory(value) {
    var b = num(value);
    if (b <= 0) return { key: 'na', label: '—', cls: 'badge--muted' };
    if (b < 18.5) return { key: 'under', label: '저체중', cls: 'badge--warn' };
    if (b < 23) return { key: 'normal', label: '정상', cls: 'badge--good' };
    if (b < 25) return { key: 'over', label: '과체중', cls: 'badge--warn' };
    if (b < 30) return { key: 'obese1', label: '1단계 비만', cls: 'badge--bad' };
    if (b < 35) return { key: 'obese2', label: '2단계 비만', cls: 'badge--bad' };
    return { key: 'obese3', label: '3단계 비만(고도)', cls: 'badge--bad' };
  }

  /** Deurenberg BMI 기반 체지방률 추정 */
  function bodyFatDeurenberg(o) {
    var b = num(o.bmi);
    var sexFactor = o.sex === 'male' ? 1 : 0;
    return 1.20 * b + 0.23 * num(o.age) - 10.8 * sexFactor - 5.4;
  }

  /** US Navy 둘레법 (cm) — 측정값이 부족하면 null */
  function bodyFatNavy(o) {
    var height = num(o.heightCm), neck = num(o.neckCm), waist = num(o.waistCm), hip = num(o.hipCm);
    if (height <= 0 || neck <= 0 || waist <= 0) return null;
    var v;
    if (o.sex === 'male') {
      if (waist - neck <= 0) return null;
      v = 495 / (1.0324 - 0.19077 * Math.log(waist - neck) / Math.LN10 + 0.15456 * Math.log(height) / Math.LN10) - 450;
    } else {
      if (!hip || waist + hip - neck <= 0) return null;
      v = 495 / (1.29579 - 0.35004 * Math.log(waist + hip - neck) / Math.LN10 + 0.22100 * Math.log(height) / Math.LN10) - 450;
    }
    if (!isFinite(v)) return null;
    return clamp(v, 2, 70);
  }

  function leanMass(weightKg, bodyFatPct) {
    return num(weightKg) * (1 - clamp(bodyFatPct, 0, 70) / 100);
  }

  /** 정규화 FFMI (175cm 기준 보정) */
  function ffmi(leanKg, heightCm) {
    var h = num(heightCm) / 100;
    if (h <= 0) return 0;
    return num(leanKg) / (h * h) + 6.1 * (1.8 - h);
  }

  /** 목표 체지방률에 맞는 체중 */
  function targetWeight(o) {
    var lean = leanMass(o.weightKg, o.bodyFatPct);
    var target = clamp(o.targetBodyFatPct, 3, 60);
    if (target >= 100) return 0;
    return lean / (1 - target / 100);
  }

  /** 정상 BMI(18.5~22.9) 체중 범위 */
  function normalWeightRange(heightCm) {
    var h = num(heightCm) / 100;
    return { min: 18.5 * h * h, max: 22.9 * h * h };
  }

  /**
   * 목표 칼로리
   * 감량·증량 속도(kg/주)를 7700kcal/kg로 환산해 하루 칼로리에 반영
   */
  function targetCalories(o) {
    var t = num(o.tdee);
    var rate = Math.abs(num(o.rateKgPerWeek));
    var goal = o.goal || 'maintain';
    var floor = o.sex === 'male' ? 1500 : 1200;
    var delta = rate * 7700 / 7;
    var value, capped = false;
    if (goal === 'lose') {
      value = t - delta;
      if (value < floor) { value = floor; capped = true; }
    } else if (goal === 'gain') {
      value = t + delta;
    } else {
      value = t;
    }
    return { kcal: value, delta: value - t, capped: capped, floor: floor };
  }

  /** 탄단지 배분 */
  function macros(o) {
    var kcal = Math.max(0, num(o.kcal));
    var weight = Math.max(0, num(o.weightKg));
    var proteinPerKg = num(o.proteinPerKg) || 1.6;
    var fatPct = clamp(o.fatPct, 10, 50);

    var proteinG = weight * proteinPerKg;
    var proteinKcal = proteinG * 4;
    var fatKcal = kcal * fatPct / 100;
    var fatG = fatKcal / 9;
    var carbKcal = Math.max(0, kcal - proteinKcal - fatKcal);
    var carbG = carbKcal / 4;

    var sumKcal = proteinKcal + fatKcal + carbKcal;
    return {
      proteinG: proteinG,
      fatG: fatG,
      carbG: carbG,
      proteinKcal: proteinKcal,
      fatKcal: fatKcal,
      carbKcal: carbKcal,
      proteinPct: sumKcal ? proteinKcal / sumKcal * 100 : 0,
      fatPct: sumKcal ? fatKcal / sumKcal * 100 : 0,
      carbPct: sumKcal ? carbKcal / sumKcal * 100 : 0,
      perMeal: { proteinG: proteinG / 3, fatG: fatG / 3, carbG: carbG / 3 },
      proteinPerKg: proteinPerKg
    };
  }

  /** 체중 변화 예상 기간(주) */
  function weeksFor(deltaKg, rateKgPerWeek) {
    var r = Math.abs(num(rateKgPerWeek));
    if (r <= 0) return 0;
    return Math.abs(num(deltaKg)) / r;
  }

  /** 계산 전체 묶음 */
  function analyze(o) {
    o = o || {};
    var sex = o.sex === 'male' ? 'male' : 'female';
    var weight = Math.max(1, num(o.weightKg));
    var height = Math.max(50, num(o.heightCm));
    var age = clamp(o.age, 10, 100);
    var activity = o.activity || 'light';
    var bmiValue = bmi(weight, height);

    var bmrM = bmrMifflin({ sex: sex, weightKg: weight, heightCm: height, age: age });
    var bmrH = bmrHarris({ sex: sex, weightKg: weight, heightCm: height, age: age });

    var deurenberg = bodyFatDeurenberg({ bmi: bmiValue, age: age, sex: sex });
    var navy = bodyFatNavy({
      sex: sex, heightCm: height, neckCm: o.neckCm, waistCm: o.waistCm, hipCm: o.hipCm
    });
    var inputBf = num(o.bodyFatPct);
    var bodyFat = inputBf > 0 ? clamp(inputBf, 2, 70) : (navy != null ? navy : clamp(deurenberg, 2, 70));
    var bfSource = inputBf > 0 ? '직접 입력' : (navy != null ? 'US Navy 둘레법' : 'BMI 추정(Deurenberg)');

    var bmrK = bmrKatch({ weightKg: weight, bodyFatPct: bodyFat });
    var bmrUsed = o.formula === 'harris' ? bmrH : (o.formula === 'katch' ? bmrK : bmrM);
    var tdeeValue = tdee(bmrUsed, activity);
    var lean = leanMass(weight, bodyFat);

    var goal = o.goal || 'maintain';
    var rate = o.rateKgPerWeek != null ? num(o.rateKgPerWeek) : (goal === 'gain' ? 0.25 : 0.5);
    var target = targetCalories({ tdee: tdeeValue, goal: goal, rateKgPerWeek: rate, sex: sex });
    var macro = macros({
      kcal: target.kcal, weightKg: weight,
      proteinPerKg: o.proteinPerKg != null ? num(o.proteinPerKg) : 1.6,
      fatPct: o.fatPct != null ? num(o.fatPct) : 25
    });

    var targetBf = clamp(o.targetBodyFatPct || (sex === 'male' ? 15 : 23), 3, 60);
    var tw = targetWeight({ weightKg: weight, bodyFatPct: bodyFat, targetBodyFatPct: targetBf });

    var activityTable = ACTIVITY.map(function (a) {
      return { key: a.key, label: a.label, desc: a.desc, factor: a.factor, tdee: bmrUsed * a.factor };
    });

    return {
      sex: sex,
      bmi: bmiValue,
      bmiCategory: bmiCategory(bmiValue),
      bmr: { mifflin: bmrM, harris: bmrH, katch: bmrK, used: bmrUsed },
      tdee: tdeeValue,
      activityTable: activityTable,
      activityFactor: activityFactor(activity),
      bodyFat: bodyFat,
      bodyFatSource: bfSource,
      bodyFatDeurenberg: deurenberg,
      bodyFatNavy: navy,
      leanMass: lean,
      fatMass: weight - lean,
      ffmi: ffmi(lean, height),
      goal: goal,
      rateKgPerWeek: rate,
      target: target,
      macros: macro,
      targetWeight: tw,
      targetBodyFatPct: targetBf,
      weightDelta: tw - weight,
      weeks: weeksFor(tw - weight, rate),
      normalWeight: normalWeightRange(height)
    };
  }

  var HealthCalc = {
    ACTIVITY: ACTIVITY,
    activityFactor: activityFactor,
    bmrMifflin: bmrMifflin,
    bmrHarris: bmrHarris,
    bmrKatch: bmrKatch,
    tdee: tdee,
    bmi: bmi,
    bmiCategory: bmiCategory,
    bodyFatDeurenberg: bodyFatDeurenberg,
    bodyFatNavy: bodyFatNavy,
    leanMass: leanMass,
    ffmi: ffmi,
    targetWeight: targetWeight,
    normalWeightRange: normalWeightRange,
    targetCalories: targetCalories,
    macros: macros,
    weeksFor: weeksFor,
    analyze: analyze
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = HealthCalc;
  global.HealthCalc = HealthCalc;
})(typeof window !== 'undefined' ? window : this);
