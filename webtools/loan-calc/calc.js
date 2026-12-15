/* ============================================================
   loan-calc/calc.js — 대출 상환 계산 엔진 (DOM 없음, 순수 함수)
   - 원리금균등 / 원금균등 / 만기일시 상환 스케줄
   - 거치기간(이자만 납부) 지원
   - 중도상환수수료·절감 이자
   - 금리 민감도
   ============================================================ */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  /** 원리금균등 월 상환액 */
  function annuityPayment(principal, ratePct, months) {
    var P = Math.max(0, num(principal));
    var n = Math.max(1, Math.round(num(months)));
    var r = Math.max(0, num(ratePct)) / 1200;
    if (r === 0) return P / n;
    var f = Math.pow(1 + r, n);
    return (P * r * f) / (f - 1);
  }

  var TYPES = [
    { key: 'annuity', label: '원리금균등', short: '원리금균등' },
    { key: 'equalPrincipal', label: '원금균등', short: '원금균등' },
    { key: 'bullet', label: '만기일시', short: '만기일시' }
  ];

  /**
   * 상환 스케줄
   * @param {{principal:number, ratePct:number, months:number, type:string, graceMonths:number}} o
   */
  function schedule(o) {
    o = o || {};
    var P = Math.max(0, num(o.principal));
    var rate = Math.max(0, num(o.ratePct));
    var months = Math.max(1, Math.round(num(o.months)));
    var type = o.type || 'annuity';
    var grace = Math.min(Math.max(0, Math.round(num(o.graceMonths))), months - 1);
    var r = rate / 1200;
    var payMonths = months - grace;

    var annuity = type === 'annuity' ? annuityPayment(P, rate, payMonths) : 0;
    var eqPrincipal = type === 'equalPrincipal' ? P / payMonths : 0;

    var rows = [];
    var balance = P;
    var totalInterest = 0;
    var totalPayment = 0;
    var peakPayment = 0;

    for (var m = 1; m <= months; m++) {
      var interest = balance * r;
      var princ = 0;
      if (m <= grace) {
        princ = 0;
      } else if (type === 'bullet') {
        princ = m === months ? balance : 0;
      } else if (type === 'equalPrincipal') {
        princ = m === months ? balance : eqPrincipal;
      } else {
        princ = m === months ? balance : annuity - interest;
        if (princ < 0) princ = 0;
        if (princ > balance) princ = balance;
      }
      var payment = interest + princ;
      balance = Math.max(0, balance - princ);
      rows.push({ n: m, payment: payment, principal: princ, interest: interest, balance: balance });
      totalInterest += interest;
      totalPayment += payment;
      if (payment > peakPayment) peakPayment = payment;
    }

    return {
      type: type,
      months: months,
      graceMonths: grace,
      principal: P,
      ratePct: rate,
      rows: rows,
      totalPayment: totalPayment,
      totalInterest: totalInterest,
      firstPayment: rows.length ? rows[0].payment : 0,
      lastPayment: rows.length ? rows[rows.length - 1].payment : 0,
      monthlyAvg: totalPayment / months,
      peakPayment: peakPayment,
      interestRatio: totalPayment > 0 ? totalInterest / totalPayment : 0
    };
  }

  /** 세 가지 상환방식 비교 */
  function compare(o) {
    o = o || {};
    return TYPES.map(function (t) {
      var s = schedule({
        principal: o.principal, ratePct: o.ratePct, months: o.months,
        graceMonths: o.graceMonths, type: t.key
      });
      return {
        type: t.key,
        label: t.label,
        firstPayment: s.firstPayment,
        lastPayment: s.lastPayment,
        peakPayment: s.peakPayment,
        totalPayment: s.totalPayment,
        totalInterest: s.totalInterest,
        interestRatio: s.interestRatio
      };
    });
  }

  /** 연도별 요약 (1년=12회차) */
  function yearly(rows) {
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var y = Math.floor(i / 12);
      if (!out[y]) out[y] = { year: y + 1, payment: 0, principal: 0, interest: 0, balance: 0 };
      out[y].payment += rows[i].payment;
      out[y].principal += rows[i].principal;
      out[y].interest += rows[i].interest;
      out[y].balance = rows[i].balance;
    }
    return out;
  }

  /** 남은 잔액 (elapsed개월 납부 후) */
  function balanceAfter(rows, elapsed) {
    var e = Math.round(num(elapsed));
    if (e <= 0) return rows.length ? rows[0].principal + rows[0].balance : 0;
    if (e >= rows.length) return 0;
    return rows[e - 1].balance;
  }

  /**
   * 중도상환수수료와 절감 이자
   * 수수료 = 중도상환금액 × 수수료율 × (남은 기간 / 전체 기간), 면제기간 경과 시 0
   */
  function earlyRepayment(o) {
    o = o || {};
    var months = Math.max(1, Math.round(num(o.months)));
    var elapsed = Math.min(Math.max(0, Math.round(num(o.elapsedMonths))), months);
    var feeRate = Math.max(0, num(o.feeRatePct));
    var exempt = Math.max(0, Math.round(num(o.exemptMonths)));

    var before = schedule(o);
    var balance = balanceAfter(before.rows, elapsed);
    var prepay = Math.min(Math.max(0, num(o.prepayAmount)), balance);

    var remainRows = before.rows.slice(elapsed);
    var interestBefore = remainRows.reduce(function (a, r) { return a + r.interest; }, 0);
    var paymentBefore = remainRows.length ? remainRows[0].payment : 0;

    var remainMonths = months - elapsed;
    var after = schedule({
      principal: balance - prepay,
      ratePct: o.ratePct,
      months: remainMonths,
      type: o.type || 'annuity',
      graceMonths: 0
    });
    var interestAfter = after.totalInterest;
    if (remainMonths <= 0) interestAfter = 0;
    var paymentAfter = remainMonths > 0 ? after.firstPayment : 0;

    var fee = 0;
    if (prepay > 0 && elapsed < exempt) {
      fee = prepay * (feeRate / 100) * ((months - elapsed) / months);
    }
    var interestSaved = Math.max(0, interestBefore - interestAfter);

    // 수수료를 이자 절감으로 회수하는 데 걸리는 개월(월 납입 감소분 기준)
    var monthlySaving = Math.max(0, paymentBefore - paymentAfter);
    var breakEvenMonths = monthlySaving > 0 ? Math.ceil(fee / monthlySaving) : 0;

    return {
      elapsedMonths: elapsed,
      balance: balance,
      prepayAmount: prepay,
      remainingMonths: remainMonths,
      interestBefore: interestBefore,
      interestAfter: interestAfter,
      interestSaved: interestSaved,
      feeRatePct: feeRate,
      fee: fee,
      netBenefit: interestSaved - fee,
      paymentBefore: paymentBefore,
      paymentAfter: paymentAfter,
      monthlySaving: monthlySaving,
      breakEvenMonths: breakEvenMonths,
      exemptApplied: elapsed >= exempt
    };
  }

  /** 금리 민감도: 기준 금리 ±1%p */
  function sensitivity(o) {
    o = o || {};
    var base = Math.max(0, num(o.ratePct));
    var offsets = [-1, -0.5, 0, 0.5, 1];
    return offsets.map(function (d) {
      var rate = Math.max(0, Math.round((base + d) * 100) / 100);
      var s = schedule({
        principal: o.principal, ratePct: rate, months: o.months,
        type: o.type || 'annuity', graceMonths: o.graceMonths
      });
      return {
        ratePct: rate,
        delta: d,
        firstPayment: s.firstPayment,
        totalInterest: s.totalInterest,
        totalPayment: s.totalPayment
      };
    });
  }

  /** 스케줄 CSV (엑셀에서 바로 열리도록 BOM은 호출부에서 붙임) */
  function toCsv(rows) {
    var lines = ['회차,상환액,원금,이자,잔액'];
    rows.forEach(function (r) {
      lines.push([r.n, Math.round(r.payment), Math.round(r.principal), Math.round(r.interest), Math.round(r.balance)].join(','));
    });
    return lines.join('\n');
  }

  var LoanCalc = {
    TYPES: TYPES,
    annuityPayment: annuityPayment,
    schedule: schedule,
    compare: compare,
    yearly: yearly,
    balanceAfter: balanceAfter,
    earlyRepayment: earlyRepayment,
    sensitivity: sensitivity,
    toCsv: toCsv
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = LoanCalc;
  global.LoanCalc = LoanCalc;
})(typeof window !== 'undefined' ? window : this);
