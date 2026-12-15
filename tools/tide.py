"""조석(물때) 예측 엔진.

- 달의 상·하지점(자오선 통과)을 천문 계산으로 구하고, 관측소별 조화상수(M2·S2·K1·O1)로
  조위를 합성해 만조·간조 시각과 조차를 계산한다.
- 물때(음력일 기반 사리·조금 주기)는 한국천문연구원 음양력 변환(korean_lunar_calendar)으로 계산한다.

외부 인증키 없이 동작하며, 국립해양조사원 조석예보 오픈API 키가 있으면
update_data.py 에서 공식 예보값으로 대체할 수 있다.
"""

from __future__ import annotations

import math
from datetime import datetime, date, timedelta, timezone

KST = timezone(timedelta(hours=9))

# 분조 각속도 (도/시간)
SPEED = {
    "m2": 28.9841042,
    "s2": 30.0,
    "k1": 15.0410686,
    "o1": 13.9430356,
}

MULDAE_LABEL = {
    "사리": "사리(대조)",
    "중물": "중물",
    "조금": "조금(소조)",
}


# ---------------------------------------------------------------- 천문 계산
def _to_jd(dt: datetime) -> float:
    """UTC datetime -> 율리우스일(JD)."""
    dt = dt.astimezone(timezone.utc)
    y, m = dt.year, dt.month
    d = dt.day + (dt.hour + dt.minute / 60 + dt.second / 3600) / 24
    if m <= 2:
        y -= 1
        m += 12
    a = y // 100
    b = 2 - a + a // 4
    return int(365.25 * (y + 4716)) + int(30.6001 * (m + 1)) + d + b - 1524.5


def _moon_equatorial(jd: float):
    """달의 적경(RA)·적위(Dec) 근사 계산 (Meeus, Astronomical Algorithms 47장 축약)."""
    t = (jd - 2451545.0) / 36525.0
    lp = 218.3164477 + 481267.88123421 * t
    d = 297.8501921 + 445267.1114034 * t
    m = 357.5291092 + 35999.0502909 * t
    mp = 134.9633964 + 477198.8675055 * t
    f = 93.2720950 + 483202.0175233 * t

    r = math.radians
    lon = (
        lp
        + 6.288774 * math.sin(r(mp))
        + 1.274027 * math.sin(r(2 * d - mp))
        + 0.658314 * math.sin(r(2 * d))
        + 0.213618 * math.sin(r(2 * mp))
        - 0.185116 * math.sin(r(m))
        - 0.114332 * math.sin(r(2 * f))
        + 0.058793 * math.sin(r(2 * d - 2 * mp))
        + 0.057066 * math.sin(r(2 * d - m - mp))
        + 0.053322 * math.sin(r(2 * d + mp))
        + 0.045758 * math.sin(r(2 * d - m))
    )
    lat = (
        5.128122 * math.sin(r(f))
        + 0.280602 * math.sin(r(mp + f))
        + 0.277693 * math.sin(r(mp - f))
        + 0.173237 * math.sin(r(2 * d - f))
        + 0.055413 * math.sin(r(2 * d - mp + f))
    )
    eps = math.radians(23.4392911 - 0.0130042 * t)
    lon_r, lat_r = math.radians(lon), math.radians(lat)
    ra = math.atan2(
        math.sin(lon_r) * math.cos(eps) - math.tan(lat_r) * math.sin(eps),
        math.cos(lon_r),
    )
    dec = math.asin(
        math.sin(lat_r) * math.cos(eps)
        + math.cos(lat_r) * math.sin(eps) * math.sin(lon_r)
    )
    return math.degrees(ra) % 360, math.degrees(dec)


def _gmst_deg(jd: float) -> float:
    t = (jd - 2451545.0) / 36525.0
    gmst = (
        280.46061837
        + 360.98564736629 * (jd - 2451545.0)
        + 0.000387933 * t * t
        - t * t * t / 38710000.0
    )
    return gmst % 360


def _moon_hour_angle(jd: float, lon: float) -> float:
    """지방 시각각(LHA)을 -180~180도로 반환. 0이면 달이 남중."""
    ra, _ = _moon_equatorial(jd)
    lst = (_gmst_deg(jd) + lon) % 360
    return (lst - ra + 180) % 360 - 180


