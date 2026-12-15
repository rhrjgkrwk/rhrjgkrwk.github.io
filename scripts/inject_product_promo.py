#!/usr/bin/env python3
"""무료 웹툴의 유료 상품 안내 배너를 webtools/product-links.json 설정으로 주입한다.

왜 필요한가
-----------
배너 문구·가격·링크는 바뀐다(예: 크몽 #921924 심사 승인). HTML 3개를 손으로 고치면
한쪽만 고쳐지는 일이 생기므로, 설정 파일 1개를 고치고 이 스크립트를 다시 실행하면
`webtools/<slug>/index.html`(source 브랜치 원본)과 배포본(main 작업 트리)이 같은 내용이 된다.

동작
----
1. 각 페이지 HTML에서 `<!-- PROD-PROMO:<slug> -->` 마커를 찾는다(마커가 배너 위치다).
2. 마커 바로 뒤의 `PROD-PROMO-START … PROD-PROMO-END` 블록을 설정값으로 다시 만든다
   (블록이 없으면 새로 넣는다. 여러 번 실행해도 결과가 같다 — idempotent).
3. 검증: 페이지 파일·마커 존재, 활성 제안(offers[].url) URL이 배너에 실제로 들어갔는지 확인.
   하나라도 어긋나면 종료코드 1 (배포 스크립트가 푸시 전에 멈춘다).

사용
----
  # source 브랜치 원본(webtools/)에 반영
  python3 scripts/inject_product_promo.py --site webtools --config webtools/product-links.json

  # 배포 작업 트리(main 미러)에 반영 — deploy_daily.sh 5-1단계 뒤에서 자동 실행
  python3 scripts/inject_product_promo.py --site /workspace/projects/badahanip-pages
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

START = "<!-- PROD-PROMO-START (webtools/product-links.json → scripts/inject_product_promo.py 자동 생성) -->"
END = "<!-- PROD-PROMO-END -->"


def marker(slug: str) -> str:
    return f"<!-- PROD-PROMO:{slug} -->"


def block_re(slug: str) -> re.Pattern[str]:
    """마커 + (있으면)기존 배너 블록을 통째로 잡는 정규식."""
    return re.compile(
        re.escape(marker(slug))
        + r"[ \t]*\n?(?:[ \t]*" + re.escape(START) + r".*?" + re.escape(END) + r"[ \t]*\n*)?",
        re.S,
    )


def pending_note(products: list[dict]) -> str:
    """아직 링크가 없는 제안(크몽 심사 등)은 배너 옆 주석으로 남겨 두고, 승인 때 채울 자리를 알린다."""
    notes = []
    for p in products:
        for pend in p.get("pending") or []:
            if pend.get("url"):
                continue
            label = pend.get("label", pend.get("channel", ""))
            gig = f" #{pend['gig_id']}" if pend.get("gig_id") else ""
            notes.append(
                f"{label}{gig} {pend.get('status', '준비 중')} — 승인되면 product-links.json 의 "
                f"offers 에 URL 을 추가하고 inject_product_promo.py 를 재실행하면 이 배너에 함께 나온다"
            )
    return " / ".join(notes)


def build_block(entries: list[dict], cfg: dict) -> tuple[str, list[str]]:
    """entries: [{product, lead}] → (배너 HTML, 활성 제안 URL 목록)"""
    lines: list[str] = [START]
    used: list[str] = []
    for entry in entries:
        key = entry["product"]
        prod = cfg["products"][key]
        offers = [o for o in prod.get("offers", []) if o.get("url")]
        if not offers:
            continue
        used += [o["url"] for o in offers]
        lead = entry.get("lead") or ""
        links = " · ".join(
            f'<a href="{html.escape(o["url"], quote=True)}" target="_blank" '
            f'rel="noopener sponsored">{html.escape(o["label"])} →</a>'
            for o in offers
        )
        head = f'<b>{html.escape(lead)}</b> — ' if lead else ""
        lines.append(
            '<section class="promo" aria-label="유료 상품 안내">\n'
            "  <p class=\"promo-line\">"
            f'<span class="promo-tag">{html.escape(prod.get("badge", "유료"))}</span> '
            f'{head}{html.escape(prod["title"])} {links}</p>\n'
            "</section>"
        )
    note = pending_note([cfg["products"][e["product"]] for e in entries])
    if note:
        lines.append(f"<!-- {note} -->")
    lines.append(END)
    return "\n".join(lines), used


def inject(site: Path, cfg: dict) -> int:
    failed = 0
    for slug, entries in cfg["pages"].items():
        page = site / slug / "index.html"
        if not page.is_file():
            print(f"  !! /{slug}/index.html 없음: {page}")
            failed += 1
            continue
        text = page.read_text(encoding="utf-8")
        if marker(slug) not in text:
            print(f"  !! /{slug}/ 에 마커 {marker(slug)} 가 없습니다 — 배너 위치를 먼저 정하세요")
            failed += 1
            continue
        block, used = build_block(entries, cfg)
        block = "\n".join(("    " + ln) if ln else ln for ln in block.split("\n"))
        text = block_re(slug).sub(marker(slug) + "\n" + block + "\n", text, count=1)
        page.write_text(text, encoding="utf-8")

        new = page.read_text(encoding="utf-8")
        missing = [u for u in used if u not in new]
        if missing:
            print(f"  !! /{slug}/ 배너에 링크 누락: {', '.join(missing)}")
            failed += 1
            continue
        print(f"  /{slug}/ — 배너 반영 (활성 링크 {len(used)}개)")
    return failed


def main() -> int:
    ap = argparse.ArgumentParser(description="무료 웹툴에 유료 상품 안내 배너 주입")
    ap.add_argument("--site", required=True, help="사이트 루트(또는 webtools 원본 폴더)")
    ap.add_argument("--config", default=str(Path(__file__).resolve().parent.parent / "webtools" / "product-links.json"))
    args = ap.parse_args()

    site = Path(args.site).resolve()
    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    print(f"== 상품 배너 주입 시작 ({len(cfg['pages'])}페이지, 설정 {Path(args.config).name})")
    failed = inject(site, cfg)
    print(f"== 종료 (실패={failed})")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
