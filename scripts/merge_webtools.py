#!/usr/bin/env python3
"""바다한입 루트 사이트(rhrjgkrwk.github.io)에 '무료 웹툴 22종'을 병합한다.

배경
----
`build.py`가 `site/`를 매번 새로 만들고 `deploy_daily.sh`가 그 산출물로 `main` 루트를
미러(.git·.github만 보존)하기 때문에, 루트에 직접 올린 웹툴 폴더는 다음 05:10 배포에서
사라진다. 이 스크립트가 미러 직후에 다음을 다시 해 넣는다.

1) `webtools/{slug}/` 22종 + `webtools/shared/` → 사이트 루트로 복사
2) `sitemap.xml`에 22개 URL 추가 (이미 있으면 건너뜀 — idempotent)
3) 웹툴 폴더를 제외한 모든 HTML에 내비 블록(`WT-NAV-START`)과 CSS 링크(`WT-NAV-CSS`) 주입
   (이미 있으면 건너뜀 — idempotent)
4) 검증: 각 툴의 애드센스 pub-id(+한국어 툴은 쿠팡 파트너스 ID), 로컬 리소스 존재,
   sitemap 22개 URL, 루트 index 링크, 2차·3차 배치의 제휴 링크(Gumroad·YouTube).
   하나라도 빠지면 종료코드 1 → 배포가 푸시 전에 멈춘다.

사용
----
  python3 scripts/merge_webtools.py \
      --site /workspace/projects/badahanip-pages \
      --webtools /workspace/projects/badahanip-web/webtools
"""

from __future__ import annotations

import argparse
import datetime as dt
import re
import shutil
import sys
from pathlib import Path

SITE_URL = "https://rhrjgkrwk.github.io"
ADSENSE_PUB = "ca-pub-9274941720298569"
COUPANG_ID = "AF8739977"

KR_GROUP = "한국어 계산기"
B2_GROUP = "세무·자산·생산성 도구"
EN_GROUP = "English tools"
B3_GROUP = "세무·노동·개발 도구"
GROUPS = (KR_GROUP, B2_GROUP, B3_GROUP, EN_GROUP)

# slug, 내비 라벨, sitemap changefreq, priority, 쿠팡 파트너스 사용, 그룹
TOOLS: list[tuple[str, str, str, str, bool, str]] = [
    # projects/web-tools/ (4종) + projects/web-tools-kr/ (3종)
    ("pace-calc", "러닝 페이스 계산기", "monthly", "0.8", True, KR_GROUP),
    ("jeonse-calc", "전세 vs 월세 계산기", "monthly", "0.8", True, KR_GROUP),
    ("salary-calc", "2026 연봉 실수령액", "yearly", "0.9", True, KR_GROUP),
    ("dev-tools", "개발자 로컬 툴 (JSON·SQL·Cron·JWT)", "monthly", "0.7", True, KR_GROUP),
    ("loan-calc", "대출 이자 계산기", "monthly", "0.9", True, KR_GROUP),
    ("health-calc", "기초대사량·TDEE 계산기", "monthly", "0.9", True, KR_GROUP),
    ("qr-gen", "QR 코드 생성기", "monthly", "0.8", True, KR_GROUP),
    # projects/web-tools-global/ (5종, 영어 — 쿠팡 파트너스는 설계상 미사용)
    ("compound-interest", "Compound Interest & FIRE", "monthly", "0.8", False, EN_GROUP),
    ("mortgage-payoff", "Mortgage Payoff (PITI)", "monthly", "0.8", False, EN_GROUP),
    ("freelance-rate", "Freelance Rate & SaaS Pricing", "monthly", "0.7", False, EN_GROUP),
    ("image-tools", "Image Tools (WebP · EXIF)", "monthly", "0.8", False, EN_GROUP),
    ("ai-stack", "AI Stack Directory", "weekly", "0.6", False, EN_GROUP),
    # projects/web-tools-batch2/ (5종, 2026-12-15 2차 배치 — 세무·자산·생산성)
    ("retirement-calc", "퇴직금·퇴직소득세", "monthly", "0.9", True, B2_GROUP),
    ("vat-calc", "부가세·3.3% 계산기", "monthly", "0.9", True, B2_GROUP),
    ("dividend-calc", "배당·DRIP 계산기", "monthly", "0.8", False, B2_GROUP),
    ("json-sql-tools", "JSON·YAML·CSV·SQL 변환기", "monthly", "0.7", False, B2_GROUP),
    ("pomodoro-lofi", "뽀모도로 타이머 (로파이)", "monthly", "0.7", False, B2_GROUP),
    # projects/web-tools-batch3/ (5종, 2026-12-16 3차 배치 — 세무·노동·개발)
    ("capital-gains-calc", "양도소득세 계산기 (주택·주식)", "monthly", "0.9", True, B3_GROUP),
    ("severance-calc", "퇴직금·실업급여 계산기", "monthly", "0.9", True, B3_GROUP),
    ("yearend-tax-calc", "연말정산 환급액 계산기", "yearly", "0.9", True, B3_GROUP),
    ("cron-regex-lab", "Cron·정규식 테스터", "monthly", "0.7", True, B3_GROUP),
    ("markdown-pdf-kit", "마크다운 → PDF 문서 변환기", "monthly", "0.7", True, B3_GROUP),
]

