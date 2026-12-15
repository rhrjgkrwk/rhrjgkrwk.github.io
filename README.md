# 바다한입 웹 — 전국 바다낚시 물때·포인트·금어기 자동화 사이트

유튜브 채널 **바다한입**과 연결되는 프로그램매틱 SEO 사이트입니다.
매일 새벽 공개 데이터를 다시 계산해 **물때·만조/간조 시각·출조 지수**를 갱신하고,
**60개 포인트 × 35개 어종 × 22개 관측소** 페이지를 정적으로 생성합니다.
수익은 Google AdSense + 쿠팡파트너스(채비/로드/릴) 슬롯으로 연결됩니다.

```
projects/badahanip-web/
├── update_data.py        # 매일 실행: 조석표 90일 + 해양·기상 + 출조지수 → data/*.json
├── build.py              # data → site/ (정적 HTML 132페이지)
├── data/
│   ├── points.json           포인트 DB 60곳 (권역·좌표·관측소·대상어·공략·주의)
│   ├── species.json          어종 35종 (금어기·금지체장·월별 시즌·미끼·요약)
│   ├── tide_stations.json    관측소 22곳 조화상수(M2·S2·K1·O1)
│   ├── rig_rules.json        채비 프리셋 12종 + 물때별 공략
│   ├── tide_tables.json      (자동 생성) 22관측소 × 90일 조석표
│   └── live.json             (자동 생성) 파고·수온·바람·출조지수
├── tools/tide.py         # 천문 계산 + 조화합성 조석 엔진
├── templates/            # Jinja2 템플릿 14개
├── assets/css|js|img     # 스타일·스크립트·OG 이미지
├── scripts/
│   ├── validate_data.py  # 데이터 정합성
│   ├── check_js.py       # app.js 문법 + 물때 계산기 렌더 시뮬레이션
│   ├── qa.py             # 132페이지 HTML/링크/JSON-LD 검사
│   └── make_og.py        # OG 이미지·파비콘 생성
├── .github/workflows/daily.yml  # 매일 05:10 KST 자동 갱신 + 배포
└── site/                 # ← 배포 대상 (빌드 산출물)
```

## 1. 실행 방법

```bash
cd projects/badahanip-web
pip install jinja2 korean-lunar-calendar pillow lxml   # 최초 1회

python3 update_data.py          # 데이터 갱신 (90일치, 실측 파고·수온 포함)
python3 build.py                # 사이트 생성 → site/
python3 build.py --serve        # 생성 후 http://127.0.0.1:8000 미리보기
```

검증:

```bash
python3 scripts/validate_data.py   # 데이터 0오류 확인
python3 scripts/check_js.py        # app.js 문법 + 물때 계산기 렌더 시뮬레이션
python3 scripts/qa.py              # HTML 132페이지 링크·메타·JSON-LD
```

### 최근 실행 결과 (2026-12-15 기준)

| 단계 | 결과 |
|---|---|
| `update_data.py --days 90` | 22관측소 × 90일 = 만조·간조 1,980건, 해양·기상 22지점 수집 성공 |
| `build.py` | 132페이지 / 167파일 / 2.3MB |
| `validate_data.py` | 어종 35 · 포인트 60 · 관측소 22 · 오류 0 |
| `check_js.py` | 문법·실행 정상, 물때 계산기 렌더 정상(이벤트 4개 + 곡선 SVG) |
| `qa.py` | 페이지 133 · 내부 링크 3,048개 · 오류 0 · 경고 0 |

## 2. 데이터와 계산 방식

### 조석(물때)
- **물때**: 한국천문연구원 음양력으로 음력일을 구해 1~15물을 계산. 1·2·15물=사리, 6~9물=조금.
- **만조·간조 시각**: 달의 남중 시각을 천문 계산(Meeus 축약식)으로 구하고, 관측소별 조화상수
  (M2·S2 진폭/위상, K1·O1 일주조)로 조위를 합성한 뒤 극값을 찾아 산출.
  M2/S2 남중 시각차가 사리·조금 주기를, 일주조가 하루 두 고조의 크기 차이를 만듭니다.
