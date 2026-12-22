#!/usr/bin/env bash
# 바다한입 웹 — 매일 05:10 KST 데이터 갱신 + GitHub Pages(main) 배포
#
# 저장소 구조 (rhrjgkrwk/rhrjgkrwk.github.io, public)
#   · source 브랜치 = 소스(build.py·templates·data·scripts)
#   · main   브랜치 = 빌드 산출물(루트). GitHub Pages가 main/ 루트를 그대로 서빙
#                     (build_type: legacy, .nojekyll 있음 → Jekyll 처리 없음)
#
# 실행: bash /workspace/projects/badahanip-web/deploy_daily.sh
# 종료코드: 0 정상, 3 라이브 검증 실패, 그 외 = 앞 단계 실패(set -e)

set -euo pipefail

REPO_DIR="/workspace/projects/badahanip-web"
PAGES_DIR="/workspace/projects/badahanip-pages"
REMOTE="https://github.com/rhrjgkrwk/rhrjgkrwk.github.io.git"
SITE="https://rhrjgkrwk.github.io"

export SITE_URL="https://rhrjgkrwk.github.io"
export BASE_PATH=""
export ADSENSE_CLIENT="ca-pub-9274941720298569"
export COUPANG_PARTNER_ID="AF8739977"   # 쿠팡파트너스 추적 ID — 비우면 제휴 링크 미연결

LOG_DIR="$REPO_DIR/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/deploy-$(date +%F).log"
exec > >(tee -a "$LOG") 2>&1

echo "== $(date '+%F %T %Z') 바다한입 배포 시작 =="
START_EPOCH=$(date +%s)

# 0) 의존성 확인 (설치된 환경을 그대로 사용)
python3 - <<'PY'
import importlib
for m in ("jinja2", "lxml", "korean_lunar_calendar", "PIL", "quickjs"):
    importlib.import_module(m)
print("의존성 확인 OK")
PY

# 1) source 브랜치로 이동
cd "$REPO_DIR"
git config user.name "badahanip-bot"
git config user.email "bot@users.noreply.github.com"
git fetch -q origin source main
git checkout -q -B source origin/source

# 2) 해양·기상 데이터 갱신 (KHOA_API_KEY 없으면 자체 계산값) + 정적 사이트 빌드
python3 update_data.py --days 90
python3 build.py

# 3) 검증 — 하나라도 실패하면 배포하지 않음
python3 scripts/validate_data.py
python3 scripts/check_js.py
python3 scripts/qa.py