# 2차 배치에서 툴별로 반드시 살아 있어야 하는 제휴·채널 링크
# (product-links.json 배너·유튜브 카드가 배포 미러에서 빠지는 회귀를 배포 전에 잡는다)
EXTRA_CHECKS: dict[str, list[str]] = {
    "dividend-calc": ["7116480952345.gumroad.com/l/kr-market-bot-kit"],
    "json-sql-tools": ["7116480952345.gumroad.com/l/legacy-mcp-kit"],
    "pomodoro-lofi": ["youtube.com/@SeoulLofiRoomMusic"],
}

NAV_START = "<!-- WT-NAV-START (scripts/merge_webtools.py 자동 주입) -->"
NAV_END = "<!-- WT-NAV-END -->"
CSS_MARK = "<!-- WT-NAV-CSS -->"

CSS_LINK = f'{CSS_MARK}<link rel="stylesheet" href="/shared/webtools-nav.css">\n'

LOCAL_REF = re.compile(r'(?:href|src)="((?!#|https?:|mailto:|data:|//)[^"]+)"')
NAV_RE = re.compile(re.escape(NAV_START) + r".*?" + re.escape(NAV_END) + r"\n?", re.S)


def nav_block() -> str:
    parts = [
        f"{NAV_START}\n",
        '<nav class="wt-nav" aria-label="무료 계산기·도구">\n',
        '  <div class="wrap">\n',
        "    <h2>무료 계산기·도구</h2>\n",
    ]
    for group in GROUPS:
        parts.append('    <div class="wt-nav-group">\n')
        parts.append(f"      <h3>{group} ({sum(1 for t in TOOLS if t[5] == group)})</h3>\n")
        parts.append("      <ul>\n")
        for slug, label, _, _, _, grp in TOOLS:
            if grp == group:
                parts.append(f'        <li><a href="/{slug}/">{label}</a></li>\n')
        parts.append("      </ul>\n")
        parts.append("    </div>\n")
    parts.append(
        '    <p class="wt-nav-note">모든 계산·변환은 방문자 브라우저에서만 실행되며, 입력값과 파일은 서버로 전송·저장되지 않습니다.</p>\n'
    )
    parts.append("  </div>\n</nav>\n")
    parts.append(f"{NAV_END}\n")
    return "".join(parts)


def copy_tools(site: Path, webtools: Path) -> list[str]:
    for slug, *_ in TOOLS:
        src = webtools / slug
        if not src.is_dir():
            raise SystemExit(f"!! webtools 원본 없음: {src}")
        shutil.copytree(src, site / slug, dirs_exist_ok=True)
    shared_src = webtools / "shared"
    if not shared_src.is_dir():
        raise SystemExit(f"!! webtools/shared 원본 없음: {shared_src}")
    shutil.copytree(shared_src, site / "shared", dirs_exist_ok=True)
    return [f"복사: 웹툴 {len(TOOLS)}종 + shared → {site}"]


def merge_sitemap(site: Path) -> list[str]:
    path = site / "sitemap.xml"
    if not path.is_file():
        raise SystemExit(f"!! sitemap.xml 없음: {path}")
    xml = path.read_text(encoding="utf-8")
    lastmod = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    added = []
    for slug, _, freq, prio, _, _ in TOOLS:
        loc = f"{SITE_URL}/{slug}/"
        if f"<loc>{loc}</loc>" in xml:
            continue
        entry = (
            "  <url>\n"
            f"    <loc>{loc}</loc>\n"
            f"    <lastmod>{lastmod}</lastmod>\n"
            f"    <changefreq>{freq}</changefreq>\n"
            f"    <priority>{prio}</priority>\n"
            "  </url>\n"
        )
        xml = xml.replace("</urlset>", entry + "</urlset>")
        added.append(slug)
    if added:
        path.write_text(xml, encoding="utf-8")
        return [f"sitemap: {len(added)}개 URL 추가 ({', '.join(added)})"]
    return [f"sitemap: {len(TOOLS)}개 URL 이미 반영됨"]