def moon_transits(day: date, lon: float, span_days: int = 1):
    """해당일(지방시) 달의 남중 시각들을 datetime 리스트로 반환."""
    out = []
    start = datetime(day.year, day.month, day.day, tzinfo=KST) - timedelta(days=1)
    minutes = span_days * 1440 + 2880
    prev_jd = _to_jd(start)
    prev_ha = _moon_hour_angle(prev_jd, lon)
    for i in range(1, minutes + 1, 4):
        cur = start + timedelta(minutes=i)
        jd = _to_jd(cur)
        ha = _moon_hour_angle(jd, lon)
        if prev_ha < 0 <= ha and (ha - prev_ha) < 180:
            lo, hi = i - 4, i
            for _ in range(12):
                mid = (lo + hi) / 2
                if _moon_hour_angle(_to_jd(start + timedelta(minutes=mid)), lon) < 0:
                    lo = mid
                else:
                    hi = mid
            out.append(start + timedelta(minutes=(lo + hi) / 2))
        prev_ha = ha
    return out


def _eot_minutes(day: date) -> float:
    n = day.timetuple().tm_yday
    b = math.radians(360.0 * (n - 81) / 364.0)
    return 9.87 * math.sin(2 * b) - 7.53 * math.cos(b) - 1.5 * math.sin(b)


def sun_transit(day: date, lon: float) -> datetime:
    """해당일 태양 남중(지방 정오) 시각."""
    noon = datetime(day.year, day.month, day.day, 12, 0, tzinfo=KST)
    shift = -_eot_minutes(day) / 60.0 - (lon - 135.0) / 15.0
    return noon + timedelta(hours=shift)


# ---------------------------------------------------------------- 조위 계산
def _hours(dt: datetime, day: date) -> float:
    base = datetime(day.year, day.month, day.day, tzinfo=KST)
    return (dt - base).total_seconds() / 3600.0


MOON_DAY = 24.8412  # 평균 태음일(시간)
M2_PERIOD = 12.4206  # M2 분조 주기(시간)
K1_PERIOD = 23.9345  # 일주조 주기(시간)


def tide_height(station: dict, t_hours: float, day: date, transits, sun_t) -> float:
    """평균해면 기준 조위(cm).

    반일주조(M2) 진폭을 달-해 남중 시각차로 사리·조금 주기마다 변조하고,
    일주조(K1·O1) 성분을 더해 하루 두 고조의 크기가 달라지는 부등조를 재현한다.
    """
    best = min(transits, key=lambda tr: abs(_hours(tr, day) - t_hours))
    t_moon = _hours(best, day)
    t_sun = _hours(sun_t, day)
    dt_moon = t_hours - t_moon
    dt_sun = t_hours - t_sun

    # 달 남중과 태양 남중의 시간차 -> 사리(0, 12.42h)·조금(6.2h) 변조
    delta = ((dt_moon - dt_sun + MOON_DAY / 2) % MOON_DAY) - MOON_DAY / 2
    amp_m2, phase_m2 = station["m2"]
    amp_s2, _ = station["s2"]
    amp = amp_m2 + amp_s2 * math.cos(4 * math.pi * delta / MOON_DAY)

    interval_m2 = phase_m2 / SPEED["m2"]  # 남중 후 고조까지 걸리는 시간(시간)
    h = amp * math.cos(2 * math.pi * (t_hours - t_moon - interval_m2) / M2_PERIOD)

    # 일주조 성분(서해·남해는 작고, 동해는 조차의 대부분)
    amp_diurnal = station["k1"][0] + station["o1"][0]
    if amp_diurnal:
        phase_diurnal = 2 * math.pi * (t_hours - t_moon - interval_m2 - 3.0) / K1_PERIOD
        h += amp_diurnal * math.cos(phase_diurnal)
    return h


