#!/usr/bin/env python3
"""생성된 사이트 정적 검증 스크립트.

- 모든 HTML 파싱, title/description/canonical/JSON-LD 존재 여부
- 내부 링크·이미지·스크립트 경로가 실제 파일로 존재하는지
- 렌더링 잔여물({{ }}, None 문자열) 여부
- h1 개수, 중복 title
- sitemap.xml / robots.txt / ads.txt 내용
- data JSON 파싱 및 물때 계산기용 관측소 파일 존재

    python3 scripts/qa.py
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

from lxml import html as LH

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
# build.py 와 같은 하위 경로 배포 설정 (GitHub Pages 저장소 배포 시 BASE_PATH=/저장소이름)
BASE_PATH = os.environ.get("BASE_PATH", "").rstrip("/")

errors: list[str] = []
warnings: list[str] = []
titles: Counter = Counter()
checked = 0
internal_links = set()


def err(msg: str) -> None:
    errors.append(msg)


def warn(msg: str) -> None:
    warnings.append(msg)


def main() -> int:
    global checked
    if not SITE.exists():
        print("site/ 가 없습니다. build.py를 먼저 실행하세요.")
        return 2

    pages = sorted(SITE.rglob("*.html"))
    # 사이트 페이지가 아닌 정적 통과 파일(static/ → 빌드 시 site/ 루트로 복사되는
    # 검색엔진 소유확인 google*.html 등)은 title·canonical·h1 검사 대상에서 뺀다.
    STATIC_DIR = ROOT / "static"
    passthrough = {p.name for p in STATIC_DIR.glob("*.html")} if STATIC_DIR.is_dir() else set()
    pages = [p for p in pages if not (p.parent == SITE and p.name in passthrough)]
    for path in pages:
        rel = "/" + str(path.relative_to(SITE)).replace("index.html", "")
        checked += 1
        raw = path.read_text("utf-8")

        if "{{" in raw or "{%" in raw:
            err(f"{rel}: 렌더링되지 않은 템플릿 문법이 남아 있음")
        if re.search(r">\s*None\s*<", raw):
            err(f"{rel}: 'None' 문자열이 그대로 출력됨")

        try:
            doc = LH.fromstring(raw)
        except Exception as exc:  # noqa: BLE001
            err(f"{rel}: HTML 파싱 실패 ({exc})")
            continue

        title = (doc.findtext(".//title") or "").strip()
        desc = ""
        for m in doc.xpath('.//meta[@name="description"]'):
            desc = (m.get("content") or "").strip()
        canonical = ""
        for l in doc.xpath('.//link[@rel="canonical"]'):
            canonical = (l.get("href") or "").strip()

        if not title:
            err(f"{rel}: <title> 없음")
        elif len(title) > 100:
            warn(f"{rel}: title 길이 {len(title)}자 (권장 60자 내외)")
        titles[title] += 1

        if not desc:
            err(f"{rel}: meta description 없음")
        elif not (50 <= len(desc) <= 300):
            warn(f"{rel}: description 길이 {len(desc)}자")

        if not canonical:
            err(f"{rel}: canonical 없음")
        elif not canonical.startswith("https://"):
            err(f"{rel}: canonical이 절대 URL이 아님 ({canonical})")

        h1 = doc.xpath(".//h1")
        if len(h1) != 1:
            err(f"{rel}: h1 {len(h1)}개 (1개여야 함)")

        # JSON-LD
        for script in doc.xpath('.//script[@type="application/ld+json"]'):
            text = script.text or ""
            try:
                json.loads(text)
            except json.JSONDecodeError as exc:
                err(f"{rel}: JSON-LD 파싱 실패 ({exc})")

        # 내부 링크 수집
        for a in doc.xpath(".//a[@href]"):
            href = a.get("href")
            if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
                continue
            parsed = urlparse(href)
            if parsed.scheme in ("http", "https"):
                if parsed.netloc and parsed.netloc not in ("badahanip.kr",):
                    continue
                internal_links.add((rel, parsed.path))
            elif href.startswith("/"):
                internal_links.add((rel, href.split("#")[0].split("?")[0]))
        for tag, attr in (("img", "src"), ("script", "src"), ("link", "href")):
            for node in doc.xpath(f".//{tag}[@{attr}]"):
                v = node.get(attr)
                if not v or v.startswith(("data:", "http:", "https:", "//")):
                    continue
                internal_links.add((rel, v.split("?")[0]))

    # 링크 존재 확인
    for page, href in sorted(internal_links):
        if BASE_PATH and href.startswith(BASE_PATH + "/"):
            href = href[len(BASE_PATH):] or "/"
        target = href.lstrip("/")
        candidate = SITE / target
        if target == "":
            candidate = SITE / "index.html"
        if candidate.is_dir():
            candidate = candidate / "index.html"
        if not candidate.exists() and not (SITE / target).exists():
            err(f"{page}: 링크 대상 없음 → {href}")

    # 중복 title
    for title, count in titles.items():
        if count > 1:
            warn(f"중복 title {count}회: {title[:60]}")

    # sitemap
    sm = SITE / "sitemap.xml"
    if not sm.exists():
        err("sitemap.xml 없음")
    else:
        sm_text = sm.read_text("utf-8")
        locs = re.findall(r"<loc>([^<]+)</loc>", sm_text)
        if len(locs) != len(pages) - 1:  # 404.html 제외
            warn(f"sitemap URL {len(locs)}개 / HTML 페이지 {len(pages)}개 (404.html 제외 시 {len(pages)-1})")
        for loc in locs:
            path = urlparse(loc).path
            if BASE_PATH and path.startswith(BASE_PATH + "/"):
                path = path[len(BASE_PATH):] or "/"
            target = SITE / path.lstrip("/")
            if path.endswith("/"):
                target = target / "index.html"
            if not target.exists():
                err(f"sitemap 항목이 파일로 없음: {loc}")
        if not all(l.startswith("https://") for l in locs):
            err("sitemap에 절대 https URL 아닌 항목이 있음")

    for name in ("robots.txt", "ads.txt", ".nojekyll", "_headers"):
        if not (SITE / name).exists():
            err(f"{name} 없음")

    # 데이터 파일
    for name in ("site.json", "live.json"):
        path = SITE / "data" / name
        if not path.exists():
            err(f"data/{name} 없음")
            continue
        try:
            json.loads(path.read_text("utf-8"))
        except json.JSONDecodeError:
            err(f"data/{name} JSON 파싱 실패")

    site_json = json.loads((SITE / "data" / "site.json").read_text("utf-8"))
    for st in site_json["stations"]:
        f = SITE / "data" / "tide" / f"{st['slug']}.json"
        if not f.exists():
            err(f"물때 계산기 데이터 없음: {f.name}")
    if site_json["default_station"] not in [s["slug"] for s in site_json["stations"]]:
        err("default_station 이 관측소 목록에 없음")

    print(f"검사한 페이지: {checked}")
    print(f"내부 링크: {len(internal_links)}개")
    print(f"오류 {len(errors)}건, 경고 {len(warnings)}건")
    for e in errors[:40]:
        print("  ✗", e)
    for w in warnings[:20]:
        print("  ·", w)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
