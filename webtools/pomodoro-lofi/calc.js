/* ============================================================
   pomodoro-lofi/calc.js — 뽀모도로 타이머 상태 기계 (순수 함수, DOM·오디오 없음)
   · 집중/짧은 휴식/긴 휴식 주기, 자동 시작, 건너뛰기, 초기화
   · tick(state, 초)는 상태를 바꾸지 않고 새 상태 + 이벤트 배열을 돌려준다
   ============================================================ */
(function (global) {
  'use strict';

  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : d;
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  var DEFAULTS = { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4, autoStart: false };

  function config(o) {
    o = o || {};
    return {
      focusMin: clamp(num(o.focusMin, DEFAULTS.focusMin), 1, 180),
      shortMin: clamp(num(o.shortMin, DEFAULTS.shortMin), 1, 60),
      longMin: clamp(num(o.longMin, DEFAULTS.longMin), 1, 120),
      longEvery: Math.round(clamp(num(o.longEvery, DEFAULTS.longEvery), 2, 12)),
      autoStart: o.autoStart === true
    };
  }

  function durationOf(cfg, phase) {
    if (phase === 'short') return Math.round(cfg.shortMin * 60);
    if (phase === 'long') return Math.round(cfg.longMin * 60);
    return Math.round(cfg.focusMin * 60);
  }

  function createTimer(o) {
    var cfg = config(o);
    return {
      cfg: cfg,
      phase: 'focus',
      remaining: durationOf(cfg, 'focus'),
      running: false,
      focusDone: 0,      /* 완료한 집중 세션 수 */
      breakDone: 0,      /* 완료한 휴식 수 */
      totalFocusSec: 0,  /* 누적 집중 초 */
      totalBreakSec: 0,
      startedAt: null    /* 앱이 채우는 값(테스트에서는 null) */
    };
  }

  function clone(s) {
    var c = {};
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) c[k] = s[k];
    return c;
  }

  function start(s) {
    if (s.running) return clone(s);
    var n = clone(s);
    n.running = true;
    return n;
  }

  function pause(s) {
    var n = clone(s);
    n.running = false;
    return n;
  }

  function toggle(s) { return s.running ? pause(s) : start(s); }

  function reset(s) {
    var n = clone(s);
    n.running = false;
    n.remaining = durationOf(n.cfg, n.phase);
    return n;
  }

  function resetAll(s) {
    var n = createTimer(normalizeCfg(s.cfg));
    n.cfg.autoStart = s.cfg.autoStart;
    return n;
  }

  function normalizeCfg(cfg) {
    return {
      focusMin: cfg.focusMin, shortMin: cfg.shortMin, longMin: cfg.longMin,
      longEvery: cfg.longEvery, autoStart: cfg.autoStart
    };
  }

  /** 다음 단계로 이동 (내부용) — 이벤트를 events에 쌓는다 */
  function advance(s, events) {
    var n = clone(s);
    var ended = n.phase;
    if (ended === 'focus') {
      n.focusDone += 1;
      var isLong = n.focusDone % n.cfg.longEvery === 0;
      n.phase = isLong ? 'long' : 'short';
      events.push({ type: 'phase-end', phase: ended, next: n.phase, isLong: isLong, focusDone: n.focusDone });
    } else {
      n.breakDone += 1;
      n.phase = 'focus';
      events.push({ type: 'phase-end', phase: ended, next: 'focus', focusDone: n.focusDone });
    }
    n.remaining = durationOf(n.cfg, n.phase);
    n.running = n.cfg.autoStart ? true : false;
    return n;
  }

  /** 건너뛰기 — 남은 시간을 버리고 다음 단계로 */
  function skip(s) {
    var events = [];
    var n = advance(clone(s), events);
    n.startedAt = null;
    return { state: n, events: events };
  }

  /**
   * 시간 경과
   * @returns {{state:object, events:Array}} events: [{type:'phase-end', phase, next, ...}]
   */
  function tick(s, seconds) {
    var n = clone(s);
    var events = [];
    var left = Math.max(0, Math.floor(num(seconds, 0)));
    if (!n.running || left === 0) return { state: n, events: events };

    var guard = 0;
    while (left > 0 && guard < 10000) {
      guard++;
      var step = Math.min(left, n.remaining);
      n.remaining -= step;
      if (n.phase === 'focus') n.totalFocusSec += step;
      else n.totalBreakSec += step;
      left -= step;
      if (n.remaining <= 0) {
        n = advance(n, events);
        if (!n.running) break;   /* autoStart=false면 단계 종료와 함께 멈춤 */
      }
    }
    return { state: n, events: events };
  }

  function formatTime(sec) {
    var s = Math.max(0, Math.floor(num(sec, 0)));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function phaseLabel(phase) {
    return phase === 'short' ? '짧은 휴식' : (phase === 'long' ? '긴 휴식' : '집중');
  }

  function progress(s) {
    var total = durationOf(s.cfg, s.phase);
    if (total <= 0) return 0;
    return clamp(1 - s.remaining / total, 0, 1);
  }

  /** 오늘 날짜 키(로컬) — 통계 저장 키로 쓴다 */
  function dayKey(date) {
    var d = date instanceof Date ? date : new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /** 집중 시간(초) → "1시간 20분" */
  function humanDuration(sec) {
    var s = Math.max(0, Math.floor(num(sec, 0)));
    var h = Math.floor(s / 3600);
    var m = Math.round((s % 3600) / 60);
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }

  global.PomodoroCalc = {
    DEFAULTS: DEFAULTS,
    config: config,
    durationOf: durationOf,
    createTimer: createTimer,
    start: start,
    pause: pause,
    toggle: toggle,
    reset: reset,
    resetAll: resetAll,
    skip: skip,
    tick: tick,
    formatTime: formatTime,
    phaseLabel: phaseLabel,
    progress: progress,
    dayKey: dayKey,
    humanDuration: humanDuration
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
