#!/usr/bin/env python3
"""app.js 문법·런타임 검사 (quickjs 사용).

1) 문법/최상위 실행 검사 — DOM 요소가 없는 페이지에서도 오류가 없어야 한다.
2) 물때 계산기 페이지 시뮬레이션 — 가짜 DOM과 로컬 JSON을 물려 실제 렌더 경로를 실행한다.

    python3 scripts/check_js.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"

BASE_STUB = r"""
var __log = { byId: [], created: 0, appends: 0, innerHTML: {} };
function mkEl(tag) {
  __log.created++;
  var node = {
    tagName: tag, children: [], attrs: {}, style: {}, dataset: {},
    _text: '', _html: '',
    set textContent(v) { node._text = String(v); },
    get textContent() { return node._text; },
    set innerHTML(v) { node._html = String(v); __log.innerHTML[v.slice(0, 24)] = true; },
    get innerHTML() { return node._html; },
    classList: { add: function () {}, remove: function () {}, toggle: function () {} },
    className: '',
    setAttribute: function (k, v) { node.attrs[k] = v; },
    getAttribute: function (k) { return node.attrs[k]; },
    addEventListener: function () {},
    appendChild: function (child) { node.children.push(child); __log.appends++; return child; },
    removeChild: function (child) { node.children = node.children.filter(function (c) { return c !== child; }); },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    firstChild: null,
    focus: function () {},
    value: ''
  };
  return node;
}
var __elements = {};
var document = {
  readyState: 'complete',
  getElementById: function (id) {
    __log.byId.push(id);
    if (!__elements[id]) __elements[id] = mkEl('div');
    return __elements[id];
  },
  querySelectorAll: function () { return []; },
  querySelector: function () { return null; },
  createElement: mkEl,
  createElementNS: function (ns, tag) { return mkEl(tag); },
  head: { appendChild: function () {} },
  addEventListener: function () {}
};
var window = {
  BADA_CONFIG: CFG_PLACEHOLDER, addEventListener: function () {},
  history: { replaceState: function () {} },
  location: { search: '', href: 'http://localhost/tide/' }
};
var location = { search: '', href: 'http://localhost/tide/', pathname: '/tide/' };
var sessionStorage = {
  _d: {},
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(sessionStorage._d, k) ? sessionStorage._d[k] : null; },
  setItem: function (k, v) { sessionStorage._d[k] = String(v); }
};
var URLSearchParams = function () {
  return {
    get: function () { return null; },
    set: function () {},
    toString: function () { return ''; }
  };
};
var __files = FILES_PLACEHOLDER;
var fetch = function (path) {
  var key = String(path).replace(/^.*\/data\//, 'data/');
  var body = __files[key];
  return new Promise(function (resolve, reject) {
    if (body === undefined) { reject(new Error('stub 404: ' + path)); return; }
    resolve({ ok: true, status: 200, json: function () { return Promise.resolve(JSON.parse(body)); } });
  });
};
window.fetch = fetch;
"""


def drain(ctx, rounds=60):
    for _ in range(rounds):
        try:
            ctx.execute_pending_job()
        except Exception as exc:  # noqa: BLE001
            print(f"  ! microtask 예외: {exc}")
            return


def main() -> int:
    try:
        import quickjs  # type: ignore
    except ImportError:
        print("quickjs 가 설치되어 있지 않습니다: pip install quickjs")
        return 2

    source = (ROOT / "assets" / "js" / "app.js").read_text("utf-8")
    fail = 0

    # --- 1) 요소 없는 페이지
    ctx = quickjs.Context()
    ctx.eval(BASE_STUB.replace("FILES_PLACEHOLDER", "{}").replace("CFG_PLACEHOLDER", "{}"))
    try:
        ctx.eval(source)
        drain(ctx)
    except Exception as exc:  # noqa: BLE001
        print(f"✗ app.js 실행 오류: {exc}")
        fail = 1
    else:
        print("✓ 1) 빈 페이지에서 app.js 문법·실행 정상")

    # --- 2) 물때 계산기 페이지 시뮬레이션
    files = {
        "data/site.json": (SITE / "data" / "site.json").read_text("utf-8"),
        "data/tide/incheon.json": (SITE / "data" / "tide" / "incheon.json").read_text("utf-8"),
    }
    ctx2 = quickjs.Context()
    ctx2.eval(BASE_STUB.replace("FILES_PLACEHOLDER", json.dumps(files)).replace("CFG_PLACEHOLDER", "{}"))
    try:
        ctx2.eval(source)
        drain(ctx2, 200)
        ctx2.eval(
            "var ev = __elements['tide-events'];"
            "var title = __elements['tide-title'];"
            "var chart = __elements['tide-chart'];"
            "JSON.stringify({events: ev ? ev.children.length : -1,"
            " title: title ? title.textContent : '',"
            " chart: chart ? chart.children.length : -1});"
        )
        result = json.loads(
            ctx2.eval(
                "JSON.stringify({events: __elements['tide-events'] ? __elements['tide-events'].children.length : -1,"
                " title: __elements['tide-title'] ? __elements['tide-title'].textContent : '',"
                " chart: __elements['tide-chart'] ? __elements['tide-chart'].children.length : -1})"
            )
        )
    except Exception as exc:  # noqa: BLE001
        print(f"✗ 물때 계산기 시뮬레이션 오류: {exc}")
        return 1

    if result["events"] <= 0:
        print(f"✗ 물때 이벤트가 렌더되지 않음 (events={result['events']})")
        fail = 1
    elif not result["title"]:
        print("✗ 물때 제목이 비어 있음")
        fail = 1
    elif result["chart"] <= 0:
        print("✗ 조위 곡선 SVG가 그려지지 않음")
        fail = 1
    else:
        print(f"✓ 2) 물때 계산기 렌더 정상 — 이벤트 {result['events']}개, 제목 \"{result['title'][:42]}\", 차트 노드 {result['chart']}개")

    # --- 3) 템플릿 id 일치
    template_ids = set()
    for tpl in (ROOT / "templates").glob("*.html"):
        template_ids.update(re.findall(r'id="([A-Za-z0-9_-]+)"', tpl.read_text("utf-8")))
    used_ids = set(re.findall(r"el\('([A-Za-z0-9_-]+)'\)", source))
    missing = sorted(used_ids - template_ids)
    if missing:
        print(f"✗ 템플릿에 없는 id 참조: {', '.join(missing)}")
        fail = 1
    else:
        print(f"✓ 3) JS가 참조하는 id {len(used_ids)}개 모두 템플릿에 존재")

    # --- 4) 채비 추천 계산기 시뮬레이션 (계산 결과 + 쿠팡 제휴 카드)
    cfg = {"coupang": {"enabled": True, "partnerId": "AF8739977"}}
    ctx4 = quickjs.Context()
    ctx4.eval(
        BASE_STUB.replace("FILES_PLACEHOLDER", json.dumps(files)).replace("CFG_PLACEHOLDER", json.dumps(cfg))
    )
    try:
        ctx4.eval(source)
        ctx4.eval("__elements['rig-species'].value = 'gamseongdom';")
        drain(ctx4, 200)
        rig = json.loads(
            ctx4.eval(
                "JSON.stringify({"
                " result: __elements['rig-result'] ? __elements['rig-result']._html : '',"
                " list: __elements['rig-gear-list'] ? __elements['rig-gear-list']._html : '',"
                " href: __elements['rig-gear-link'] ? (__elements['rig-gear-link'].attrs.href || '') : '',"
                " label: __elements['rig-gear-link'] ? __elements['rig-gear-link'].textContent : ''})"
            )
        )
    except Exception as exc:  # noqa: BLE001
        print(f"✗ 채비 추천 계산기 시뮬레이션 오류: {exc}")
        return 1

    if "감성돔" not in rig["result"]:
        print("✗ 채비 추천 결과가 렌더되지 않음")
        fail = 1
    elif "lptag=AF8739977" not in rig["href"]:
        print(f"✗ 제휴 CTA href가 랜딩 URL이 아님: {rig['href']!r}")
        fail = 1
    elif "둘러보기" not in rig["label"] or "최저가" in rig["label"]:
        print(f"✗ 제휴 CTA 문구가 도착지와 맞지 않음: {rig['label']!r}")
        fail = 1
    elif "낚싯대" not in rig["list"]:
        print("✗ 추천 채비 준비물 목록이 채워지지 않음")
        fail = 1
    else:
        print(f"✓ 4) 채비 추천 계산기 렌더 정상 — CTA \"{rig['label']}\"")

    return fail


if __name__ == "__main__":
    sys.exit(main())
