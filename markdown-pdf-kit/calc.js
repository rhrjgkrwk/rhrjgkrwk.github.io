/* ============================================================
   markdown-pdf-kit — 마크다운 → 인쇄용 HTML 변환 엔진 (DOM 없음)
   - 제목·문단·목록(체크박스 포함)·인용·코드블록·표·수평선
   - 인라인: 굵게/기울임/취소선/코드/링크/이미지/자동 링크
   - HTML 이스케이프 + 링크 스킴 검사(안전한 href만)
   - 문서 통계(글자·단어·예상 페이지)와 목차 생성
   ============================================================ */
(function (g) {
  'use strict';

  var TEMPLATES = {
    resume: {
      name: '이력서 (A4 1~2장)',
      body: [
        '# 이창희',
        '',
        '**백엔드 개발자 · 8년 차** | rhrjgkrwk@gmail.com | github.com/rhrjgkrwk',
        '',
        '---',
        '',
        '## 경력 요약',
        '',
        '- 코어 뱅킹·금융 시스템 백엔드 개발 8년 (Java 1.7, Oracle PL/SQL)',
        '- 레거시 시스템에 Claude Code·MCP를 붙여 배포 자동화와 코드 리뷰 시간을 줄임',
        '- 일 3,000만 건 배치 처리 구간을 튜닝해 야간 배치 시간 42% 단축',
        '',
        '## 주요 프로젝트',
        '',
        '### 대출 심사 배치 성능 개선',
        '',
        '- **문제**: 12시간을 넘기던 월말 배치가 영업일 오전까지 이어짐',
        '- **해결**: 실행계획 분석으로 3개 인덱스 재설계, 파티션 프루닝 적용',
        '- **결과**: 평균 실행 시간 7시간 12분 → 4시간 08분',
        '',
        '## 기술 스택',
        '',
        '| 구분 | 내용 |',
        '| --- | --- |',
        '| 언어 | Java, Python, SQL |',
        '| 데이터 | Oracle, PostgreSQL |',
        '| 도구 | Git, GitHub Actions, MCP |',
        '',
        '## 학력',
        '',
        '- 전북대학교 컴퓨터공학과 (2015 졸업)'
      ].join('\n')
    },
    report: {
      name: '업무 보고서',
      body: [
        '# 주간 업무 보고',
        '',
        '**보고자**: 이창희  ',
        '**기간**: 2026-12-14 ~ 2026-12-18',
        '',
        '## 1. 이번 주 완료',
        '',
        '- 배치 성능 개선 2차 적용 (운영 반영 완료)',
        '- 레거시 MCP 도구 3종 추가',
        '- [x] 코드 리뷰 12건 처리',
        '- [ ] 신규 채널 API 문서 작성',
        '',
        '## 2. 이슈와 대응',
        '',
        '> 운영 DB 통계 갱신이 지연되면서 실행계획이 흔들렸습니다. 주간 통계 갱신을 배치 전으로 옮겨 재발을 막았습니다.',
        '',
        '## 3. 다음 주 계획',
        '',
        '1. 신규 채널 API 문서 마무리',
        '2. 정산 배치 인덱스 검토',
        '3. 매니저 승진 인터뷰 준비',
        '',
        '## 4. 참고',
        '',
        '```sql',
        'SELECT COUNT(*) FROM loan_request WHERE reg_date >= DATE \'2026-12-01\';',
        '```'
      ].join('\n')
    },
    minutes: {
      name: '회의록',
      body: [
        '# 회의록 — 배치 성능 개선 리뷰',
        '',
        '- **일시**: 2026-12-16 15:00 ~ 16:10',
        '- **참석**: 이창희, 김도현, 박서연',
        '- **장소**: 3층 회의실 / 화상 병행',
        '',
        '## 안건',
        '',
        '1. 2차 튜닝 결과 검토',
        '2. 운영 반영 일정 확정',
        '',
        '## 논의',
        '',
        '- 2차 적용 후 평균 실행 시간 3시간 58분으로 감소',
        '- 롤백 기준: 배치 실패율 1% 초과 또는 5시간 초과',
        '',
        '## 결정',
        '',
        '- 2026-12-18 새벽 배치부터 적용',
        '- 모니터링 담당: 김도현',
        '',
        '## 할 일',
        '',
        '- [ ] 롤백 스크립트 점검 — 이창희 (12/17)',
        '- [ ] 모니터링 대시보드 알림 임계치 설정 — 김도현 (12/17)'
      ].join('\n')
    }
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    var u = String(url == null ? '' : url).trim();
    if (!u) return '';
    if (/^(https?:|mailto:|#|\/)/i.test(u)) return escapeHtml(u);
    return '';
  }

  function slugify(text) {
    var base = String(text || '')
      .toLowerCase()
      .replace(/[`*_~\[\]()#>]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w가-힣\-]/g, '');
    return base || 'section';
  }

  function inline(src) {
    var out = escapeHtml(src);
    /* 인라인 코드 */
    out = out.replace(/`([^`]+)`/g, function (_, code) {
      return '<code>' + code + '</code>';
    });
    /* 이미지 */
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, function (_, alt, url, title) {
      var href = safeUrl(url);
      if (!href) return escapeHtml(alt);
      return '<img src="' + href + '" alt="' + alt + '"' + (title ? ' title="' + title + '"' : '') + '>';
    });
    /* 링크 */
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, function (_, label, url, title) {
      var href = safeUrl(url);
      if (!href) return label;
      return '<a href="' + href + '"' + (title ? ' title="' + title + '"' : '') + ' rel="noopener">' + label + '</a>';
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    out = out.replace(/\n/g, '<br>');
    return out;
  }

  function splitRow(line) {
    var s = String(line).trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    return s.split('|').map(function (c) { return c.trim(); });
  }

  function isTableSeparator(line) {
    return /^\s*\|?[\s:|-]+\|[\s:|-]*\|?\s*$/.test(line) && /-/.test(line);
  }

  function renderMarkdown(src) {
    var text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var html = [];
    var headings = [];
    var ids = {};
    var listStack = [];
    var i = 0;

    function closeLists() {
      while (listStack.length) {
        html.push(listStack.pop() === 'ol' ? '</ol>' : '</ul>');
      }
    }

    while (i < lines.length) {
      var line = lines[i];

      /* 코드 블록 */
      var fence = /^\s*```(\w*)\s*$/.exec(line);
      if (fence) {
        closeLists();
        var lang = fence[1] || '';
        var buf = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          buf.push(lines[i]);
          i += 1;
        }
        i += 1;
        html.push('<pre class="code"' + (lang ? ' data-lang="' + escapeHtml(lang) + '"' : '') + '><code>' +
          escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }

      /* 빈 줄 */
      if (!line.trim()) {
        closeLists();
        i += 1;
        continue;
      }

      /* 수평선 */
      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
        closeLists();
        html.push('<hr>');
        i += 1;
        continue;
      }

      /* 제목 */
      var h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) {
        closeLists();
        var level = h[1].length;
        var title = h[2].trim();
        var id = slugify(title);
        if (ids[id]) {
          ids[id] += 1;
          id = id + '-' + ids[id];
        } else {
          ids[id] = 1;
        }
        headings.push({ level: level, text: title.replace(/[*_`~]/g, ''), id: id });
        html.push('<h' + level + ' id="' + id + '">' + inline(title) + '</h' + level + '>');
        i += 1;
        continue;
      }

      /* 표 */
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        closeLists();
        var head = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf('|') >= 0 && lines[i].trim()) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        var thead = '<thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead>';
        var tbody = '<tbody>' + rows.map(function (r) {
          var cells = [];
          for (var k = 0; k < head.length; k++) cells.push('<td>' + inline(r[k] == null ? '' : r[k]) + '</td>');
          return '<tr>' + cells.join('') + '</tr>';
        }).join('') + '</tbody>';
        html.push('<table class="md-table">' + thead + tbody + '</table>');
        continue;
      }

      /* 인용 */
      var q = /^\s*>\s?(.*)$/.exec(line);
      if (q) {
        closeLists();
        var quote = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        html.push('<blockquote><p>' + inline(quote.join('\n')) + '</p></blockquote>');
        continue;
      }

      /* 목록 */
      var ul = /^(\s*)[-*+]\s+(.*)$/.exec(line);
      var ol = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
      if (ul || ol) {
        var ordered = !!ol;
        var indent = ((ul || ol)[1] || '').length;
        if (!listStack.length) {
          html.push(ordered ? '<ol>' : '<ul>');
          listStack.push(ordered ? 'ol' : 'ul');
        }
        var content = (ul || ol)[2];
        var task = /^\[( |x|X)\]\s+(.*)$/.exec(content);
        if (task) {
          var checked = task[1].toLowerCase() === 'x';
          html.push('<li class="task"><span class="box">' + (checked ? '☑' : '☐') + '</span> ' +
            inline(task[2]) + '</li>');
        } else {
          html.push('<li>' + inline(content) + '</li>');
        }
        i += 1;
        if (i < lines.length && !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i])) {
          closeLists();
        }
        continue;
      }

      /* 문단 */
      closeLists();
      var para = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|>|```|\|)/.test(lines[i]) &&
        !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i]) && !/^\s*([-*_])\1{2,}\s*$/.test(lines[i])) {
        para.push(lines[i]);
        i += 1;
      }
      if (para.length) html.push('<p>' + inline(para.join('\n')) + '</p>');
      else i += 1;
    }
    closeLists();

    var plain = text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*_`~\-|]/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    var chars = plain.length;
    var words = plain ? plain.split(/\s+/).length : 0;
    var lineCount = 0;
    html.forEach(function (block) {
      var visible = block.replace(/<[^>]+>/g, '');
      var perBlock = Math.max(1, Math.ceil(visible.length / 88));
      if (/^<h[12]/.test(block)) perBlock += 2;
      else if (/^<h[3-6]/.test(block)) perBlock += 1;
      if (/^<(table)/.test(block)) perBlock = Math.max(perBlock, block.split('<tr').length - 1);
      lineCount += perBlock + 1;
    });
    var estPages = Math.max(1, Math.ceil(lineCount / 46));

    return {
      html: html.join('\n'),
      headings: headings,
      chars: chars,
      words: words,
      lines: lineCount,
      estPages: estPages,
      blocks: html.length
    };
  }

  function tocHtml(headings) {
    if (!headings || !headings.length) return '';
    return '<nav class="md-toc"><h2>목차</h2><ul>' + headings.map(function (h) {
      return '<li class="lv' + h.level + '"><a href="#' + h.id + '">' + escapeHtml(h.text) + '</a></li>';
    }).join('') + '</ul></nav>';
  }

  var API = {
    TEMPLATES: TEMPLATES,
    escapeHtml: escapeHtml,
    safeUrl: safeUrl,
    slugify: slugify,
    inline: inline,
    renderMarkdown: renderMarkdown,
    tocHtml: tocHtml
  };

  g.MarkdownKit = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