def inject_nav(site: Path) -> list[str]:
    tool_dirs = {slug for slug, *_ in TOOLS}
    block = nav_block()
    touched = 0
    for html in sorted(site.rglob("*.html")):
        rel = html.relative_to(site)
        if rel.parts and rel.parts[0] in tool_dirs:
            continue
        text = html.read_text(encoding="utf-8")
        changed = False
        m = NAV_RE.search(text)
        if m:
            # 이미 주입된 블록이 있으면(예전 버전·툴 추가 전) 최신 내용으로 교체
            if m.group(0) != block:
                text = text[: m.start()] + block + text[m.end() :]
                changed = True
        elif "</footer>" in text:
            text = text.replace("</footer>", block + "</footer>", 1)
            changed = True
        elif "</body>" in text:
            text = text.replace("</body>", block + "</body>", 1)
            changed = True
        else:
            continue
        if CSS_MARK not in text and "</head>" in text:
            text = text.replace("</head>", CSS_LINK + "</head>", 1)
            changed = True
        if changed:
            html.write_text(text, encoding="utf-8")
            touched += 1
    return [f"내비 주입·갱신: HTML {touched}개 (내용이 같으면 건너뜀)"]


def verify(site: Path) -> int:
    failed = 0
    sitemap_path = site / "sitemap.xml"
    sitemap = sitemap_path.read_text(encoding="utf-8") if sitemap_path.is_file() else ""
    index = site / "index.html"
    index_text = index.read_text(encoding="utf-8") if index.is_file() else ""
    for slug, _, _, _, coupang, _ in TOOLS:
        page_dir = site / slug
        page = page_dir / "index.html"
        if not page.is_file():
            print(f"  !! /{slug}/index.html 없음")
            failed += 1
            continue
        html = page.read_text(encoding="utf-8")
        problems = []
        if ADSENSE_PUB not in html:
            problems.append("애드센스 pub-id 없음")
        if coupang and COUPANG_ID not in html:
            problems.append("쿠팡 파트너스 ID 없음")
        if f"<loc>{SITE_URL}/{slug}/</loc>" not in sitemap:
            problems.append("sitemap URL 없음")
        if f'href="/{slug}/"' not in index_text:
            problems.append("루트 index 링크 없음")
        missing = [
            ref for ref in LOCAL_REF.findall(html)
            if not (page_dir / ref.split("?")[0].split("#")[0]).exists()
            and not (site / ref.split("?")[0].split("#")[0]).exists()
        ]
        if missing:
            problems.append("로컬 리소스 누락: " + ", ".join(sorted(set(missing))[:4]))
        for needle in EXTRA_CHECKS.get(slug, []):
            if needle not in html:
                problems.append("필수 링크 없음: " + needle)
        if problems:
            print(f"  !! /{slug}/ — " + ", ".join(problems))
            failed += 1
        else:
            tag = "애드센스·쿠팡·" if coupang else "애드센스(쿠팡 미사용)·"
            print(f"  /{slug}/ — OK ({tag}sitemap·index 링크·로컬 리소스)")
    for rel in ("shared/webtools-nav.css", "shared/tool.css", "shared/tool.js"):
        if not (site / rel).is_file():
            print(f"  !! /{rel} 없음")
            failed += 1
    return failed


def main() -> int:
    ap = argparse.ArgumentParser(description="바다한입 루트에 웹툴 17종 병합")
    ap.add_argument("--site", required=True, help="사이트 루트(빌드 산출물이 미러된 작업 트리)")
    ap.add_argument("--webtools", required=True, help="webtools 원본 디렉터리")
    args = ap.parse_args()

    site = Path(args.site).resolve()
    webtools = Path(args.webtools).resolve()
    if not (site / "index.html").is_file():
        raise SystemExit(f"!! 사이트 루트로 보이지 않음(index.html 없음): {site}")

    print(f"== 웹툴 {len(TOOLS)}종 병합 시작")
    for line in copy_tools(site, webtools) + merge_sitemap(site) + inject_nav(site):
        print("  " + line)
    print("== 검증")
    failed = verify(site)
    print(f"== 종료 (실패={failed})")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