- **정확도**: 서해 6개 지점(안흥·보령·군산·위도·목포·흑산도)은 공표 조화상수(2016 조화분석 논문값) 사용,
  나머지 16개 지점은 인접 관측소 값과 알려진 대조차로 유추 → **±30분 오차 가능**. 화면과 푸터에 명시.
- **공식 예보 대체**: 국립해양조사원 조석예보 오픈API(무료) 키를 `KHOA_API_KEY` 환경변수로 넣으면
  해당 지점의 공식 고·저조 시각으로 자동 대체됩니다(`update_data.py`의 `khoa_official()`).

### 해양·기상
- **Open-Meteo Marine / Forecast API** (인증키 불필요, CC BY 4.0): 파고, 파주기, 해수면 온도, 기온, 풍속, 강수확률.
- **출조 지수(0~100)**: 파고 38 + 바람 27 + 수온 적합도 15 + 물때 20 을 합산.
  85점 이상 최상 / 70 좋음 / 55 보통 / 그 외 아쉬움.

### 금어기·금지체장
- 근거: **수산자원관리법 시행령 별표1**(개정 2026.6.23.)·**별표2**(개정 2024.6.4.),
  「수산자원의 포획금지기간에 관한 고시」(꽃게·고등어).
- **낚시 관리 및 육성법 시행령 제3조**가 위 표를 준용하므로 낚시에도 그대로 적용됩니다.
- 시·도지사가 강화 고시할 수 있다는 점을 모든 관련 페이지에 명시했습니다.

### 포인트 DB
- 60곳: 서해안 23 · 남해안 17 · 동해안 10 · 제주 10. 워킹/선상, 난이도, 대상어, 공략, 안전 주의, 관측소 매핑.
- 좌표는 지도 확인용 근사값이며, 각 페이지에 카카오맵·구글맵 검색 링크를 둡니다(좌표 직접 노출 최소화).

## 3. 수익화 슬롯

| 슬롯 | 위치 | 활성화 방법 |
|---|---|---|
| AdSense `home-top` / `home-bottom` | 홈 상·하단 | `ADSENSE_CLIENT=ca-pub-...` |
| AdSense `tide-mid` / `tide-station` | 물때 계산기·관측소표 | 동일 |
| AdSense `point-top` / `point-bottom` / `point-side` | 포인트 상세 3곳 | 동일 |
| AdSense `fish-*`, `region-*`, `closed-*`, `rig-*`, `guide-*`, `page-bottom` | 콘텐츠 12곳 | 동일 |
| 쿠팡파트너스 | 포인트·어종 페이지의 "채비 준비물" 카드 | `COUPANG_PARTNER_ID=...` |
| 수동 제휴 | `templates/macros.html`의 `gear_slot` 매크로 | 3~5천원 저가 아이템 위주로 직접 링크 |

- ID가 없으면 광고 자리는 **점선 안내 박스**로 표시되고, 제휴 카드는 **체크리스트로만** 노출됩니다(깨진 링크 없음).
- `ads.txt`의 `pub-0000000000000000`을 발급받은 pub-id로 교체해야 합니다.
- 정책 준수: 개인정보처리방침·소개·문의 페이지를 포함했고, 광고는 콘텐츠 사이에만 배치했습니다.
- 쿠팡파트너스는 **본문 링크 방식**만 사용(이미지 배너 금지 규정 회피), `rel="nofollow sponsored"` 자동 부여.
- AdSense 승인 심사에서는 페이지 품질(고유 콘텐츠)을 봅니다. 승인이 빡빡하면 포인트 페이지 일부를
  승인 후 공개하는 편이 안전합니다(포인트 상세는 조석표·대상어·공략이 들어가 평균 700자 내외).

## 4. 배포 (계정만 있으면 5분)

빌드 산출물은 `site/` 하나입니다. 서버·DB·런타임이 필요 없는 순수 정적 사이트입니다.