def predict_day(station: dict, day: date, curve_step_min: int = 30, tide_step_min: int = 2):
    """하루치 만조·간조 시각과 조위, 조차, 조위 곡선을 계산."""
    lon = float(station["lon"])
    transits = moon_transits(day, lon, span_days=1)
    sun_t = sun_transit(day, lon)
    if not transits:
        raise RuntimeError(f"달 남중 계산 실패: {day} {station['slug']}")

    total = 1440
    samples = []
    t = 0.0
    while t <= total:
        samples.append((t, tide_height(station, t / 60.0, day, transits, sun_t)))
        t += tide_step_min

    events = []
    for i in range(1, len(samples) - 1):
        t0, h0 = samples[i - 1]
        t1, h1 = samples[i]
        t2, h2 = samples[i + 1]
        if h1 >= h0 and h1 >= h2 and not (h1 == h0 == h2):
            kind = "high"
        elif h1 <= h0 and h1 <= h2 and not (h1 == h0 == h2):
            kind = "low"
        else:
            continue
        # 포물선 보정으로 극값 시각 정밀화
        denom = (h0 - 2 * h1 + h2) or 1e-9
        offset = 0.5 * (h0 - h2) / denom * tide_step_min
        tt = min(max(t1 + offset, 0), total)
        hh = tide_height(station, tt / 60.0, day, transits, sun_t)
        minutes = int(round(tt))
        events.append(
            {
                "type": kind,
                "time": f"{minutes // 60:02d}:{minutes % 60:02d}",
                "minutes": minutes,
                "height_cm": round(hh, 1),
            }
        )

    # 90여 분 안에 붙어 버린 극값(합성 조석의 미세 굴곡)은 더 큰 쪽만 남긴다
    cleaned = []
    for e in events:
        if cleaned and e["minutes"] - cleaned[-1]["minutes"] < 150:
            if abs(e["height_cm"]) > abs(cleaned[-1]["height_cm"]):
                cleaned[-1] = e
            continue
        cleaned.append(e)
    events = cleaned

    curve = []
    for m in range(0, total + 1, curve_step_min):
        curve.append(round(tide_height(station, m / 60.0, day, transits, sun_t), 1))

    highs = [e["height_cm"] for e in events if e["type"] == "high"]
    lows = [e["height_cm"] for e in events if e["type"] == "low"]
    tide_range = round(max(highs) - min(lows), 1) if highs and lows else 0.0

    return {
        "date": day.isoformat(),
        "events": events,
        "range_cm": tide_range,
        "curve": curve,
        "curve_step_min": curve_step_min,
        "sun_transit": sun_t.strftime("%H:%M"),
        "moon_transit": f"{_hours(min(transits, key=lambda x: abs(_hours(x, day) - 12)), day):.2f}",
    }


# ---------------------------------------------------------------- 물때
def lunar_day(d: date) -> int:
    from korean_lunar_calendar import KoreanLunarCalendar

    cal = KoreanLunarCalendar()
    cal.setSolarDate(d.year, d.month, d.day)
    return int(cal.lunarDay)


def muldae_info(d: date) -> dict:
    """음력일 기반 물때 번호와 사리·조금 구분."""
    ld = lunar_day(d)
    num = (ld - 1) % 15 + 1
    if num in (1, 2, 15):
        phase = "사리"
    elif num in (6, 7, 8, 9):
        phase = "조금"
    else:
        phase = "중물"
    return {
        "lunar_day": ld,
        "muldae": num,
        "name": f"{num}물",
        "phase": phase,
        "phase_label": MULDAE_LABEL[phase],
    }


def tide_score(phase: str) -> int:
    """출조 지수에 반영할 물때 점수(0~3)."""
    return {"사리": 3, "중물": 2, "조금": 1}.get(phase, 1)


def build_series(station: dict, start: date, days: int) -> list[dict]:
    """연속 일수 조석표 생성."""
    series = []
    for i in range(days):
        d = start + timedelta(days=i)
        row = predict_day(station, d)
        row.update(muldae_info(d))
        series.append(row)
    return series


if __name__ == "__main__":
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    stations = json.loads((root / "data" / "tide_stations.json").read_text("utf-8"))["stations"]
    st = stations[0]
    today = date(2026, 12, 15)
    print(st["name"], muldae_info(today))
    print(json.dumps(predict_day(st, today), ensure_ascii=False)[:600])
