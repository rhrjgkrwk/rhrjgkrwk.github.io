#!/usr/bin/env python3
"""데이터 파일 정합성 검사.

species.json / points.json / tide_stations.json / rig_rules.json 의 구조와 상호 참조를 검사합니다.
    python3 scripts/validate_data.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
errors: list[str] = []
warnings: list[str] = []

KOREA_BBOX = (33.0, 38.7, 124.5, 132.0)  # lat_min, lat_max, lon_min, lon_max


def load(name):
    return json.loads((DATA / name).read_text("utf-8"))


def main() -> int:
    points = load("points.json")["points"]
    species = load("species.json")["species"]
    stations = load("tide_stations.json")["stations"]
    rig = load("rig_rules.json")

    sp_slugs = {s["slug"] for s in species}
    st_slugs = {s["slug"] for s in stations}
    pt_slugs = set()
    preset_slugs = {p["slug"] for p in rig["presets"]}

    if len(sp_slugs) != len(species):
        errors.append("species.json 에 중복 slug 있음")
    if len(st_slugs) != len(stations):
        errors.append("tide_stations.json 에 중복 slug 있음")

    # 어종
    for s in species:
        for key in ("slug", "name", "group", "regions", "min_size_cm", "size_note", "closed", "month_score", "rigs", "summary", "tips"):
            if key not in s:
                errors.append(f"species {s.get('slug')}: '{key}' 누락")
        ms = s.get("month_score", [])
        if len(ms) != 12 or any(not isinstance(v, int) or not 0 <= v <= 3 for v in ms):
            errors.append(f"species {s.get('slug')}: month_score 는 0~3 정수 12개여야 함 ({ms})")
        months = s.get("closed", {}).get("months", [])
        if months and not all(1 <= m <= 12 for m in months):
            errors.append(f"species {s.get('slug')}: closed.months 범위 오류")
        for r in s.get("regions", []):
            if r not in ("seo", "nam", "dong", "jeju"):
                errors.append(f"species {s.get('slug')}: 알 수 없는 region '{r}'")
        if not s.get("summary") or len(s["summary"]) < 20:
            warnings.append(f"species {s.get('slug')}: summary 가 짧음")
        for slug in rig["species_map"].get(s["slug"], []):
            if slug not in preset_slugs:
                errors.append(f"species {s['slug']}: rig preset '{slug}' 없음")

    for slug in rig["species_map"]:
        if slug not in sp_slugs:
            warnings.append(f"rig_rules.species_map: 존재하지 않는 어종 '{slug}'")

    # 포인트
    for p in points:
        if p["slug"] in pt_slugs:
            errors.append(f"points: 중복 slug '{p['slug']}'")
        pt_slugs.add(p["slug"])
        if p["station"] not in st_slugs:
            errors.append(f"point {p['slug']}: 없는 관측소 '{p['station']}'")
        lat, lon = p["lat"], p["lon"]
        la_min, la_max, lo_min, lo_max = KOREA_BBOX
        if not (la_min <= lat <= la_max and lo_min <= lon <= lo_max):
            errors.append(f"point {p['slug']}: 좌표가 한반도 범위를 벗어남 ({lat}, {lon})")
        if not p["species"]:
            warnings.append(f"point {p['slug']}: 대상어 없음")
        for s in p["species"]:
            if s not in sp_slugs:
                errors.append(f"point {p['slug']}: 없는 어종 '{s}'")
        if not p.get("tips") or not p.get("hazards"):
            warnings.append(f"point {p['slug']}: tips/hazards 누락")
        if len(p.get("description", "")) < 30:
            warnings.append(f"point {p['slug']}: description 이 짧음")

    # 관측소
    for st in stations:
        for comp in ("m2", "s2", "k1", "o1"):
            v = st.get(comp)
            if not (isinstance(v, list) and len(v) == 2):
                errors.append(f"station {st['slug']}: {comp} 형식 오류")
            else:
                if not (0 <= v[0] <= 500):
                    errors.append(f"station {st['slug']}: {comp} 진폭 범위 이상 ({v[0]})")
                if not (0 <= v[1] < 360):
                    errors.append(f"station {st['slug']}: {comp} 위상 범위 이상 ({v[1]})")
        if st.get("source") not in ("published", "derived"):
            errors.append(f"station {st['slug']}: source 값 오류")
        if not (KOREA_BBOX[0] <= st["lat"] <= KOREA_BBOX[1] and KOREA_BBOX[2] <= st["lon"] <= KOREA_BBOX[3]):
            errors.append(f"station {st['slug']}: 좌표 범위 이상")

    # 권역별 포인트 수
    from collections import Counter

    counts = Counter(p["region"] for p in points)
    for key, label in (("seo", "서해안"), ("nam", "남해안"), ("dong", "동해안"), ("jeju", "제주")):
        if counts[key] < 8:
            warnings.append(f"{label} 포인트가 {counts[key]}곳으로 적음")

    unused_stations = st_slugs - {p["station"] for p in points}
    if unused_stations:
        warnings.append(f"포인트가 없는 관측소: {', '.join(sorted(unused_stations))}")

    print(f"어종 {len(species)} · 포인트 {len(points)} · 관측소 {len(stations)} · 프리셋 {len(rig['presets'])}")
    print(f"권역 분포: " + ", ".join(f"{k} {counts[k]}" for k in ("seo", "nam", "dong", "jeju")))
    print(f"오류 {len(errors)}건, 경고 {len(warnings)}건")
    for e in errors:
        print("  ✗", e)
    for w in warnings[:25]:
        print("  ·", w)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
