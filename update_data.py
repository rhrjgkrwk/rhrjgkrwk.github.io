#!/usr/bin/env python3
"""바다한입 웹 데이터 자동 갱신 스크립트.

매일 한 번 실행하면 아래를 다시 계산해 `data/` 아래 JSON을 갱신합니다.

1) 조석표(tide_tables.json) : 천문 계산 + 관측소 조화상수로 앞으로 N일 만조·간조 시각, 조차, 물때
2) 실시간 해양·기상(live.json): Open-Meteo 해양/날씨 API(인증키 불필요)로 파고·수온·바람·기온
3) 출조 지수                : 파고·바람·수온·물때를 합산한 0~100점 지수와 권역별 추천 대상어

사용 예
    python3 update_data.py                # 90일치 갱신
    python3 update_data.py --days 30
    python3 update_data.py --no-network    # 네트워크 없이 조석표만 갱신

선택 사항: 국립해양조사원 조석예보 오픈API(공공데이터포털, 무료) 인증키를 환경변수
`KHOA_API_KEY` 에 넣으면 공식 예보 시각으로 대체합니다. 키가 없으면 자체 계산값을 씁니다.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT / "tools"))

import tide  # noqa: E402

KST = tide.KST
UA = "badahanip-web/1.0 (tide-data-refresh; contact: site-owner@example.com)"

REGIONS = {
    "seo": {"name": "서해안", "center": (36.6, 126.3), "desc": "인천·태안·군산·목포"},
    "nam": {"name": "남해안", "center": (34.8, 128.0), "desc": "여수·통영·거제·부산"},
    "dong": {"name": "동해안", "center": (37.2, 129.2), "desc": "포항·울진·삼척·속초"},
    "jeju": {"name": "제주", "center": (33.45, 126.55), "desc": "제주시·서귀포·성산"},
}

WEATHER_TEXT = {
    0: "맑음", 1: "대체로 맑음", 2: "구름조금", 3: "흐림",
    45: "안개", 48: "안개", 51: "이슬비", 53: "이슬비", 55: "이슬비",
    61: "비", 63: "비", 65: "강한 비", 66: "어는 비", 67: "어는 비",
    71: "눈", 73: "눈", 75: "많은 눈", 77: "싸락눈",
    80: "소나기", 81: "소나기", 82: "강한 소나기",
    95: "뇌우", 96: "뇌우·우박", 99: "뇌우·우박",
}


# ------------------------------------------------------------------ 유틸
def load(name: str) -> dict:
    return json.loads((DATA / name).read_text("utf-8"))


def save(name: str, payload: dict) -> None:
    path = DATA / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  · {name} 저장 ({path.stat().st_size / 1024:.1f} KB)")


def fetch_json(url: str, timeout: int = 30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode("utf-8"))


# ------------------------------------------------------------------ 해양/기상
def fetch_marine(stations: list[dict], days: int = 3) -> dict:
    lats = ",".join(f"{s['lat']:.4f}" for s in stations)
    lons = ",".join(f"{s['lon']:.4f}" for s in stations)
    url = (
        "https://marine-api.open-meteo.com/v1/marine"
        f"?latitude={lats}&longitude={lons}"
        "&hourly=wave_height,wave_period,sea_surface_temperature"
        f"&forecast_days={days}&timezone=Asia%2FSeoul"
    )
    data = fetch_json(url)
    if isinstance(data, dict):
        data = [data]
    out = {}
    for station, block in zip(stations, data):
        out[station["slug"]] = block.get("hourly", {})
    return out


def fetch_weather(stations: list[dict], days: int = 3) -> dict:
    lats = ",".join(f"{s['lat']:.4f}" for s in stations)
    lons = ",".join(f"{s['lon']:.4f}" for s in stations)
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lats}&longitude={lons}"
        "&hourly=temperature_2m,wind_speed_10m,wind_gusts_10m,precipitation_probability,weather_code"
        "&daily=sunrise,sunset"
        f"&forecast_days={days}&timezone=Asia%2FSeoul"
    )
    data = fetch_json(url)
    if isinstance(data, dict):
        data = [data]
    out = {}
    for station, block in zip(stations, data):
        out[station["slug"]] = {"hourly": block.get("hourly", {}), "daily": block.get("daily", {})}
    return out


# ------------------------------------------------------------------ 지수 계산
def _avg(values):
    vals = [v for v in values if isinstance(v, (int, float))]
    return sum(vals) / len(vals) if vals else None


def _max(values):
    vals = [v for v in values if isinstance(v, (int, float))]
    return max(vals) if vals else None


def fishing_index(wave_m, wind_kmh, sst_c, phase) -> dict:
    """파고·바람·수온·물때를 합산한 0~100 출조 지수."""
    score = 0.0
    detail = {}

    if wave_m is None:
        w = 22.0
        detail["wave"] = "파고 정보 없음"
    elif wave_m <= 0.3:
        w = 38.0
        detail["wave"] = f"{wave_m:.1f}m 잔잔"
    elif wave_m <= 0.6:
        w = 32.0
        detail["wave"] = f"{wave_m:.1f}m 무난"
    elif wave_m <= 1.0:
        w = 22.0
        detail["wave"] = f"{wave_m:.1f}m 다소 높음"
    elif wave_m <= 1.5:
        w = 10.0
        detail["wave"] = f"{wave_m:.1f}m 높음(갯바위 위험)"
    else:
        w = 0.0
        detail["wave"] = f"{wave_m:.1f}m 매우 높음(출조 비권장)"
    score += w

    if wind_kmh is None:
        v = 18.0
        detail["wind"] = "바람 정보 없음"
    elif wind_kmh <= 12:
        v = 27.0
        detail["wind"] = f"{wind_kmh:.0f}km/h 약함"
    elif wind_kmh <= 20:
        v = 22.0
        detail["wind"] = f"{wind_kmh:.0f}km/h 보통"
    elif wind_kmh <= 30:
        v = 13.0
        detail["wind"] = f"{wind_kmh:.0f}km/h 다소 강함"
    elif wind_kmh <= 42:
        v = 5.0
        detail["wind"] = f"{wind_kmh:.0f}km/h 강함"
    else:
        v = 0.0
        detail["wind"] = f"{wind_kmh:.0f}km/h 매우 강함"
    score += v

    if sst_c is None:
        t = 9.0
        detail["sst"] = "수온 정보 없음"
    else:
        t = 15.0 * math.exp(-((sst_c - 18.0) / 9.0) ** 2)
        detail["sst"] = f"{sst_c:.1f}℃"
    score += t

    p = {"사리": 20.0, "중물": 18.0, "조금": 12.0}.get(phase, 12.0)
    detail["tide"] = {"사리": "사리(조류 강함)", "중물": "중물", "조금": "조금(조류 약함)"}.get(phase, "-")
    score += p

    score = round(min(score, 100))
    if score >= 85:
        grade, color = "최상", "great"
    elif score >= 70:
        grade, color = "좋음", "good"
    elif score >= 55:
        grade, color = "보통", "fair"
    else:
        grade, color = "아쉬움", "poor"
    return {"score": score, "grade": grade, "color": color, "detail": detail}


def daily_slice(hourly: dict, key: str, day: date, hours=None) -> list:
    times = hourly.get("time", [])
    vals = hourly.get(key, [])
    out = []
    for t, v in zip(times, vals):
        if not t.startswith(day.isoformat()):
            continue
        hh = int(t[11:13])
        if hours and hh not in hours:
            continue
        out.append(v)
    return out


# ------------------------------------------------------------------ 공식 조석예보(선택)
def khoa_official(station: dict, day: date, key: str):
    """국립해양조사원 조석예보(고·저조) 오픈API. 키가 없으면 None."""
    if not key:
        return None
    obs = station.get("khoa_code")
    if not obs:
        return None
    params = urllib.parse.urlencode(
        {
            "serviceKey": key,
            "obsCode": obs,
            "reqDate": day.strftime("%Y%m%d"),
            "type": "json",
            "numOfRows": 20,
            "pageNo": 1,
        }
    )
    url = "https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService?" + params
    try:
        data = fetch_json(url, timeout=20)
    except Exception as exc:  # 네트워크/키 문제는 치명적이지 않다
        print(f"    ! 공식 조석예보 조회 실패({station['slug']}): {exc}")
        return None
    items = (
        data.get("response", {}).get("body", {}).get("items", {}).get("item", [])
        if isinstance(data, dict)
        else []
    )
    events = []
    for it in items:
        t = str(it.get("predcDt", ""))
        level = it.get("predcTideLevel") or it.get("tideLevel")
        kind = str(it.get("extrmSe", ""))
        if len(t) < 12:
            continue
        events.append(
            {
                "type": "high" if "고" in kind or kind in ("1", "H") else "low",
                "time": f"{t[8:10]}:{t[10:12]}",
                "height_cm": round(float(level), 1) if level not in (None, "") else None,
                "official": True,
            }
        )
    return events or None


# ------------------------------------------------------------------ 메인
def main() -> int:
    ap = argparse.ArgumentParser(description="바다한입 웹 데이터 갱신")
    ap.add_argument("--days", type=int, default=90, help="조석표 생성 일수(기본 90)")
    ap.add_argument("--no-network", action="store_true", help="네트워크 호출 없이 조석표만 갱신")
    args = ap.parse_args()

    now = datetime.now(KST)
    today = now.date()
    points = load("points.json")["points"]
    stations = load("tide_stations.json")["stations"]
    species = load("species.json")["species"]
    sp_by_slug = {s["slug"]: s for s in species}

    print(f"[1/4] 조석표 계산 — {len(stations)}개 관측소 × {args.days}일")
    tables = {}
    for st in stations:
        tables[st["slug"]] = tide.build_series(st, today, args.days)
    print(f"  · 만조·간조 {sum(len(v) for v in tables.values())}건 계산")

    muldae_days = [
        dict(date=(today + timedelta(days=i)).isoformat(), **tide.muldae_info(today + timedelta(days=i)))
        for i in range(args.days)
    ]

    # 관측소별 대표 포인트 수
    point_count = {}
    for p in points:
        point_count[p["station"]] = point_count.get(p["station"], 0) + 1

    def compact(st):
        rows = []
        for row in tables[st["slug"]]:
            rows.append(
                [
                    row["date"],
                    row["muldae"],
                    row["name"],
                    row["phase"],
                    row["range_cm"],
                    [
                        [e["type"][0].upper(), e["time"], round(e["height_cm"] or 0, 1)]
                        for e in row["events"]
                    ],
                ]
            )
        return rows

    payload_tables = {
        "generated_at": now.isoformat(timespec="seconds"),
        "start_date": today.isoformat(),
        "days": args.days,
        "stations": {
            st["slug"]: {
                "name": st["name"],
                "region": st["region"],
                "lat": st["lat"],
                "lon": st["lon"],
                "source": st["source"],
                "accuracy": "공표 조화상수 기반" if st["source"] == "published" else "인근 관측소 유추(±30분)",
                "note": st.get("note", ""),
                "points": point_count.get(st["slug"], 0),
                "series": compact(st),
            }
            for st in stations
        },
        "muldae_days": muldae_days,
    }
    save("tide_tables.json", payload_tables)

    print("[2/4] 해양·기상 데이터 수집 (Open-Meteo)")
    marine, weather, network_error = {}, {}, None
    if args.no_network:
        network_error = "--no-network 옵션으로 건너뜀"
    else:
        try:
            marine = fetch_marine(stations, days=3)
            print(f"  · 해양(파고·수온) {len(marine)}지점")
        except Exception as exc:
            network_error = f"해양 API 실패: {exc}"
            print("  !", network_error)
        try:
            weather = fetch_weather(stations, days=3)
            print(f"  · 기상(바람·기온) {len(weather)}지점")
        except Exception as exc:
            network_error = (network_error + " / " if network_error else "") + f"기상 API 실패: {exc}"
            print("  !", network_error)

    print("[3/4] 출조 지수·권역 요약 계산")
    khoa_key = os.environ.get("KHOA_API_KEY", "").strip()
    if khoa_key:
        print("  · KHOA_API_KEY 감지 — 공식 조석예보로 대체 시도")
    else:
        print("  · KHOA_API_KEY 없음 — 자체 계산값 사용")

    station_live = {}
    for st in stations:
        slug = st["slug"]
        m = marine.get(slug, {})
        w = weather.get(slug, {}).get("hourly", {})
        daily = weather.get(slug, {}).get("daily", {})
        md_today = tide.muldae_info(today)
        day_wave = _max(daily_slice(m, "wave_height", today, hours=range(5, 20)))
        day_wind = _max(daily_slice(w, "wind_speed_10m", today, hours=range(5, 20)))
        day_sst = _avg(daily_slice(m, "sea_surface_temperature", today, hours=range(6, 19)))
        day_air = _avg(daily_slice(w, "temperature_2m", today, hours=range(6, 19)))
        day_precip = _max(daily_slice(w, "precipitation_probability", today, hours=range(6, 19)))
        codes = daily_slice(w, "weather_code", today, hours=[12])
        code = int(codes[0]) if codes and isinstance(codes[0], (int, float)) else 0

        entry = {
            "name": st["name"],
            "region": st["region"],
            "wave_m": round(day_wave, 2) if day_wave is not None else None,
            "wave_period_s": None,
            "sst_c": round(day_sst, 1) if day_sst is not None else None,
            "air_c": round(day_air, 1) if day_air is not None else None,
            "wind_kmh": round(day_wind, 1) if day_wind is not None else None,
            "precip_prob": day_precip,
            "weather": WEATHER_TEXT.get(code, "-"),
            "weather_code": code,
            "sunrise": (daily.get("sunrise") or [None])[0],
            "sunset": (daily.get("sunset") or [None])[0],
            "muldae": md_today["name"],
            "phase": md_today["phase"],
            "phase_label": md_today["phase_label"],
        }
        entry["index"] = fishing_index(entry["wave_m"], entry["wind_kmh"], entry["sst_c"], md_today["phase"])

        # 공식 조석예보가 있으면 대체
        official = khoa_official(st, today, khoa_key)
        if official:
            tables[slug][0]["events"] = official
            tables[slug][0]["official"] = True

        station_live[slug] = entry

    regions = {}
    month = today.month
    for key, info in REGIONS.items():
        st_slugs = [s["slug"] for s in stations if s["region"] == key]
        entries = [station_live[s] for s in st_slugs if s in station_live]
        scores = [e["index"]["score"] for e in entries]
        avg_score = round(sum(scores) / len(scores)) if scores else None
        avg_wave = _avg([e["wave_m"] for e in entries])
        avg_sst = _avg([e["sst_c"] for e in entries])
        avg_wind = _avg([e["wind_kmh"] for e in entries])
        # 권역 추천 대상어: 이번 달 점수가 높은 순
        cand = [
            s
            for s in species
            if key in s["regions"] and s["month_score"][month - 1] >= 2
        ]
        cand.sort(key=lambda s: (-s["month_score"][month - 1], s["name"]))
        best = [
            {
                "slug": s["slug"],
                "name": s["name"],
                "score": s["month_score"][month - 1],
                "banned": bool(s["closed"]["months"]) and month in s["closed"]["months"],
            }
            for s in cand[:5]
        ]
        grade = entries[0]["index"]["grade"] if entries else "-"
        regions[key] = {
            "name": info["name"],
            "desc": info["desc"],
            "score": avg_score,
            "grade": grade,
            "wave_m": round(avg_wave, 2) if avg_wave is not None else None,
            "sst_c": round(avg_sst, 1) if avg_sst is not None else None,
            "wind_kmh": round(avg_wind, 1) if avg_wind is not None else None,
            "stations": st_slugs,
            "best_species": best,
        }
        print(
        f"  · {info['name']}: 지수 {avg_score} ({grade}) · 파고 {regions[key]['wave_m']}m"
        f" · 수온 {regions[key]['sst_c']}℃ · 바람 {regions[key]['wind_kmh']}km/h"
    )

    # 포인트별 오늘 요약(상위 3 어종)
    point_live = {}
    for p in points:
        st = station_live.get(p["station"], {})
        top = sorted(
            [sp_by_slug[s] for s in p["species"] if s in sp_by_slug],
            key=lambda s: -s["month_score"][month - 1],
        )[:3]
        point_live[p["slug"]] = {
            "index": st.get("index", {}).get("score"),
            "grade": st.get("index", {}).get("grade"),
            "wave_m": st.get("wave_m"),
            "sst_c": st.get("sst_c"),
            "wind_kmh": st.get("wind_kmh"),
            "muldae": st.get("muldae"),
            "phase": st.get("phase"),
            "top_species": [{"slug": s["slug"], "name": s["name"]} for s in top],
        }

    payload_live = {
        "generated_at": now.isoformat(timespec="seconds"),
        "data_date": today.isoformat(),
        "month": month,
        "sources": [
            {
                "name": "Open-Meteo 해양·기상 API (파고·수온·바람·기온)",
                "url": "https://open-meteo.com/",
                "license": "CC BY 4.0 / 비상업 무료 한도",
            },
            {
                "name": "국립해양조사원 조석예보(고·저조) — 공식 예보 대조·대체용",
                "url": "https://www.data.go.kr/data/15156018/openapi.do",
                "license": "공공누리 제1유형(출처표시)",
            },
            {
                "name": "한국천문연구원 음양력(물때 산출)",
                "url": "https://www.kasi.re.kr/",
                "license": "공공저작물",
            },
        ],
        "network_error": network_error,
        "official_tide_used": bool(khoa_key),
        "regions": regions,
        "stations": station_live,
        "points": point_live,
        "muldae_today": tide.muldae_info(today),
        "muldae_tomorrow": tide.muldae_info(today + timedelta(days=1)),
    }
    save("live.json", payload_live)

    print("[4/4] 완료 요약")
    print(f"  · 기준일: {today} ({tide.muldae_info(today)['name']} {tide.muldae_info(today)['phase']})")
    print(f"  · 조석표: {len(stations)}관측소 × {args.days}일")
    if network_error:
        print(f"  ! 네트워크 이슈: {network_error}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
