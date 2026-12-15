#!/usr/bin/env python3
"""OG 공유 이미지·파비콘 생성 (Pillow).

    python3 scripts/make_og.py
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "img"
FONT_REG = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
FONT_BOLD = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Bold.ttf"

NAVY = (6, 38, 63)
NAVY_2 = (11, 58, 92)
TEAL = (15, 122, 138)
TEAL_LIGHT = (111, 208, 221)
SAND = (246, 239, 227)


def load(path: str, size: int):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.truetype(FONT_REG, size)


def make_og() -> Path:
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(img)

    # 세로 그라데이션
    for y in range(H):
        f = y / H
        r = int(NAVY[0] + (NAVY_2[0] - NAVY[0]) * f)
        g = int(NAVY[1] + (TEAL[1] - NAVY[1]) * f * 0.9)
        b = int(NAVY[2] + (TEAL[2] - NAVY[2]) * f * 0.9)
        d.line([(0, y), (W, y)], fill=(r, g, b))

    # 물결
    for i, (amp, base, color, width) in enumerate(
        [(22, 505, (255, 255, 255, 34), 4), (16, 545, TEAL_LIGHT, 5), (10, 585, (255, 255, 255, 60), 3)]
    ):
        pts = []
        for x in range(0, W + 8, 8):
            y = base + amp * math.sin((x / W) * math.pi * (2.2 + i * 0.6) + i)
            pts.append((x, y))
        d.line(pts, fill=color, width=width)

    # 상단 배지
    d.rounded_rectangle([70, 70, 470, 128], radius=29, fill=(255, 255, 255, 26))
    d.text((100, 84), "유튜브 바다한입 공식 정보 사이트", font=load(FONT_REG, 26), fill=TEAL_LIGHT)

    d.text((70, 170), "바다한입", font=load(FONT_BOLD, 96), fill=(255, 255, 255))
    d.text((74, 288), "전국 바다낚시 물때 · 포인트 · 금어기", font=load(FONT_BOLD, 52), fill=(226, 243, 247))
    d.text(
        (74, 366),
        "서해 · 남해 · 동해 · 제주 60개 포인트의 만조·간조 시각과 출조 지수를 매일 자동 갱신",
        font=load(FONT_REG, 28),
        fill=(168, 205, 220),
    )

    for i, label in enumerate(["오늘의 물때", "출조 지수 0~100", "금어기·금지체장", "채비 추천"]):
        x = 74 + i * 268
        d.rounded_rectangle([x, 404, x + 246, 458], radius=14, fill=(4, 30, 50, 120))
        d.text((x + 22, 418), label, font=load(FONT_REG, 24), fill=(255, 255, 255))

    d.text((930, 566), "badahanip.kr", font=load(FONT_REG, 26), fill=(178, 214, 228))

    path = OUT / "og.png"
    img.save(path, optimize=True)
    return path


def make_icon() -> Path:
    size = 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, size, size], radius=110, fill=NAVY)
    for i, base in enumerate([300, 350]):
        pts = []
        for x in range(40, size - 30, 8):
            y = base + 26 * math.sin((x / size) * math.pi * 2.6 + i * 0.8)
            pts.append((x, y))
        d.line(pts, fill=TEAL_LIGHT if i == 0 else (255, 255, 255, 200), width=26 if i == 0 else 18)
    d.ellipse([300, 120, 400, 220], fill=(242, 230, 205))
    path = OUT / "icon-512.png"
    img.save(path, optimize=True)

    small = img.resize((192, 192), Image.LANCZOS)
    small.save(OUT / "icon-192.png", optimize=True)
    return path


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    print("og:", make_og())
    print("icon:", make_icon())