### 배포에 필요한 최소 정보
| 항목 | 필수 | 비고 |
|---|---|---|
| Cloudflare 계정(무료) 또는 GitHub 계정 | ✅ | 둘 중 하나. Cloudflare Pages는 무료 도메인(`*.pages.dev`) 제공 |
| 도메인 | 선택 | 없으면 `SITE_URL`을 `https://<프로젝트>.pages.dev`로 |
| `ADSENSE_CLIENT` (ca-pub-…) | 수익화 시 | AdSense 사이트 승인 후 발급 |
| `COUPANG_PARTNER_ID` | 수익화 시 | 쿠팡파트너스 가입 후 추적 ID |
| `KHOA_API_KEY` | 선택 | 공공데이터포털 무료 키. 넣으면 조석이 공식 예보로 대체 |
| Search Console / 서치어드바이저 | 선택 | sitemap 제출용 |

> 폴더 업로드용 압축 파일이 필요하면: `cd site && zip -r ../badahanip-site.zip .`

### A. Cloudflare Pages (권장)
1. Cloudflare → Workers & Pages → Create → Pages → **Direct Upload**
2. `site/` 폴더를 업로드하거나, 아래 명령 사용:
   ```bash
   npx wrangler pages deploy site --project-name=badahanip
   ```
3. 커스텀 도메인 연결 후 `SITE_URL=https://내도메인` 으로 다시 빌드
4. 매일 자동 갱신: GitHub 저장소에 올린 뒤 `.github/workflows/daily.yml`의 Cloudflare 주석 블록 사용

### B. GitHub Pages
```bash
python3 build.py            # BASE_PATH 없이 빌드(저장소 루트 배포)
# 저장소 이름 하위 경로로 배포할 때만: BASE_PATH=/저장소이름 python3 build.py
```
저장소 Settings → Pages → Source: GitHub Actions, Variables에 `DEPLOY_TARGET=github-pages`, `SITE_URL=...` 설정.
`.nojekyll` 파일을 포함했으므로 `_headers` 외 파일은 그대로 배포됩니다.

### C. 배포 직전 체크리스트
- [ ] `SITE_URL`을 실제 도메인으로 (canonical·sitemap·OG 절대 URL이 여기서 나옵니다)
- [ ] `ADSENSE_CLIENT`, `COUPANG_PARTNER_ID` 입력 후 재빌드
- [ ] `ads.txt` pub-id 교체
- [ ] Search Console / 네이버 서치어드바이저에 `sitemap.xml` 제출
- [ ] AdSense 사이트 승인 신청 (개인정보처리방침·문의·소개 페이지 요건 충족)
- [ ] 국립해양조사원 조석예보 API 키 발급 → `KHOA_API_KEY` (선택이지만 정확도↑)

## 5. 검색 유입 설계

- 페이지 132개: 홈 / 물때 계산기 / 관측소 22 / 포인트 60 / 권역 4 / 어종 35 / 채비 1 / 가이드 3 / 문서 4.
- 모든 페이지: 고유 `title`·`description`, `canonical`, OG/Twitter 카드, `hreflang=ko`,
  JSON-LD(WebSite·Dataset·WebApplication·Place·ItemList·FAQPage), `sitemap.xml`, `robots.txt`.
- 타깃 키워드: `{포인트명} 낚시`, `{관측소} 물때표`, `{어종} 금어기`, `{어종} 금지체장`, `{월}월 {권역} 낚시`.
- 매일 갱신되는 숫자(물때·파고·수온)를 페이지 본문에 넣어 재방문·재크롤링 신호를 만듭니다.

## 6. 다음 단계 후보 (MVP 이후)
1. **조석 정확도**: `KHOA_API_KEY` 연동 → 22지점 전부 공식 예보로 대체(코드 경로 이미 준비됨).
2. **조황 데이터**: 유튜브 바다한입 영상 설명·댓글에서 조황 키워드를 모아 포인트 페이지에 붙이기.
3. **선상 출조 예약 제휴**: 낚시어선 예약 플랫폼 제휴(전환 단가 높음).
4. **지역 확장**: 포인트 60 → 200, 갯바위/선상/민물 구분 페이지 추가.
5. **앱스토어 대신 PWA**: 오프라인 물때표(현장 신호 약한 갯바위 대응).
