#!/usr/bin/env python3
"""공모주 일정 캘린더(.ics)를 rhrjgkrwk.github.io/ipo-calendar/ 로 발행한다.

배경
----
`deploy_daily.sh` 는 `build.py` 산출물로 `main` 루트를 미러(.git·.github만 보존)하기 때문에
루트에 직접 올린 폴더는 다음 05:10 배포에서 사라진다. 이 스크립트가 미러 직후에

1) `projects/monetize-auto/kr-ipo-calendar-ics/build_ipo_calendar.py` 를 임시 디렉터리에 실행해
   38커뮤니케이션 공개 일정을 새로 수집 (`ipo_schedule.ics` · `index.html` · `data/events.json`)
2) `verify_ics.py` 로 RFC 5545 검사 (CRLF·75옥텟 접기·UID 중복·필수 속성)
3) 검사를 통과한 산출물만 `ipo-calendar/` 아래로 복사
4) `sitemap.xml` 에 `/ipo-calendar/` 추가 (이미 있으면 건너뜀 — idempotent)

수집·검증이 실패하면 **사이트의 기존 ipo-calendar/ 파일을 그대로 두고** 배포는 계속한다
(미러 reset 직후이므로 그 파일들은 직전 배포본이다). 기존 배포본조차 없으면 종료코드 1.

사용
----
  python3 scripts/publish_ipo_calendar.py \
      --site /workspace/projects/badahanip-pages \
      --ipo-dir /workspace/projects/monetize-auto/kr-ipo-calendar-ics

종료코드: 0 = 발행 완료 또는 기존 배포본 유지(경고), 1 = 발행 실패(기존 배포본도 없음)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SITE_URL = "https://rhrjgkrwk.github.io"
SLUG = "ipo-calendar"
HOST = "rhrjgkrwk.github.io/ipo-calendar"
CHANGEFREQ = "daily"
PRIORITY = "0.8"

# 사이트로 복사할 산출물 (프로젝트 안 상대 경로)
ARTIFACTS = ("index.html", "ipo_schedule.ics", "data/events.json")


def run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)


def summary(stage: Path) -> tuple[int, int, dict[str, int]]:
    """data/events.json → (수집 건수, 캘린더 건수, 유형별 건수)"""
    dump = json.loads((stage / "data" / "events.json").read_text(encoding="utf-8"))
    by_kind: dict[str, int] = {}
    for item in dump.get("items", []):
        by_kind[item["kind"]] = by_kind.get(item["kind"], 0) + 1
    return int(dump.get("fetched", 0)), int(dump.get("events", 0)), by_kind


def merge_sitemap(site: Path) -> str:
    path = site / "sitemap.xml"
    if not path.is_file():
        raise SystemExit(f"!! sitemap.xml 없음: {path}")
    xml = path.read_text(encoding="utf-8")
    loc = f"{SITE_URL}/{SLUG}/"
    if f"<loc>{loc}</loc>" in xml:
        return f"sitemap: {loc} 이미 반영됨"
    lastmod = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    entry = (
        "  <url>\n"
        f"    <loc>{loc}</loc>\n"
        f"    <lastmod>{lastmod}</lastmod>\n"
        f"    <changefreq>{CHANGEFREQ}</changefreq>\n"
        f"    <priority>{PRIORITY}</priority>\n"
        "  </url>\n"
    )
    path.write_text(xml.replace("</urlset>", entry + "</urlset>"), encoding="utf-8")
    return f"sitemap: {loc} 추가"


def verify_published(dest: Path) -> list[str]:
    problems = []
    ics = dest / "ipo_schedule.ics"
    page = dest / "index.html"
    dump = dest / "data" / "events.json"
    if not ics.is_file():
        problems.append("ipo_schedule.ics 없음")
    else:
        raw = ics.read_bytes()
        if not raw.startswith(b"BEGIN:VCALENDAR"):
            problems.append("ipo_schedule.ics 헤더 오류")
        if b"\n" in raw.replace(b"\r\n", b""):
            problems.append("ipo_schedule.ics 줄바꿈이 CRLF가 아님")
    if not page.is_file():
        problems.append("index.html 없음")
    else:
        text = page.read_text(encoding="utf-8")
        for needle in ("ipo_schedule.ics", "webcal://" + HOST, "공모주 일정 캘린더"):
            if needle not in text:
                problems.append(f"index.html 에 '{needle}' 없음")
    if not dump.is_file():
        problems.append("data/events.json 없음")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description="공모주 일정 캘린더를 사이트 루트로 발행")
    ap.add_argument("--site", required=True, help="사이트 루트(빌드 산출물이 미러된 작업 트리)")
    ap.add_argument("--ipo-dir", required=True, help="kr-ipo-calendar-ics 프로젝트 디렉터리")
    ap.add_argument("--days", type=int, default=180, help="앞으로 며칠치까지 담을지")
    args = ap.parse_args()

    site = Path(args.site).resolve()
    ipo = Path(args.ipo_dir).resolve()
    dest = site / SLUG
    if not (site / "index.html").is_file():
        raise SystemExit(f"!! 사이트 루트로 보이지 않음(index.html 없음): {site}")
    if not (ipo / "build_ipo_calendar.py").is_file():
        raise SystemExit(f"!! 수집 스크립트 없음: {ipo / 'build_ipo_calendar.py'}")

    had_previous = (dest / "ipo_schedule.ics").is_file()
    print(f"== 공모주 캘린더 발행 시작 (이전 배포본 {'있음' if had_previous else '없음'})")

    with tempfile.TemporaryDirectory(prefix="ipo-cal-") as tmp:
        stage = Path(tmp)
        built = run([sys.executable, str(ipo / "build_ipo_calendar.py"),
                     "--out-dir", str(stage), "--host", HOST, "--days", str(args.days)], ipo)
        for line in (built.stdout or "").strip().splitlines():
            print("  " + line)
        if built.returncode != 0 or not (stage / "ipo_schedule.ics").is_file():
            print("  !! 수집 실패:")
            print("  " + (built.stderr or "").strip().replace("\n", "\n  "))
            if had_previous:
                print("== 기존 배포본 유지 (수집 실패, 푸시는 계속)")
                return 0
            print("== 발행 실패 (기존 배포본 없음)")
            return 1

        checked = run([sys.executable, str(ipo / "verify_ics.py"), str(stage / "ipo_schedule.ics")], ipo)
        out_lines = (checked.stdout or "").strip().splitlines()
        print("  " + (out_lines[0] if out_lines else "ICS 검사 출력 없음"))
        if checked.returncode != 0:
            print("  !! ICS 검사 실패: " + (checked.stderr or "").strip())
            if had_previous:
                print("== 기존 배포본 유지 (검사 실패, 푸시는 계속)")
                return 0
            print("== 발행 실패 (기존 배포본 없음)")
            return 1

        fetched, kept, by_kind = summary(stage)
        if kept == 0:
            print("  !! 수집된 일정이 0건입니다 (사이트 개편 가능성)")
            if had_previous:
                print("== 기존 배포본 유지 (0건, 푸시는 계속)")
                return 0
            print("== 발행 실패 (기존 배포본 없음)")
            return 1

        # 최신 정상본을 프로젝트 디렉터리에도 남긴다(다음 실행의 기준·디버깅용)
        for rel in ARTIFACTS:
            (ipo / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(stage / rel, ipo / rel)

        dest.mkdir(parents=True, exist_ok=True)
        for rel in ARTIFACTS:
            (dest / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(stage / rel, dest / rel)
        print(f"  복사: {', '.join(ARTIFACTS)} → {dest}")

    print("  " + merge_sitemap(site))

    problems = verify_published(dest)
    if problems:
        for p in problems:
            print("  !! " + p)
        print("== 발행 실패 (복사 후 검증)")
        return 1

    kinds = " · ".join(f"{k} {v}" for k, v in sorted(by_kind.items()))
    print(f"  수집 {fetched}건 → 캘린더 {kept}건 ({kinds})")
    print(f"  라이브 예정: {SITE_URL}/{SLUG}/ · .ics {SITE_URL}/{SLUG}/ipo_schedule.ics")
    print("== 공모주 캘린더 발행 완료")
    return 0


if __name__ == "__main__":
    sys.exit(main())