# 4) 갱신된 데이터를 source 브랜치에 커밋
git add data/*.json
if git diff --cached --quiet; then
  echo "데이터 변경 없음 — source 커밋 생략"
else
  git commit -q -m "chore: 물때·기상 데이터 갱신 $(date +%F)"
  git push -q origin HEAD:source && echo "source 푸시 완료"
fi

# 5) 빌드 산출물을 main 루트에 반영 (.github·.git 보존, 나머지는 미러)
if [ ! -d "$PAGES_DIR/.git" ]; then
  git clone -q "$REMOTE" "$PAGES_DIR"
fi
cd "$PAGES_DIR"
git config user.name "badahanip-bot"
git config user.email "bot@users.noreply.github.com"
git fetch -q origin main
git reset -q --hard origin/main
find . -mindepth 1 -maxdepth 1 ! -name .git ! -name .github -exec rm -rf {} +
cp -a "$REPO_DIR/site/." .

# 5-0) 정적 파일 보존 — 미러가 루트를 비우므로 build.py 가 site/ 에 복사한 static/ 파일
#      (Google Search Console 소유확인 google*.html 등)을 배포 트리 루트에 다시 넣는다.
if [ -d "$REPO_DIR/static" ]; then
  cp -a "$REPO_DIR/static/." .
  echo "정적 파일 복사: $(cd "$REPO_DIR/static" && ls -1 | tr '\n' ' ')"
fi

# 5-1) 공모주 일정 캘린더(.ics) 발행 — 38커뮤니케이션 공개 일정을 새로 수집해 /ipo-calendar/ 아래로
#      넣고 sitemap.xml에 등록한다. 수집·RFC5545 검사가 실패하면 직전 배포본을 그대로 두고 계속한다
#      (기존 배포본조차 없으면 여기서 중단 — 구독용 .ics 없이 푸시하지 않는다).
python3 "$REPO_DIR/scripts/publish_ipo_calendar.py" \
  --site "$PAGES_DIR" \
  --ipo-dir "/workspace/projects/monetize-auto/kr-ipo-calendar-ics"

# 5-2) 웹툴 22종(무료 계산기·변환기·타이머) 병합 — 위 미러에서 지워지므로 source 브랜치의 webtools/에서
#      폴더·sitemap·전 페이지 하단 내비를 다시 넣고 검증한다. 실패하면 푸시하지 않고 중단(이전 배포 유지).
python3 "$REPO_DIR/scripts/merge_webtools.py" --site "$PAGES_DIR" --webtools "$REPO_DIR/webtools"

# 5-3) 무료 웹툴의 유료 상품 안내 배너 재주입 — 링크·가격·문구는 webtools/product-links.json 하나로
#      관리한다(크몽 #921924 승인 시 설정만 고치면 반영). 마커가 없거나 활성 링크가 빠지면 여기서 중단.
python3 "$REPO_DIR/scripts/inject_product_promo.py" \
  --site "$PAGES_DIR" --config "$REPO_DIR/webtools/product-links.json"

# 5-4) AgentGuard 랜딩(/agentguard/) 병합 — 위 미러가 루트를 비우므로 별도 프로젝트 산출물을 다시 넣는다.
#      소스: /workspace/projects/agentguard/docs (index.html·assets/·rules.json·parity.json).
#      소스가 없으면 조용히 넘어가고, 복사가 실패해도 배포는 막지 않는다(바다한입 사이트가 우선).
AGENTGUARD_DOCS="/workspace/projects/agentguard/docs"
if [ -f "$AGENTGUARD_DOCS/index.html" ]; then
  mkdir -p "$PAGES_DIR/agentguard"
  if cp -a "$AGENTGUARD_DOCS/." "$PAGES_DIR/agentguard/"; then
    echo "AgentGuard 랜딩 복사: $(find "$PAGES_DIR/agentguard" -type f | wc -l)개 파일"
  else
    echo "경고: AgentGuard 랜딩 복사 실패 — 배포는 계속 진행"
  fi
else
  echo "AgentGuard 소스 없음 — /agentguard/ 는 이번 배포에서 건드리지 않음"
fi

git add -A
if git diff --staged --quiet; then
  echo "배포 산출물 변경 없음 — main 커밋 생략"
else
  git commit -q -m "deploy: 바다한입 웹 자동 배포 $(date +%F)"
  git push -q origin HEAD:main && echo "main 푸시 완료 (Pages 재빌드 트리거)"
fi

# 6) 라이브 검증 — Pages가 새 빌드를 서빙할 때까지 최대 5분 대기
#    (사이트가 200인 것만으로는 이전 빌드일 수 있어, build-info.json의 built_at이 이번 실행 이후인지 확인)
echo "== 라이브 검증 (Pages 재빌드 반영 대기) =="
for _ in $(seq 1 15); do
  live_built=$(curl -s "$SITE/build-info.json" 2>/dev/null | grep -o '"built_at": "[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"/\1/' || true)
  live_epoch=$(date -d "${live_built:-1970-01-01T00:00:00}" +%s 2>/dev/null || echo 0)
  if [ "$live_epoch" -ge "$START_EPOCH" ]; then
    echo "  새 빌드 반영 확인 (live built_at=$live_built)"
    break
  fi
  sleep 20
done

fail=0
for path in / /ads.txt /tide/ /fish/ /points/ /rig/ /sitemap.xml /robots.txt /movieapp/ \
            /google7f6caaadf60c0fe1.html \
            /shared/tool.css /shared/webtools-nav.css \
            /pace-calc/ /jeonse-calc/ /salary-calc/ /dev-tools/ /loan-calc/ /health-calc/ /qr-gen/ \
            /compound-interest/ /mortgage-payoff/ /freelance-rate/ /image-tools/ /ai-stack/ \
            /retirement-calc/ /vat-calc/ /dividend-calc/ /json-sql-tools/ /pomodoro-lofi/ \
            /capital-gains-calc/ /severance-calc/ /yearend-tax-calc/ /cron-regex-lab/ /markdown-pdf-kit/ \
            /ipo-calendar/ /ipo-calendar/ipo_schedule.ics; do
  c=$(curl -s -o /dev/null -w '%{http_code}' "$SITE$path" || true)
  echo "  $path → $c"
  [ "$c" = "200" ] || fail=1
done

ads_txt=$(curl -s "$SITE/ads.txt" || true)
echo "  ads.txt → $ads_txt"
case "$ads_txt" in
  *"pub-9274941720298569"*) ;;
  *) echo "  !! ads.txt에 발급 pub-id가 없습니다"; fail=1 ;;
esac

coupang_hit=$(curl -s "$SITE/points/" | grep -c 'AF8739977' || true)
echo "  /points/ 쿠팡파트너스 추적 ID → ${coupang_hit}건"
[ "$coupang_hit" -ge 1 ] || { echo "  !! /points/ 에 쿠팡파트너스 ID가 없습니다"; fail=1; }

# Google Search Console 소유확인 파일 — 200 + 토큰 본문이 그대로 서빙되어야 함
# (static/ → build.py site/ → main 루트 미러 경로가 끊기면 소유권 확인이 해제되므로 매일 확인한다)
site_verif=$(curl -s "$SITE/google7f6caaadf60c0fe1.html" || true)
echo "  google7f6caaadf60c0fe1.html → ${site_verif}"
case "$site_verif" in
  *"google-site-verification: google7f6caaadf60c0fe1.html"*) ;;
  *) echo "  !! Google 소유확인 파일 본문이 다릅니다(404 또는 내용 불일치) — static/ 배포 상태 확인"; fail=1 ;;
esac

# 네이버 서치어드바이저 소유확인 — 루트 <head>에 naver-site-verification 메타가 있어야 함
# (templates/base.html → build.py → main 루트 미러 경로가 끊기면 소유권이 해제되므로 매일 확인한다)
naver_verif=$(curl -s "$SITE/" || true)
case "$naver_verif" in
  *'<meta name="naver-site-verification" content="10a129a83d83d644ad59e5c10fef90434b6fb3fb"'*) echo "  네이버 소유확인 메타 → 정상" ;;
  *) echo "  !! 루트 <head>에 네이버 소유확인 메타가 없습니다 — templates/base.html 배포 상태 확인"; fail=1 ;;
esac

# 무료 웹툴의 유료 상품 배너: product-links.json 의 활성 링크가 라이브 페이지에 실제로 노출되는지
# (상품 링크가 배포 미러·내비 재주입 과정에서 통째로 날아가는 회귀를 매일 판별)
mapfile -t PROMO_CHECKS < <(python3 -c '
import json, sys
cfg = json.load(open(sys.argv[1], encoding="utf-8"))
for slug, entries in cfg["pages"].items():
    for e in entries:
        for o in cfg["products"][e["product"]].get("offers", []):
            if o.get("url"):
                print(slug + "\t" + o["url"].split("//", 1)[-1])
' "$REPO_DIR/webtools/product-links.json")
if [ "${#PROMO_CHECKS[@]}" -eq 0 ]; then
  echo "  !! 상품 링크 설정을 읽지 못했습니다"; fail=1
fi
for pair in ${PROMO_CHECKS[@]+"${PROMO_CHECKS[@]}"}; do
  slug=${pair%%$'\t'*}
  frag=${pair##*$'\t'}
  case "$(curl -s "$SITE/$slug/" || true)" in
    *"$frag"*) echo "  /$slug/ 상품 배너 → 정상" ;;
    *) echo "  !! /$slug/ 에 유료 상품 링크($frag)가 없습니다"; fail=1 ;;
  esac
done

# /rig/ 계산기 아래 '추천 채비 한 번에 준비하기' 제휴 카드 출력 검사
rig_html=$(curl -s "$SITE/rig/" || true)
case "$rig_html" in
  *'id="rig-gear-card"'*'lptag=AF8739977'*'둘러보기'*) echo "  /rig/ 제휴 카드 → 정상" ;;
  *) echo "  !! /rig/ 에 추천 채비 제휴 카드(data-coupang/랜딩 URL)가 없습니다"; fail=1 ;;
esac

# 웹툴 22종: 라이브 페이지의 애드센스 pub-id·sitemap 노출 (쿠팡 파트너스 사용 툴은 ID까지)·루트 index 링크
WT_KR="pace-calc jeonse-calc salary-calc dev-tools loan-calc health-calc qr-gen"
WT_EN="compound-interest mortgage-payoff freelance-rate image-tools ai-stack"
# 2차 배치(2026-12-15): 퇴직·부가세는 쿠팡 파트너스, 배당·변환기는 Gumroad 배너, 뽀모도로는 유튜브 카드
WT_B2="retirement-calc vat-calc dividend-calc json-sql-tools pomodoro-lofi"
# 3차 배치(2026-12-16): 양도세·퇴직/실업급여·연말정산·Cron/정규식·마크다운 PDF — 5종 모두 쿠팡 파트너스 사용
WT_B3="capital-gains-calc severance-calc yearend-tax-calc cron-regex-lab markdown-pdf-kit"
WT_COUPANG="$WT_KR retirement-calc vat-calc $WT_B3"
live_sitemap=$(curl -s "$SITE/sitemap.xml" || true)
for slug in $WT_KR $WT_EN $WT_B2 $WT_B3; do
  page=$(curl -s "$SITE/$slug/" || true)
  case "$page" in *"$ADSENSE_CLIENT"*) ;; *) echo "  !! /$slug/ 에 애드센스 pub-id가 없습니다"; fail=1 ;; esac
  case "$live_sitemap" in *"/$slug/</loc>"*) ;; *) echo "  !! sitemap.xml 에 /$slug/ 가 없습니다"; fail=1 ;; esac
done
for slug in $WT_COUPANG; do
  page=$(curl -s "$SITE/$slug/" || true)
  case "$page" in *"$COUPANG_PARTNER_ID"*) ;; *) echo "  !! /$slug/ 에 쿠팡 파트너스 ID가 없습니다"; fail=1 ;; esac
done

# 2차 배치 제휴·채널 링크 — Gumroad 상품 배너(배당·변환기)와 Seoul Lofi Room 유튜브 카드
for pair in "dividend-calc|7116480952345.gumroad.com/l/kr-market-bot-kit" \
            "json-sql-tools|7116480952345.gumroad.com/l/legacy-mcp-kit" \
            "pomodoro-lofi|youtube.com/@SeoulLofiRoomMusic"; do
  b2_slug=${pair%%|*}
  b2_needle=${pair##*|}
  case "$(curl -s "$SITE/$b2_slug/" || true)" in
    *"$b2_needle"*) echo "  /$b2_slug/ 제휴·채널 링크 → 정상" ;;
    *) echo "  !! /$b2_slug/ 에 $b2_needle 가 없습니다 (배너·카드 유실)"; fail=1 ;;
  esac
done
# 내비는 3개 묶음(한국어 7 / 세무·자산·생산성 5 / English 5) 순서로 들어가므로 각각 따로 확인한다
root_html=$(curl -s "$SITE/" || true)
for nav_link in /pace-calc/ /ai-stack/ /retirement-calc/ /pomodoro-lofi/ /capital-gains-calc/ /markdown-pdf-kit/ /severance-calc/; do
  case "$root_html" in
    *"href=\"$nav_link\""*) ;;
    *) echo "  !! 루트 index.html 내비에 $nav_link 가 없습니다"; fail=1 ;;
  esac
done
case "$root_html" in
  *'href="/pace-calc/"'*) echo "  루트 index 웹툴 내비(22종) → 정상" ;;
  *) echo "  !! 루트 index.html 에 웹툴 내비가 없습니다"; fail=1 ;;
esac

# 공모주 캘린더: 구독용 .ics가 실제로 VEVENT를 담고 있는지 · 페이지 링크 · sitemap 등록
# (파일이 사라지거나 0건으로 덮이면 구독자 캘린더가 빈 채로 갱신되므로 매일 확인한다)
ipo_ics=$(curl -s "$SITE/ipo-calendar/ipo_schedule.ics" || true)
ipo_events=$(printf '%s' "$ipo_ics" | grep -c '^BEGIN:VEVENT' || true)
echo "  /ipo-calendar/ipo_schedule.ics → VEVENT ${ipo_events}건"
case "$ipo_ics" in
  *BEGIN:VCALENDAR*) [ "${ipo_events:-0}" -ge 1 ] || { echo "  !! /ipo-calendar/ipo_schedule.ics 에 VEVENT가 없습니다"; fail=1; } ;;
  *) echo "  !! /ipo-calendar/ipo_schedule.ics 가 없거나 iCalendar 형식이 아닙니다"; fail=1 ;;
esac
ipo_page=""
for _ in 1 2 3; do   # Pages 엣지 반영이 몇 초 늦을 수 있어 재시도(3회 × 10초)
  ipo_page=$(curl -s "$SITE/ipo-calendar/" || true)
  if printf '%s' "$ipo_page" | grep -q 'ipo_schedule\.ics' && \
     printf '%s' "$ipo_page" | grep -q '공모주 일정 캘린더'; then
    break
  fi
  sleep 10
done
if printf '%s' "$ipo_page" | grep -q 'ipo_schedule\.ics' && \
   printf '%s' "$ipo_page" | grep -q '공모주 일정 캘린더'; then
  echo "  /ipo-calendar/ 페이지 → 정상 (제목·.ics 다운로드 링크)"
else
  echo "  !! /ipo-calendar/ 페이지에 캘린더 링크·제목이 없습니다"
  fail=1
fi
ipo_sitemap=$(curl -s "$SITE/sitemap.xml" || true)
case "$ipo_sitemap" in
  *"/ipo-calendar/</loc>"*) echo "  sitemap.xml /ipo-calendar/ → 정상" ;;
  *) echo "  !! sitemap.xml 에 /ipo-calendar/ 가 없습니다"; fail=1 ;;
esac

title=$(curl -s "$SITE/" | grep -o '<title>[^<]*' | head -1 || true)
echo "  $title"
today=$(date '+%-m월 %-d일')
case "$title" in
  *"$today"*) ;;
  *) echo "  !! 라이브 제목에 오늘 날짜($today)가 없습니다 — Pages 빌드 지연 가능" ;;
esac

echo "== $(date '+%F %T %Z') 종료 (실패=$fail) =="
[ "$fail" = "0" ] || exit 3
