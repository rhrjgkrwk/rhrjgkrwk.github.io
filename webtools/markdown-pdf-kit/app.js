/* ============================================================
   markdown-pdf-kit — 화면 배선 (calc.js 사용)
   ============================================================ */
(function () {
  'use strict';

  var M = window.MarkdownKit;
  var T = window.Tools || {};

  function $(id) { return document.getElementById(id); }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function html(id, v) { var el = $(id); if (el) el.innerHTML = v; }
  function val(id, d) { var el = $(id); return el ? el.value : (d == null ? '' : d); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  var DEFAULT_TEMPLATE = 'resume';
  var lastResult = null;

  function loadTemplate(key) {
    var tpl = M.TEMPLATES[key];
    var input = $('md-input');
    if (!input) return;
    input.value = tpl ? tpl.body : '';
    var title = $('md-title');
    if (title) title.value = tpl ? tpl.name.split(' (')[0] : '문서';
    render();
  }

  function render() {
    var src = val('md-input', '');
    var r = M.renderMarkdown(src);
    lastResult = r;

    var toc = checked('md-toc') ? M.tocHtml(r.headings) : '';
    html('md-preview', toc + r.html);

    var title = val('md-title', '문서');
    text('md-paper-head', title + ' · ' + new Date().toLocaleDateString('ko-KR'));
    text('md-paper-foot', checked('md-page-num') ? '1 / ' + r.estPages + ' 쪽' : '');
    var foot = $('md-paper-foot');
    if (foot) foot.hidden = !checked('md-page-num');
    var head = $('md-paper-head');
    if (head) head.hidden = !title;

    var paper = $('md-paper');
    if (paper) paper.style.setProperty('--print-font', val('md-font', '11') + 'pt');
    if (paper) paper.style.fontSize = val('md-font', '11') + 'pt';

    text('md-stats', r.chars.toLocaleString('ko-KR') + '자 · ' + r.words.toLocaleString('ko-KR') +
      '단어 · 예상 ' + r.estPages + '페이지 · 제목 ' + r.headings.length + '개');
    text('md-error', '');
    window.__mdLast = { html: toc + r.html, pages: r.estPages, chars: r.chars, words: r.words };
    return r;
  }

  function buildStandaloneHtml() {
    var r = lastResult || render();
    var toc = checked('md-toc') ? M.tocHtml(r.headings) : '';
    var title = M.escapeHtml(val('md-title', '문서'));
    var css = [
      '@page{size:A4;margin:18mm 16mm}',
      'body{font-family:"Pretendard",-apple-system,"Malgun Gothic","Noto Sans KR",sans-serif;font-size:' + val('md-font', '11') + 'pt;line-height:1.72;color:#1b2733;max-width:190mm;margin:0 auto;padding:10mm}',
      'h1{font-size:1.7em;margin:0 0 .5em}h2{font-size:1.28em;margin:1.5em 0 .45em;border-bottom:1px solid #dfe8ee;padding-bottom:.18em}',
      'h3{font-size:1.08em;margin:1.2em 0 .35em}table{width:100%;border-collapse:collapse;font-size:.9em;margin:0 0 1em}',
      'th,td{border:1px solid #dfe8ee;padding:6px 9px;text-align:left}th{background:#f1f5f9}',
      'pre{background:#0b1f33;color:#e6eef8;border-radius:8px;padding:12px;overflow-x:auto}code{font-family:monospace}',
      'blockquote{border-left:3px solid #1d4ed8;background:#e8edfd;margin:0 0 .9em;padding:8px 14px}',
      '.md-toc{border:1px solid #dfe8ee;border-radius:8px;padding:12px 16px;margin-bottom:1.4em}',
      '.md-toc h2{border:0;margin:0 0 .4em;font-size:1em}.md-toc ul{margin:0;padding-left:1.1em}',
      'li.task{list-style:none}.md-table thead{display:table-header-group}',
      'h1,h2,h3{page-break-after:avoid}table,pre,blockquote{page-break-inside:avoid}'
    ].join('\n');
    return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<title>' + title +
      '</title>\n<style>\n' + css + '\n</style>\n</head>\n<body>\n<article>\n' + toc + r.html +
      '\n</article>\n</body>\n</html>\n';
  }

  function download() {
    var content = buildStandaloneHtml();
    var name = (val('md-title', '문서') || '문서').replace(/[\\/:*?"<>|]/g, '_') + '.html';
    try {
      var blob = new Blob([content], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      if (T.toast) T.toast('HTML 파일을 저장했습니다');
    } catch (e) {
      text('md-error', '내려받기에 실패했습니다: ' + e.message);
    }
  }

  function init() {
    if (!M) return;
    var tplSelect = $('md-template');
    if (tplSelect) {
      tplSelect.value = DEFAULT_TEMPLATE;
      tplSelect.addEventListener('change', function () { loadTemplate(tplSelect.value); });
    }
    var input = $('md-input');
    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(render, 120);
      });
    }
    ['md-toc', 'md-page-num'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', render);
    });
    ['md-title', 'md-font'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', render);
      if (el) el.addEventListener('change', render);
    });
    var print = $('md-print');
    if (print) print.addEventListener('click', function () { if (window.print) window.print(); });
    var dl = $('md-download');
    if (dl) dl.addEventListener('click', download);
    var copy = $('md-copy');
    if (copy) copy.addEventListener('click', function () {
      var fn = T.copy || function (t) { if (navigator.clipboard) navigator.clipboard.writeText(t); };
      fn(buildStandaloneHtml());
    });
    loadTemplate(DEFAULT_TEMPLATE);
  }

  window.__mdRender = render;
  window.__mdBuild = buildStandaloneHtml;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
