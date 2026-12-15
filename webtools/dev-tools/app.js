/* 개발자 로컬 툴 — UI 배선 (모든 변환은 calc.js, 서버 전송 없음) */
(function () {
  'use strict';
  var D = window.DevCalc;
  var T = window.Tools;
  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE_JSON = JSON.stringify({
    orderId: 1024,
    customer: { id: 'C-77', name: 'Kim', vip: true },
    items: [
      { sku: 'A-100', qty: 2, price: 12900, tags: ['sale', 'new'] }
    ],
    orderedAt: '2026-12-15T10:30:00+09:00',
    memo: null,
    total: 25800.5
  }, null, 2);

  var SAMPLE_JAVA = 'public record Member(\n' +
    '    long id,\n' +
    '    String name,\n' +
    '    String email,\n' +
    '    boolean active,\n' +
    '    java.time.LocalDateTime joinedAt,\n' +
    '    java.util.List<Order> orders\n' +
    ') {}';

  var SAMPLE_SQL = 'SELECT o.id, o.status, u.name\n' +
    '  FROM orders o\n' +
    '  JOIN users u ON u.id = o.user_id\n' +
    ' WHERE o.user_id = :userId\n' +
    '   AND o.status = ?\n' +
    '   AND o.created_at >= :from';

  var SAMPLE_PARAMS = 'userId=42\nPAID\nfrom=2026-12-01';

  var SAMPLE_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IktpbSBEZXYiLCJpc3MiOiJodHRwczovL2FwaS5leGFtcGxlLmNvbSIsImlhdCI6MTc2NzIyNTYwMCwiZXhwIjoxNzk4NzYxNjAwLCJyb2xlcyI6WyJVU0VSIiwiQURNSU4iXX0.s5QzL0Vn8kPq3mYb1cR7tH9xW2fJ4dA6gN0sK8eU5o';

  /* ---------------------------------------------------- JSON → Java */
  function runJson() {
    var text = $('json-in').value;
    var out = $('java-out');
    var stats = $('json-stats');
    if (!text.trim()) {
      out.textContent = '';
      stats.textContent = 'JSON을 입력하면 Java 타입이 생성됩니다.';
      return;
    }
    var res = D.jsonToJava(text, {
      style: $('java-style').value,
      packageName: $('java-pkg').value.trim(),
      jackson: $('java-jackson').checked,
      bigDecimal: $('java-bigdecimal').checked
    });
    if (!res.ok) {
      out.textContent = '// ' + res.error;
      stats.textContent = res.error;
      return;
    }
    out.textContent = res.code;
    var s = '타입 ' + res.typeCount + '개 · 필드 ' + res.fieldCount + '개' +
      (res.rootIsArray ? ' · 최상위는 배열이므로 List<' + res.rootName + '>로 감싸세요' : '');
    if (res.warnings.length) s += ' · 주의: ' + res.warnings.slice(0, 3).join(' / ');
    stats.textContent = s;
  }

  function runJavaToJson() {
    var res = D.javaToJsonSample($('java-in').value, { snakeCase: false });
    var out = $('java-json-out');
    var stats = $('java-json-stats');
    if (!res.ok) {
      out.textContent = '// ' + res.error;
      stats.textContent = res.error;
      return;
    }
    out.textContent = res.json;
    stats.textContent = '필드 ' + res.fields.length + '개 인식 · 값은 타입별 샘플입니다.';
  }

  /* ---------------------------------------------------- SQL */
  function runSql() {
    var res = D.bindSql($('sql-in').value, $('sql-params').value);
    var out = $('sql-out');
    var stats = $('sql-stats');
    if (!res.ok) {
      out.textContent = '-- ' + res.error;
      stats.textContent = res.error;
      return;
    }
    out.textContent = res.sql;
    var rows = res.table.map(function (t) {
      return '<tr><td>' + t.index + '</td><td>' + esc(t.name) + '</td><td>' + esc(t.value) + '</td><td><code>' +
        esc(t.literal) + '</code></td></tr>';
    }).join('');
    $('sql-table').innerHTML = rows || '<tr><td colspan="4">자리표시자가 없습니다.</td></tr>';
    var s = '바인드 ' + res.count + '개 치환';
    if (res.missing) s += ' · 값이 없는 자리표시자 ' + res.missing + '개';
    if (res.unused.length) s += ' · 쓰이지 않은 값: ' + res.unused.join(', ');
    stats.textContent = s;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------------------------------------------------- Cron */
  function runCron() {
    var expr = $('cron-in').value;
    var res = D.cronExplain(expr, new Date());
    var ko = $('cron-ko'), en = $('cron-en'), next = $('cron-next'), stats = $('cron-stats');
    if (!res.ok) {
      ko.textContent = '해석할 수 없습니다';
      en.textContent = res.error;
      next.innerHTML = '';
      stats.textContent = res.error;
      return;
    }
    ko.textContent = res.ko;
    en.textContent = res.en;
    next.innerHTML = res.next.map(function (t, i) {
      var d = res.nextDates[i];
      var dow = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
      return '<li><span>' + (i + 1) + '회차</span><span>' + t + ' (' + dow + ')</span></li>';
    }).join('') || '<li><span>결과 없음</span><span>–</span></li>';
    stats.textContent = '브라우저 로컬 시간대(' + (Intl.DateTimeFormat().resolvedOptions().timeZone || '시스템') +
      ') 기준 · ' + (res.hasSeconds ? '초 필드 포함 6필드' : '5필드');
  }

  /* ---------------------------------------------------- JWT */
  function runJwt() {
    var res = D.decodeJwt($('jwt-in').value);
    var status = $('jwt-status');
    if (!res.ok) {
      $('jwt-header').textContent = '';
      $('jwt-payload').textContent = '';
      $('jwt-claims').innerHTML = '<tr><td colspan="4">' + esc(res.error) + '</td></tr>';
      status.textContent = res.error;
      return;
    }
    $('jwt-header').textContent = res.headerText;
    $('jwt-payload').textContent = res.payloadText;
    $('jwt-claims').innerHTML = res.claims.map(function (c) {
      return '<tr><td>' + esc(c.key) + '</td><td>' + esc(c.pretty) + '</td><td>' + esc(c.raw === c.pretty ? '' : c.raw) +
        '</td><td><em>' + esc(c.extra) + '</em></td></tr>';
    }).join('');
    if (res.expired === true) {
      status.textContent = '만료된 토큰입니다 (exp ' + res.expiresAt + ', ' + res.expiresIn + '). 서명 검증은 하지 않았습니다.';
    } else if (res.expired === false) {
      status.textContent = '만료되지 않았습니다 (exp ' + res.expiresAt + ', ' + res.expiresIn + '). 서명 검증은 하지 않았습니다.';
    } else {
      status.textContent = 'exp 클레임이 없습니다. 만료 시각을 알 수 없으며 서명 검증은 하지 않았습니다.';
    }
  }

  /* ---------------------------------------------------- 이벤트 */
  $('json-in').addEventListener('input', runJson);
  $('java-style').addEventListener('change', runJson);
  $('java-pkg').addEventListener('input', runJson);
  $('java-jackson').addEventListener('change', runJson);
  $('java-bigdecimal').addEventListener('change', runJson);
  $('json-run').addEventListener('click', runJson);
  $('json-copy').addEventListener('click', function () { T.copy($('java-out').textContent); });
  $('json-sample').addEventListener('click', function () { $('json-in').value = SAMPLE_JSON; runJson(); });

  $('java-in').addEventListener('input', runJavaToJson);
  $('java-json-run').addEventListener('click', runJavaToJson);
  $('java-json-copy').addEventListener('click', function () { T.copy($('java-json-out').textContent); });

  $('sql-in').addEventListener('input', runSql);
  $('sql-params').addEventListener('input', runSql);
  $('sql-run').addEventListener('click', runSql);
  $('sql-copy').addEventListener('click', function () { T.copy($('sql-out').textContent); });
  $('sql-sample').addEventListener('click', function () {
    $('sql-in').value = SAMPLE_SQL;
    $('sql-params').value = SAMPLE_PARAMS;
    runSql();
  });

  $('cron-in').addEventListener('input', runCron);
  T.qsa('[data-cron]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      $('cron-in').value = btn.getAttribute('data-cron');
      runCron();
    });
  });
  $('cron-copy').addEventListener('click', function () {
    T.copy($('cron-ko').textContent + ' (' + $('cron-en').textContent + ')\n' +
      T.qsa('#cron-next li').map(function (li) { return li.textContent; }).join('\n'));
  });

  $('jwt-in').addEventListener('input', runJwt);
  $('jwt-run').addEventListener('click', runJwt);
  $('jwt-copy').addEventListener('click', function () {
    T.copy($('jwt-header').textContent + '\n\n' + $('jwt-payload').textContent);
  });
  $('jwt-sample').addEventListener('click', function () { $('jwt-in').value = SAMPLE_JWT; runJwt(); });

  /* 초기값 (비어 있을 때만 채운다) */
  function seedSample(id, value) {
    var field = $(id);
    if (field && !String(field.value || '').trim()) field.value = value;
  }
  seedSample('json-in', SAMPLE_JSON);
  seedSample('java-in', SAMPLE_JAVA);
  seedSample('sql-in', SAMPLE_SQL);
  seedSample('sql-params', SAMPLE_PARAMS);
  seedSample('jwt-in', SAMPLE_JWT);
  runJson();
  runJavaToJson();
  runSql();
  runCron();
  runJwt();

  /* 해시로 탭 열기 (#tab-jwt 등) */
  if (location.hash) {
    var target = document.querySelector('.tabs [id="' + location.hash.slice(1) + '"]');
    if (target) target.click();
  }
})();
