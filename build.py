#!/usr/bin/env python3
"""바다한입 정적 사이트 빌드 스크립트.

`data/` 의 JSON을 읽어 `site/` 에 배포 가능한 정적 사이트를 생성합니다.

    python3 update_data.py   # 먼저 데이터 갱신
    python3 build.py         # 사이트 생성
    python3 build.py --serve # 생성 후 로컬 미리보기(포트 8000)

환경변수
    SITE_URL            사이트 주소 (기본 https://badahanip.kr)
    BASE_PATH           하위 경로 배포용 (GitHub Pages 저장소 배포 시 "/repo-name")
    ADSENSE_CLIENT      예: ca-pub-1234567890123456 (없으면 광고 자리만 표시)
    COUPANG_PARTNER_ID  쿠팡파트너스 추적 ID (없으면 제휴 링크 미연결)
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SITE = ROOT / "site"
TPL = ROOT / "templates"
ASSETS = ROOT / "assets"
STATIC = ROOT / "static"   # 빌드가 지우지 않는 정적 파일(검색엔진 소유확인 파일 등)

sys.path.insert(0, str(ROOT / "tools"))
import tide as tide_mod  # noqa: E402

SITE_URL = os.environ.get("SITE_URL", "https://badahanip.kr").rstrip("/")
BASE_PATH = os.environ.get("BASE_PATH", "").rstrip("/")
ADSENSE_CLIENT = os.environ.get("ADSENSE_CLIENT", "").strip()
COUPANG_ID = os.environ.get("COUPANG_PARTNER_ID", "").strip()

BRAND = "바다한입"
TAGLINE = "전국 바다낚시 물때·포인트·금어기 자동 갱신"
BUILD_DAY = date.today()

REGION_NAME = {"seo": "서해안", "nam": "남해안", "dong": "동해안", "jeju": "제주"}
REGION_ORDER = ["seo", "nam", "dong", "jeju"]
WEEKDAY = ["월", "화", "수", "목", "금", "토", "일"]

NAV = [
    ("/", "오늘의 물때"),
    ("/tide/", "물때 계산기"),
    ("/points/", "포인트"),
    ("/fish/", "어종·금어기"),
    ("/rig/", "채비 추천"),
    ("/guide/closed-season/", "금어기 표"),
]


# ------------------------------------------------------------------ helpers
def load(name):
    return json.loads((DATA / name).read_text("utf-8"))


def u(path: str) -> str:
    """루트 기준 경로 + 배포 하위 경로."""
    if path.startswith("http"):
        return path
    return BASE_PATH + path


def abs_url(path: str) -> str:
    return SITE_URL + BASE_PATH + path


def ko_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.month}월 {d.day}일 ({WEEKDAY[d.weekday()]})"


def ko_date_short(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.month}/{d.day}({WEEKDAY[d.weekday()]})"


def height_text(v: float | None) -> str:
    if v is None:
        return "-"
    return f"{v:+.0f}cm"


def fmt_int(v, default="-"):
    if v is None:
        return default
    try:
        return f"{v:,.0f}" if float(v) == int(float(v)) else f"{v:,.1f}"
    except (TypeError, ValueError):
        return default


def main() -> int:
    ap = argparse.ArgumentParser(description="바다한입 정적 사이트 빌드")
    ap.add_argument("--serve", action="store_true", help="빌드 후 로컬 서버로 미리보기")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()

    points = load("points.json")
    species_data = load("species.json")
    stations_data = load("tide_stations.json")
    rig = load("rig_rules.json")
    live = load("live.json")
    tables = load("tide_tables.json")

    point_list = points["points"]
    species_list = species_data["species"]
    species_by = {s["slug"]: s for s in species_list}
    station_list = stations_data["stations"]
    station_by = {s["slug"]: s for s in station_list}
    point_by = {p["slug"]: p for p in point_list}

    month = live.get("month") or BUILD_DAY.month
    today_iso = live.get("data_date") or BUILD_DAY.isoformat()
    today_row = next((r for r in tables["muldae_days"] if r["date"] == today_iso), tables["muldae_days"][0])

    # 포인트 → 어종 인덱스
    points_by_species = defaultdict(list)
    points_by_station = defaultdict(list)
    for p in point_list:
        points_by_station[p["station"]].append(p)
        for sp in p["species"]:
            points_by_species[sp].append(p)

    # 포인트 상세에서 쓸 오늘의 조석 (관측소 series 첫 행)
    def station_row(slug, day=None):
        series = tables["stations"][slug]["series"]
        if day is None:
            return series[0]
        for row in series:
            if row[0] == day:
                return row
        return series[0]

    def station_events(slug, day=None):
        row = station_row(slug, day)
        return [{"type": e[0], "time": e[1], "height": e[2]} for e in row[5]]

    regions = live["regions"]

    env = Environment(
        loader=FileSystemLoader(str(TPL)),
        autoescape=select_autoescape(["html"]),
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.globals.update(
        brand=BRAND,
        tagline=TAGLINE,
        nav=NAV,
        base=BASE_PATH,
        year=BUILD_DAY.year,
        today_iso=today_iso,
        month=month,
        site_url=SITE_URL,
        adsense_client=ADSENSE_CLIENT,
        coupang_id=COUPANG_ID,
    )
    filters = {
        "u": u,
        "abs_url": abs_url,
        "ko_date": ko_date,
        "ko_date_short": ko_date_short,
        "height_text": height_text,
        "fmt_int": fmt_int,
        "tojson_ko": lambda x: json.dumps(x, ensure_ascii=False),
    }
    env.filters.update(filters)
    env.globals.update(filters)  # 템플릿에서 함수처럼 호출할 수 있게 함께 등록

    best_region = max(regions.values(), key=lambda r: r["score"] or 0)
    top_species_now = sorted(species_list, key=lambda s: -s["month_score"][month - 1])[:6]
    banned_now = [s for s in species_list if month in s["closed"]["months"]]
    top_points = sorted(
        [
            (live["points"].get(p["slug"], {}).get("index"), p)
            for p in point_list
            if live["points"].get(p["slug"], {}).get("index") is not None
        ],
        key=lambda t: -t[0],
    )[:6]

    site_ctx = {
        "regions": regions,
        "best_region": best_region,
        "top_species_now": top_species_now,
        "top_points": top_points,
        "banned_now": banned_now,
        "region_name": REGION_NAME,
        "region_order": REGION_ORDER,
        "stations": station_list,
        "station_by": station_by,
        "points": point_list,
        "point_by": point_by,
        "species": species_list,
        "species_by": species_by,
        "species_meta": species_data["meta"],
        "points_by_species": points_by_species,
        "rig": rig,
        "live": live,
        "tables": tables,
        "today_row": today_row,
        "station_row": station_row,
        "station_events": station_events,
        "muldae_days": tables["muldae_days"],
    }

    # ----------------------------------------------------------- 출력 폴더
    if SITE.exists():
        shutil.rmtree(SITE)
    (SITE / "data" / "tide").mkdir(parents=True)
    for sub in ["css", "js", "img"]:
        (SITE / "assets" / sub).mkdir(parents=True)
    shutil.copy(ASSETS / "css" / "style.css", SITE / "assets" / "css" / "style.css")
    shutil.copy(ASSETS / "js" / "app.js", SITE / "assets" / "js" / "app.js")
    if (ASSETS / "img").exists():
        for f in (ASSETS / "img").iterdir():
            if f.is_file():
                shutil.copy(f, SITE / "assets" / "img" / f.name)

    # ----------------------------------------------------------- 클라이언트 데이터
    site_json = {
        "brand": BRAND,
        "today": {
            "date": today_iso,
            "month": month,
            "muldae": today_row["name"],
            "phase": today_row["phase"],
        },
        "default_station": "incheon",
        "stations": [
            {
                "slug": s["slug"],
                "name": s["name"],
                "region": s["region"],
                "region_name": REGION_NAME[s["region"]],
                "lat": s["lat"],
                "lon": s["lon"],
            }
            for s in station_list
        ],
        "species": [
            {
                "slug": s["slug"],
                "name": s["name"],
                "presets": rig["species_map"].get(s["slug"], []),
                "closed_months": s["closed"]["months"],
                "closed_text": s["closed"]["text"],
                "min_size_cm": s["min_size_cm"],
                "size_note": s["size_note"],
                "month_score": s["month_score"],
            }
            for s in species_list
        ],
        "rig_presets": rig["presets"],
        "tide_advice": rig["tide_advice"],
    }
    (SITE / "data" / "site.json").write_text(
        json.dumps(site_json, ensure_ascii=False, separators=(",", ":")), "utf-8"
    )

    for slug, st in tables["stations"].items():
        payload = {
            "slug": slug,
            "name": st["name"],
            "region": st["region"],
            "source": st["source"],
            "accuracy": st["accuracy"],
            "today": today_iso,
            "series": st["series"],
        }
        (SITE / "data" / "tide" / f"{slug}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")), "utf-8"
        )
    (SITE / "data" / "live.json").write_text(
        json.dumps(live, ensure_ascii=False, separators=(",", ":")), "utf-8"
    )

    # ----------------------------------------------------------- 페이지 렌더
    pages = []

    def render(template: str, out_path: str, ctx: dict, *, url_path: str, title: str, desc: str, extra_ld=None):
        tpl = env.get_template(template)
        ld = [
            {
                "@context": "https://schema.org",
                "@type": "WebSite",
                "name": BRAND,
                "url": abs_url("/"),
                "description": TAGLINE,
                "inLanguage": "ko-KR",
            }
        ]
        if extra_ld:
            ld.extend(extra_ld if isinstance(extra_ld, list) else [extra_ld])
        html = tpl.render(
            **site_ctx,
            **ctx,
            page={
                "title": title,
                "desc": desc,
                "url": url_path,
                "canonical": abs_url(url_path),
                "jsonld": json.dumps(ld, ensure_ascii=False),
            },
        )
        target = SITE / out_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, "utf-8")
        pages.append({"path": url_path, "file": out_path, "title": title})

    # 홈
    render(
        "index.html",
        "index.html",
        {"active": "/"},
        url_path="/",
        title=f"{BRAND} — 전국 바다낚시 물때·출조지수·포인트·금어기 (오늘 {ko_date(today_iso)} {today_row['name']})",
        desc=f"{ko_date(today_iso)} 전국 바다 물때 {today_row['name']} {today_row['phase_label']}. "
        "서해·남해·동해·제주 포인트별 만조·간조 시각, 출조 지수, 월별 대상어종, 금어기·금지체장까지 한 번에 확인하세요.",
        extra_ld={
            "@context": "https://schema.org",
            "@type": "Dataset",
            "name": "전국 바다낚시 물때·출조지수 데이터",
            "description": "국립해양조사원 조석 조화상수와 Open-Meteo 해양·기상 데이터로 매일 갱신되는 전국 물때·포인트 데이터",
            "isAccessibleForFree": True,
            "creator": {"@type": "Organization", "name": BRAND},
            "dateModified": live["generated_at"],
        },
    )

    # 물때 계산기
    render(
        "tide.html",
        "tide/index.html",
        {"active": "/tide/", "default_station": station_by["incheon"], "default_rows": tables["stations"]["incheon"]["series"][:10]},
        url_path="/tide/",
        title=f"물때 계산기 — 관측소별 만조·간조 시각 (오늘 {ko_date(today_iso)})",
        desc="22개 조석 관측소의 만조·간조 시각을 날짜별로 계산합니다. 사리·조금 물때와 조차까지 한 화면에서 확인하고 출조 시간을 정하세요.",
        extra_ld={
            "@context": "https://schema.org",
            "@type": "WebApplication",
            "name": "물때 계산기",
            "applicationCategory": "UtilitiesApplication",
            "operatingSystem": "Web",
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"},
        },
    )

    for st in station_list:
        slug = st["slug"]
        st_rows = tables["stations"][slug]
        render(
            "tide_station.html",
            f"tide/{slug}/index.html",
            {
                "active": "/tide/",
                "station": st,
                "series": st_rows["series"][:21],
                "accuracy": st_rows["accuracy"],
                "note": st_rows["note"],
                "points_here": points_by_station.get(slug, []),
            },
            url_path=f"/tide/{slug}/",
            title=f"{st['name']} 물때표 — 만조·간조 시각·조차 (3주)",
            desc=f"{st['name']} 앞바다 물때표. 오늘 {today_row['name']} {today_row['phase_label']}, "
            f"3주간 만조·간조 시각과 조차를 날짜별로 정리했습니다.",
        )

    # 포인트 목록
    render(
        "points.html",
        "points/index.html",
        {"active": "/points/"},
        url_path="/points/",
        title=f"전국 바다낚시 포인트 {len(point_list)}곳 — 갯바위·방파제·선상",
        desc="서해안·남해안·동해안·제주 주요 낚시 포인트의 특징, 대상어, 계절, 오늘 출조 지수를 한 번에 비교하세요.",
        extra_ld={
            "@context": "https://schema.org",
            "@type": "ItemList",
            "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "name": p["name"], "url": abs_url(f"/points/{p['slug']}/")}
                for i, p in enumerate(point_list[:30])
            ],
        },
    )

    # 포인트 상세
    for p in point_list:
        st = station_by[p["station"]]
        top_species = sorted(
            [species_by[s] for s in p["species"] if s in species_by],
            key=lambda s: -s["month_score"][month - 1],
        )
        nearby = [q for q in points_by_station[p["station"]] if q["slug"] != p["slug"]][:4]
        banned = [s for s in top_species if month in s["closed"]["months"]]
        render(
            "point.html",
            f"points/{p['slug']}/index.html",
            {
                "active": "/points/",
                "point": p,
                "station": st,
                "point_species": top_species,
                "nearby": nearby,
                "events": station_events(p["station"]),
                "range_cm": station_row(p["station"])[4],
                "muldae": station_row(p["station"])[2],
                "phase": station_row(p["station"])[3],
                "live_point": live["points"].get(p["slug"], {}),
                "point_banned": banned,
                "week_rows": tables["stations"][p["station"]]["series"][:7],
            },
            url_path=f"/points/{p['slug']}/",
            title=f"{p['name']} 낚시 — 물때·대상어·오늘 출조지수",
            desc=f"{p['name']}({p['subregion']}) 낚시 정보. "
            f"오늘 물때 {station_row(p['station'])[2]}, 만조·간조 시각, 주요 대상어 "
            f"{', '.join(s['name'] for s in top_species[:3]) or '정보 없음'}.",
            extra_ld={
                "@context": "https://schema.org",
                "@type": "Place",
                "name": p["name"],
                "description": p["description"],
                "address": {"@type": "PostalAddress", "addressRegion": "대한민국", "addressLocality": p["subregion"]},
                "geo": {"@type": "GeoCoordinates", "latitude": p["lat"], "longitude": p["lon"]},
            },
        )

    # 권역 허브
    for key in REGION_ORDER:
        rpoints = [p for p in point_list if p["region"] == key]
        rstations = [s for s in station_list if s["region"] == key]
        rspecies = [s for s in species_list if key in s["regions"]]
        main_station = rstations[0]["slug"] if rstations else "incheon"
        render(
            "region.html",
            f"region/{key}/index.html",
            {
                "active": "/points/",
                "region_key": key,
                "region": regions[key],
                "region_points": rpoints,
                "rstations": rstations,
                "rspecies": sorted(rspecies, key=lambda s: -s["month_score"][month - 1]),
                "main_station": station_by[main_station],
                "week_rows": tables["stations"][main_station]["series"][:7],
            },
            url_path=f"/region/{key}/",
            title=f"{REGION_NAME[key]} 바다낚시 포인트·물때·대상어 ({ko_date(today_iso)})",
            desc=f"{REGION_NAME[key]} {len(rpoints)}개 포인트, 오늘 출조 지수 {regions[key]['score']}점, "
            f"이번 달 주요 대상어와 물때를 정리했습니다.",
        )

    # 어종 목록/상세
    render(
        "fish_list.html",
        "fish/index.html",
        {"active": "/fish/"},
        url_path="/fish/",
        title=f"어종별 금어기·금지체장·시즌 총정리 ({month}월 기준)",
        desc="감성돔·우럭·광어·대구 등 바다낚시 주요 어종의 금어기, 금지체장, 월별 시즌, 추천 채비를 법령 기준으로 정리했습니다.",
    )

    for sp in species_list:
        sp_points = points_by_species.get(sp["slug"], [])
        render(
            "fish.html",
            f"fish/{sp['slug']}/index.html",
            {
                "active": "/fish/",
                "fish": sp,
                "fish_points": sp_points[:12],
                "fish_banned": month in sp["closed"]["months"],
                "presets": [x for x in rig["presets"] if x["slug"] in rig["species_map"].get(sp["slug"], [])],
            },
            url_path=f"/fish/{sp['slug']}/",
            title=f"{sp['name']} 금어기·금지체장·시즌·채비 ({sp['size_note']})",
            desc=f"{sp['name']} 금어기 {sp['closed']['text']}, 금지체장 {sp['size_note']}. "
            f"월별 시즌과 추천 채비, 잘 나오는 포인트를 함께 정리했습니다.",
        )

    # 채비 추천 계산기
    render(
        "rig.html",
        "rig/index.html",
        {"active": "/rig/"},
        url_path="/rig/",
        title="채비 추천 계산기 — 어종·계절·물때별 낚싯대·릴·봉돌",
        desc="어종과 계절, 물때를 고르면 낚싯대·릴·줄·봉돌·바늘·미끼 조합과 물때별 공략법을 보여줍니다.",
    )

    # 가이드
    render(
        "guide_closed.html",
        "guide/closed-season/index.html",
        {"active": "/guide/closed-season/"},
        url_path="/guide/closed-season/",
        title=f"금어기·금지체장 전체 표 (수산자원관리법 시행령 기준, {month}월 적용)",
        desc="어종별 금어기 기간과 금지체장을 법령 원문 기준으로 정리했습니다. 월별 금어 어종 달력과 지역별 단서까지 확인하세요.",
        extra_ld={
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": "감성돔 금어기는 언제인가요?",
                    "acceptedAnswer": {"@type": "Answer", "text": "수산자원관리법 시행령 별표1에 따라 5월 1일부터 5월 31일까지입니다."},
                },
                {
                    "@type": "Question",
                    "name": "금지체장 이하 어종은 어떻게 해야 하나요?",
                    "acceptedAnswer": {"@type": "Answer", "text": "즉시 방류해야 합니다. 금지체장은 어류 전장, 게 두흉갑장, 조개 각장 기준입니다."},
                },
                {
                    "@type": "Question",
                    "name": "낚시에도 금어기가 적용되나요?",
                    "acceptedAnswer": {"@type": "Answer", "text": "네. 낚시 관리 및 육성법 시행령 제3조가 수산자원관리법 시행령 별표1·별표2를 준용합니다."},
                },
            ],
        },
    )
    render(
        "guide_tide.html",
        "guide/tide/index.html",
        {"active": "/tide/"},
        url_path="/guide/tide/",
        title="물때 읽는 법 — 사리·조금, 만조·간조, 조차 계산 원리",
        desc="물때 1~15물의 뜻과 사리·조금 구분, 만조·간조 시각이 어떻게 계산되는지, 그리고 이 사이트의 계산 정확도와 한계를 설명합니다.",
    )
    render(
        "guide_safety.html",
        "guide/safety/index.html",
        {"active": "/points/"},
        url_path="/guide/safety/",
        title="갯바위·방파제 안전 수칙 — 출조 전 체크리스트",
        desc="갯바위·테트라포드·방파제에서 사고를 줄이는 체크리스트. 물때·파고·너울 확인과 고립 대비 요령을 정리했습니다.",
    )

    # 정적 문서
    render(
        "page.html",
        "about/index.html",
        {
            "active": "/",
            "heading": "바다한입 소개",
            "body": """
            <p><strong>바다한입</strong>은 유튜브 채널 바다한입이 운영하는 전국 바다낚시 정보 사이트입니다.
            서해·남해·동해·제주 주요 포인트의 물때와 출조 지수, 어종별 금어기·금지체장을 매일 자동으로 갱신합니다.</p>
            <h2>무엇을 볼 수 있나요</h2>
            <ul>
              <li><strong>오늘의 물때</strong> — 전국 22개 조석 관측소 기준 만조·간조 시각과 조차</li>
              <li><strong>출조 지수</strong> — 파고·바람·수온·물때를 합산한 0~100점 지표</li>
              <li><strong>포인트 DB</strong> — 52개 워킹·선상 포인트의 특징, 대상어, 계절, 주의사항</li>
              <li><strong>금어기·금지체장</strong> — 수산자원관리법 시행령 원문 기준 정리</li>
              <li><strong>채비 추천</strong> — 어종·계절·물때에 맞는 장비 조합</li>
            </ul>
            <h2>데이터 출처</h2>
            <ul>
              <li>조석 조화상수: 국립해양조사원 관측자료를 조화분석한 공개 논문값 + 인접 관측소 유추값</li>
              <li>파고·수온·바람·기온: Open-Meteo 해양·기상 API (CC BY 4.0)</li>
              <li>음력·물때: 한국천문연구원 음양력</li>
              <li>금어기·금지체장: 수산자원관리법 시행령 별표1·별표2, 해양수산부 고시</li>
            </ul>
            <p class="notice">이 사이트의 물때·조석 정보는 참고용 예측값입니다. 실제 출조와 안전 판단은
            국립해양조사원 조석예보와 기상청 특보를 확인하세요.</p>
            """,
        },
        url_path="/about/",
        title="바다한입 소개 — 데이터 출처와 운영 방식",
        desc="바다한입은 유튜브 채널 바다한입이 운영하는 전국 바다낚시 정보 사이트입니다. 어떤 데이터로 물때·출조지수·금어기 정보를 만들고 매일 자동 갱신하는지 소개합니다.",
    )
    render(
        "page.html",
        "privacy/index.html",
        {
            "active": "/",
            "heading": "개인정보처리방침",
            "body": """
            <p>바다한입은 회원가입 없이 이용할 수 있으며, 이름·전화번호 같은 개인정보를 직접 수집하지 않습니다.</p>
            <h2>1. 수집하는 정보</h2>
            <ul>
              <li>서버 접속 기록(IP, 브라우저 정보, 접속 시각) — 통계·보안 목적</li>
              <li>브라우저 저장소(sessionStorage) — 물때 계산기에서 고른 관측소를 기억하기 위한 임시 값. 창을 닫으면 사라집니다.</li>
            </ul>
            <h2>2. 광고와 쿠키</h2>
            <p>이 사이트는 Google AdSense와 쿠팡파트너스 제휴를 통해 수익을 얻습니다.
            Google을 비롯한 제3자 광고 사업자는 쿠키를 사용해 이용자의 관심에 기반한 광고를 표시할 수 있습니다.
            Google의 광고 쿠키 사용에 대한 자세한 내용과 거부 방법은
            <a href="https://policies.google.com/technologies/ads" rel="nofollow noopener" target="_blank">Google 광고 정책</a>에서 확인할 수 있습니다.</p>
            <p>제휴 링크를 통해 상품을 구매하면 사이트 운영자가 일정액의 수수료를 받을 수 있으며, 구매 가격은 달라지지 않습니다.</p>
            <h2>3. 데이터 출처 표시</h2>
            <p>기상·해양 정보는 Open-Meteo, 조석 정보는 국립해양조사원 자료를 기반으로 합니다.</p>
            <h2>4. 문의</h2>
            <p>개인정보 관련 문의는 <a href="/contact/">문의 페이지</a>를 이용해 주세요.</p>
            """,
        },
        url_path="/privacy/",
        title="개인정보처리방침",
        desc="바다한입의 개인정보 수집 항목과 보관 기간, Google AdSense·쿠팡파트너스 광고 쿠키 고지, 데이터 출처(Open-Meteo·국립해양조사원)를 안내합니다.",
    )
    render(
        "page.html",
        "contact/index.html",
        {
            "active": "/",
            "heading": "문의",
            "body": """
            <p>사이트 오류 제보, 데이터 정정 요청, 제휴·광고 문의는 아래로 보내주세요.</p>
            <ul>
              <li>이메일: <a href="mailto:hello@badahanip.kr">hello@badahanip.kr</a> (도메인 연결 후 사용)</li>
              <li>유튜브 채널 <strong>바다한입</strong> 댓글로도 받습니다.</li>
            </ul>
            <p class="notice">금어기·금지체장 정보는 법령 개정으로 바뀔 수 있습니다.
            정정이 필요한 부분을 알려주시면 확인 후 바로 반영하겠습니다.</p>
            """,
        },
        url_path="/contact/",
        title="문의 — 오류 제보·데이터 정정",
        desc="바다한입 사이트 오류 제보와 금어기·물때·포인트 데이터 정정 요청, 제휴 및 광고 문의 창구를 안내합니다. 확인 후 반영해 드립니다.",
    )

    # ----------------------------------------------------------- 정적 파일
    (SITE / "404.html").write_text(
        env.get_template("page.html").render(
            **site_ctx,
            active="/",
            heading="페이지를 찾을 수 없습니다",
            body='<p>주소가 바뀌었거나 삭제된 페이지입니다. <a href="' + u("/") + '">오늘의 물때</a>로 돌아가거나 '
            '<a href="' + u("/points/") + '">포인트 목록</a>에서 찾아보세요.</p>',
            page={"title": "404 — 페이지를 찾을 수 없습니다", "desc": "요청하신 페이지를 찾을 수 없습니다. 오늘의 물때와 전국 포인트 목록으로 이동해 원하는 정보를 확인하세요.",
                  "url": "/404.html", "canonical": abs_url("/"), "jsonld": "[]"},
        ),
        "utf-8",
    )

    (SITE / "robots.txt").write_text(
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /data/\n"
        "\n"
        f"Sitemap: {abs_url('/sitemap.xml')}\n",
        "utf-8",
    )

    # ads.txt — ADSENSE_CLIENT(ca-pub-...)가 있으면 그 pub-id로 자동 반영
    ads_pub = ADSENSE_CLIENT[3:] if ADSENSE_CLIENT.startswith("ca-") else ADSENSE_CLIENT
    ads_pub = ads_pub.strip() or "pub-0000000000000000"
    if ads_pub.isdigit():
        ads_pub = "pub-" + ads_pub
    (SITE / "ads.txt").write_text(
        ("" if ADSENSE_CLIENT else "# Google AdSense 승인 후 발급받은 pub-id 로 아래 줄을 교체하세요.\n")
        + f"google.com, {ads_pub}, DIRECT, f08c47fec0942fa0\n",
        "utf-8",
    )

    (SITE / ".nojekyll").write_text("", "utf-8")

    (SITE / "_headers").write_text(
        "/*\n"
        "  X-Content-Type-Options: nosniff\n"
        "  Referrer-Policy: strict-origin-when-cross-origin\n"
        "/data/*\n"
        "  Cache-Control: public, max-age=1800\n"
        "/assets/*\n"
        "  Cache-Control: public, max-age=604800\n",
        "utf-8",
    )

    # sitemap
    urls = []
    for pg in pages:
        priority = "1.0" if pg["path"] == "/" else ("0.9" if pg["path"].count("/") <= 2 else "0.7")
        urls.append(
            f"  <url>\n    <loc>{abs_url(pg['path'])}</loc>\n"
            f"    <lastmod>{BUILD_DAY.isoformat()}</lastmod>\n"
            f"    <changefreq>{'daily' if pg['path'] in ('/', '/tide/') else 'weekly'}</changefreq>\n"
            f"    <priority>{priority}</priority>\n  </url>"
        )
    (SITE / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n",
        "utf-8",
    )

    # ----------------------------------------------------------- 요약
    total_bytes = sum(f.stat().st_size for f in SITE.rglob("*") if f.is_file())
    print(f"빌드 완료: {len(pages)}개 페이지, 파일 {sum(1 for f in SITE.rglob('*') if f.is_file())}개, "
          f"{total_bytes / 1024 / 1024:.2f} MB")
    print(f"  · 출력 폴더: {SITE}")
    print(f"  · 사이트 주소: {SITE_URL}{BASE_PATH}")
    if not ADSENSE_CLIENT:
        print("  · AdSense 클라이언트 ID 없음 — 광고 자리는 안내 박스로 표시")
    if not COUPANG_ID:
        print("  · 쿠팡파트너스 ID 없음 — 장비 카드는 체크리스트로만 표시")

    # ----------------------------------------------------------- 정적 파일(소유확인·광고 인증 등)
    # build.py 가 site/ 를 통째로 지우고 다시 만들기 때문에, static/ 아래 파일(예: Google
    # Search Console 소유확인 google*.html)이 다음 05:10 배포에서 사라지지 않도록 매 빌드 끝에 복사한다.
    if STATIC.is_dir():
        shutil.copytree(STATIC, SITE, dirs_exist_ok=True)
        for f in sorted(STATIC.iterdir()):
            if f.is_file():
                print(f"  · 정적 파일 배포: /{f.name}")

    (SITE / "build-info.json").write_text(
        json.dumps(
            {
                "built_at": datetime.now().isoformat(timespec="seconds"),
                "pages": len(pages),
                "site_url": SITE_URL,
                "base_path": BASE_PATH,
                "adsense": bool(ADSENSE_CLIENT),
                "coupang": bool(COUPANG_ID),
                "data_generated_at": live["generated_at"],
                "list": pages,
            },
            ensure_ascii=False,
            indent=1,
        ),
        "utf-8",
    )

    if args.serve:
        import http.server
        import socketserver

        os.chdir(SITE)
        handler = http.server.SimpleHTTPRequestHandler
        with socketserver.TCPServer(("127.0.0.1", args.port), handler) as httpd:
            print(f"  · http://127.0.0.1:{args.port} 에서 미리보기 (Ctrl+C 종료)")
            httpd.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
