/* ============================================================
   pomodoro-lofi/app.js — 타이머 화면 + Web Audio 앰비언트 (계산은 calc.js)
   · 오디오는 전부 브라우저에서 생성(노이즈·오실레이터)하므로 음원 파일·저작권 이슈 없음
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var STORE_KEY = 'pomodoro-lofi:v1';
  var P = global.PomodoroCalc;

  var state = P ? P.createTimer({ focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4 }) : null;
  var stats = { date: '', sessions: 0, focusSec: 0, totalSessions: 0, totalFocusSec: 0 };
  var timerId = null;
  var lastTick = 0;

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }
  function checked(id) { var e = $(id); return !!(e && e.checked); }
  function setText(id, t) { var e = $(id); if (e) e.textContent = t; }
  function setHtml(id, h) { var e = $(id); if (e) e.innerHTML = h; }

  /* ------------------------------------------------ 앰비언트 오디오 */
  var Audio = {
    ctx: null,
    master: null,
    nodes: [],
    playing: false,
    preset: 'rain',

    ensure: function () {
      if (this.ctx) return this.ctx;
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.4;
      this.master.connect(this.ctx.destination);
      return this.ctx;
    },

    noise: function (kind) {
      var ctx = this.ctx;
      var seconds = 4;
      var len = Math.floor(ctx.sampleRate * seconds);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        if (kind === 'brown') {
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.2;
        } else if (kind === 'pink') {
          last = 0.98 * last + 0.02 * white;
          data[i] = (white * 0.35 + last * 2.2);
        } else {
          data[i] = white * 0.6;
        }
      }
      return buf;
    },

    loopNoise: function (kind, filterType, freq, q, gainValue) {
      var ctx = this.ctx;
      var src = ctx.createBufferSource();
      src.buffer = this.noise(kind);
      src.loop = true;
      var filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      if (q) filter.Q.value = q;
      var gain = ctx.createGain();
      gain.gain.value = gainValue;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
      this.nodes.push(src, filter, gain);
      return { src: src, filter: filter, gain: gain };
    },

    buildRain: function () {
      var rain = this.loopNoise('white', 'bandpass', 1400, 0.7, 0.55);
      var rumble = this.loopNoise('brown', 'lowpass', 320, 0.5, 0.5);
      /* 빗줄기 느낌: 필터 주파수를 아주 느리게 흔든다 */
      var ctx = this.ctx;
      var lfo = ctx.createOscillator();
      var lfoGain = ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(rain.filter.frequency);
      lfo.start();
      this.nodes.push(lfo, lfoGain, rumble.gain);
    },

    buildCafe: function () {
      this.loopNoise('brown', 'lowpass', 620, 0.6, 0.7);
      this.loopNoise('pink', 'bandpass', 900, 0.5, 0.18);
    },

    buildNight: function () {
      var ctx = this.ctx;
      var pad = ctx.createGain();
      pad.gain.value = 0.16;
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      pad.connect(filter);
      filter.connect(this.master);
      var freqs = [110, 164.81, 196, 246.94];
      for (var i = 0; i < freqs.length; i++) {
        var osc = ctx.createOscillator();
        osc.type = i % 2 ? 'triangle' : 'sine';
        osc.frequency.value = freqs[i];
        osc.detune.value = (i - 1.5) * 6;
        var g = ctx.createGain();
        g.gain.value = 0.22;
        osc.connect(g);
        g.connect(pad);
        osc.start();
        this.nodes.push(osc, g);
      }
      var lfo = ctx.createOscillator();
      var lfoGain = ctx.createGain();
      lfo.frequency.value = 0.06;
      lfoGain.gain.value = 320;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.nodes.push(lfo, lfoGain, pad, filter);
      this.loopNoise('brown', 'lowpass', 420, 0.4, 0.25);
    },

    start: function (preset) {
      if (!this.ensure()) return false;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.stop();
      this.preset = preset || 'rain';
      if (this.preset === 'cafe') this.buildCafe();
      else if (this.preset === 'night') this.buildNight();
      else this.buildRain();
      this.playing = true;
      return true;
    },

    stop: function () {
      for (var i = 0; i < this.nodes.length; i++) {
        var n = this.nodes[i];
        try { if (n.stop) n.stop(0); } catch (e) { /* 이미 정지 */ }
        try { n.disconnect(); } catch (e2) { /* 무시 */ }
      }
      this.nodes = [];
      this.playing = false;
    },

    setVolume: function (v) {
      if (this.master) this.master.gain.value = Math.max(0, Math.min(1, v));
    },

    chime: function (up) {
      if (!this.ensure()) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      var ctx = this.ctx;
      var now = ctx.currentTime;
      var notes = up ? [660, 880, 1320] : [880, 660, 440];
      for (var i = 0; i < notes.length; i++) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = notes[i];
        g.gain.setValueAtTime(0.0001, now + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.5);
        osc.connect(g);
        g.connect(this.master || ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.55);
      }
    }
  };

  /* ------------------------------------------------ 저장(통계) */
  function loadStats() {
    var today = P.dayKey();
    var raw = null;
    try { raw = global.localStorage ? global.localStorage.getItem(STORE_KEY) : null; } catch (e) { raw = null; }
    var o = null;
    if (raw) { try { o = JSON.parse(raw); } catch (e2) { o = null; } }
    if (!o || typeof o !== 'object') o = {};
    var s = {
      date: o.date || today,
      sessions: Number(o.sessions) || 0,
      focusSec: Number(o.focusSec) || 0,
      totalSessions: Number(o.totalSessions) || 0,
      totalFocusSec: Number(o.totalFocusSec) || 0
    };
    if (s.date !== today) { s.date = today; s.sessions = 0; s.focusSec = 0; }
    return s;
  }

  function saveStats() {
    try { if (global.localStorage) global.localStorage.setItem(STORE_KEY, JSON.stringify(stats)); } catch (e) { /* 저장 불가 */ }
  }

  function renderStats() {
    setText('stat-sessions', String(stats.sessions));
    setText('stat-focus', P.humanDuration(stats.focusSec));
    setText('stat-total-sessions', String(stats.totalSessions));
    setText('stat-total-focus', P.humanDuration(stats.totalFocusSec));
  }

  /* ------------------------------------------------ 화면 */
  var RING_LEN = 2 * Math.PI * 54;

  function renderTimer() {
    if (!state) return;
    setText('timer-time', P.formatTime(state.remaining));
    setText('timer-phase', P.phaseLabel(state.phase).toUpperCase());
    setText('timer-sub', '집중 ' + state.focusDone + '회 완료 · 긴 휴식은 ' +
      state.cfg.longEvery + '회마다');
    var ring = $('ring-progress');
    if (ring) {
      ring.setAttribute('stroke-dasharray', RING_LEN.toFixed(2));
      ring.setAttribute('stroke-dashoffset', (RING_LEN * (1 - P.progress(state))).toFixed(2));
    }
    var main = $('btn-toggle');
    if (main) main.textContent = state.running ? '일시정지' : (state.remaining < P.durationOf(state.cfg, state.phase) ? '계속' : '시작');
    var badge = $('timer-badge');
    if (badge) {
      badge.textContent = state.phase === 'focus' ? '집중 중' : '휴식';
      badge.className = 'badge ' + (state.phase === 'focus' ? 'badge--accent' : 'badge--good');
    }
    try { document.title = P.formatTime(state.remaining) + ' · ' + P.phaseLabel(state.phase) + ' | Seoul Lofi Room 뽀모도로'; } catch (e) { /* 무시 */ }
  }

  function runTimerLoop() {
    if (timerId) return;
    lastTick = Date.now();
    timerId = global.setInterval(function () {
      var now = Date.now();
      var delta = Math.floor((now - lastTick) / 1000);
      if (delta <= 0) return;
      lastTick += delta * 1000;
      var before = state;
      var r = P.tick(state, delta);
      state = r.state;
      if (r.events.length) {
        for (var i = 0; i < r.events.length; i++) onPhaseEnd(r.events[i]);
      }
      /* 집중 시간 누적 */
      var focused = state.totalFocusSec - before.totalFocusSec;
      if (focused > 0) {
        stats.focusSec += focused;
        stats.totalFocusSec += focused;
        saveStats();
      }
      renderTimer();
      renderStats();
      if (!state.running && timerId && state.remaining === P.durationOf(state.cfg, state.phase)) {
        /* 단계 종료 후 멈춘 상태 — 인터벌은 유지해도 비용이 작다 */
      }
    }, 250);
  }

  function onPhaseEnd(ev) {
    if (ev.phase === 'focus') {
      stats.sessions += 1;
      stats.totalSessions += 1;
      saveStats();
      notify('집중 완료', ev.next === 'long' ? '긴 휴식 시간입니다. 일어나서 스트레칭하세요.' : '짧은 휴식 시간입니다. 물 한 잔 어떠세요?');
      Audio.chime(true);
    } else {
      notify('휴식 끝', '다시 집중할 시간입니다.');
      Audio.chime(false);
    }
    renderStats();
  }

  function notify(title, body) {
    try {
      if (global.Notification && global.Notification.permission === 'granted') {
        new global.Notification(title, { body: body, tag: 'pomodoro-lofi' });
      }
    } catch (e) { /* 미지원 */ }
  }

  function requestNotifyPermission() {
    try {
      if (global.Notification && global.Notification.permission === 'default') {
        global.Notification.requestPermission();
      }
    } catch (e) { /* 미지원 */ }
  }

  function readSettings() {
    return {
      focusMin: Number(val('set-focus')) || 25,
      shortMin: Number(val('set-short')) || 5,
      longMin: Number(val('set-long')) || 15,
      longEvery: Number(val('set-cycle')) || 4,
      autoStart: checked('set-auto')
    };
  }

  function applySettings() {
    var cfg = P.config(readSettings());
    state = P.createTimer(cfg);
    if (!state.running && timerId) { /* 인터벌은 그대로 */ }
    renderTimer();
  }

  /* ------------------------------------------------ 광고 */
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

  function bind() {
    var toggle = $('btn-toggle');
    if (toggle) toggle.addEventListener('click', function () {
      requestNotifyPermission();
      if (!Audio.ensure()) { /* 오디오 미지원 브라우저 */ }
      state = P.toggle(state);
      if (state.running) { runTimerLoop(); if (!Audio.playing) { Audio.start(Audio.preset); syncAmbientButtons(); } }
      renderTimer();
    });

    var skip = $('btn-skip');
    if (skip) skip.addEventListener('click', function () {
      var r = P.skip(state);
      state = r.state;
      onPhaseEnd(r.events[0]);
      renderTimer();
    });

    var reset = $('btn-reset');
    if (reset) reset.addEventListener('click', function () {
      state = P.reset(state);
      renderTimer();
    });

    var resetAll = $('btn-reset-all');
    if (resetAll) resetAll.addEventListener('click', function () {
      state = P.resetAll(state);
      stats = { date: P.dayKey(), sessions: 0, focusSec: 0, totalSessions: stats.totalSessions, totalFocusSec: stats.totalFocusSec };
      saveStats();
      renderTimer();
      renderStats();
    });

    ['set-focus', 'set-short', 'set-long', 'set-cycle'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('change', applySettings);
    });
    var auto = $('set-auto');
    if (auto) auto.addEventListener('change', function () {
      var cfg = P.config(readSettings());
      state = P.createTimer(cfg);
      renderTimer();
    });

    var chips = document.querySelectorAll('[data-preset]');
    for (var i = 0; i < chips.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var preset = btn.getAttribute('data-preset');
          if (Audio.playing && Audio.preset === preset) {
            Audio.stop();
          } else {
            Audio.start(preset);
          }
          syncAmbientButtons();
        });
      })(chips[i]);
    }

    var vol = $('audio-volume');
    if (vol) vol.addEventListener('input', function () { Audio.setVolume(Number(vol.value) / 100); });

    var offBtn = $('btn-audio-off');
    if (offBtn) offBtn.addEventListener('click', function () { Audio.stop(); syncAmbientButtons(); });

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (ev.code === 'Space') { ev.preventDefault(); if (toggle) toggle.click(); }
      else if (ev.key === 'r' || ev.key === 'R') { if (reset) reset.click(); }
      else if (ev.key === 's' || ev.key === 'S') { if (skip) skip.click(); }
    });
  }

  function syncAmbientButtons() {
    var chips = document.querySelectorAll('[data-preset]');
    for (var i = 0; i < chips.length; i++) {
      var on = Audio.playing && chips[i].getAttribute('data-preset') === Audio.preset;
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      chips[i].className = 'chip' + (on ? ' chip--on' : '');
    }
    setText('audio-state', Audio.playing ? '재생 중 · ' + presetLabel(Audio.preset) : '꺼짐');
  }

  function presetLabel(key) {
    return key === 'cafe' ? '카페 소음' : (key === 'night' ? '밤의 패드' : '비 오는 창가');
  }

  function init() {
    if (!P) return;
    initAds();
    stats = loadStats();
    state = P.createTimer(readSettings());
    bind();
    renderTimer();
    renderStats();
    syncAmbientButtons();
    var vol = $('audio-volume');
    if (vol) Audio.setVolume(Number(vol.value) / 100);
  }

  global.PomodoroApp = {
    getState: function () { return state; },
    tick: function (n) { var r = P.tick(state, n); state = r.state; renderTimer(); return r; },
    audio: Audio
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : this);
