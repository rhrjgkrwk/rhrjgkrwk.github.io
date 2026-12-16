# webtools/ — 루트 사이트에 함께 배포하는 무료 웹툴 22종

`https://rhrjgkrwk.github.io/` 의 루트 바로 아래 `/{slug}/` 로 서빙되는 자체 포함 정적 웹앱입니다.
소스 원본은 `projects/web-tools/`(4종) · `projects/web-tools-kr/`(3종) · `projects/web-tools-global/`(5종) ·
`projects/web-tools-batch2/`(5종, 2026-12-15 2차 배치) ·
`projects/web-tools-batch3/`(5종, 2026-12-16 3차 배치 — 원본은 이 폴더에서 직접 작성)이고,
이 폴더는 **배포용 사본**입니다(배포 트리는 `main` = 빌드 산출물만 두는 구조라, 원본은 `source` 브랜치인 이 폴더에 둡니다).

## 한국어 7종

| 폴더 | URL | 원본 |
|---|---|---|
| `pace-calc/` | `/pace-calc/` | `projects/web-tools/pace-calc` |
| `jeonse-calc/` | `/jeonse-calc/` | `projects/web-tools/jeonse-calc` |
| `salary-calc/` | `/salary-calc/` | `projects/web-tools/salary-calc` |
| `dev-tools/` | `/dev-tools/` | `projects/web-tools/dev-tools` |
| `loan-calc/` | `/loan-calc/` | `projects/web-tools-kr/loan-calc` |
| `health-calc/` | `/health-calc/` | `projects/web-tools-kr/health-calc` |
| `qr-gen/` | `/qr-gen/` | `projects/web-tools-kr/qr-gen` |

- `shared/tool.css`·`shared/tool.js` 는 앞의 4종이 `../shared/...` 로 참조하므로 **루트 `/shared/` 에 있어야** 합니다.
- `qr-gen`·`loan-calc`·`health-calc` 는 각자 폴더의 `styles.css` 만 쓰므로 `shared/` 에 의존하지 않습니다.

## English tools 5종 (`projects/web-tools-global/`)

| 폴더 | URL | 내용 | 수익화 |
|---|---|---|---|
| `compound-interest/` | `/compound-interest/` | 복리·월적립·DRIP·인플레이션 + FIRE/Coast FIRE, SVG 성장차트, 금리 민감도 | 애드센스 |
| `mortgage-payoff/` | `/mortgage-payoff/` | 미국 모기지 PITI(세금·보험·PMI·HOA), 추가원리금 절감, 리파이 손익분기, 상각표 CSV/ZIP | 애드센스 |
| `freelance-rate/` | `/freelance-rate/` | 목표 순수익→시급·일급·리테이너(실효세율·비청구시간·경비) + SaaS 단위경제(LTV·CAC·손익고객수) | 애드센스 |
| `image-tools/` | `/image-tools/` | 브라우저 로컬 배치 리사이즈·WebP/JPEG/PNG 변환·EXIF/GPS 제거·ZIP(자체 writer) | 애드센스 |
| `ai-stack/` | `/ai-stack/` | AI/개발 SaaS 디렉터리 21개 — 가격 검증일 표기, 필터·검색·정렬·스택 월요금 합산 | 제휴 슬롯(현재 벤더 원본 링크) |

- 5종 모두 **폴더 자기완결**입니다(`styles.css` 사본 + `og.png` + `app.js` + `calc.js`(ai-stack은 `data.js`)). `/shared/` 의존 없음.
- 영어권 대상이라 **쿠팡 파트너스 링크는 넣지 않았습니다**(한국 커머스 전용). 애드센스 `ca-pub-9274941720298569` 는 5종 모두 meta+로더+슬롯 2개.
- `ai-stack/data.js` 의 `affiliate` 필드가 빈 제휴 슬롯입니다. 승인되면 `app.js` 카드 렌더링에서 벤더 링크를 제휴 URL로 교체(현재는 벤더 원본으로만 연결, 페이지에 그 사실 명시).

## 세무·자산·생산성 5종 (`projects/web-tools-batch2/`, 2026-12-15)

| 폴더 | URL | 내용 | 수익화 |
|---|---|---|---|
| `retirement-calc/` | `/retirement-calc/` | 법정퇴직금·근속연수/환산급여 공제·퇴직소득세·지방소득세, 일시금 vs 연금 감면(70%/60%), DC·IRP 적립금·운용수익, 연금수령한도 | 애드센스 + 쿠팡 |
| `vat-calc/` | `/vat-calc/` | 공급가액↔부가세↔합계, 일반과세자 납부세액, 간이과세 업종별 부가율(15~40%)·납부면제, 프리랜서 3.3% 환급/추납 | 애드센스 + 쿠팡 |
| `dividend-calc/` | `/dividend-calc/` | 국내 15.4%·미국 원천 15%(+0.4%), DRIP 복리, 목표 월배당 필요원금, 금융소득 종합과세 vs 고배당 분리과세 | 애드센스 + Gumroad `kr-market-bot-kit` 배너 |
| `json-sql-tools/` | `/json-sql-tools/` | JSON↔YAML↔CSV, JSON→INSERT/DDL(타입 추론), INSERT→JSON | 애드센스 + Gumroad `legacy-mcp-kit` 배너 |
| `pomodoro-lofi/` | `/pomodoro-lofi/` | 25/5/15 뽀모도로, Web Audio 합성 앰비언트 3종, 오늘 세션 기록, Seoul Lofi Room 유튜브 카드 | 애드센스 + 유튜브 카드 |

- 5종 모두 **폴더 자기완결**(`styles.css` 사본 + `calc.js` + `app.js`)이며 `/shared/`에 의존하지 않습니다.
- `merge_webtools.py`의 `TOOLS` 목록에 5종이 `B2_GROUP`(세무·자산·생산성)으로 등록되어 있어, sitemap·전 페이지 내비가 자동으로 갱신됩니다.
- `dividend-calc`·`json-sql-tools`의 Gumroad 배너와 `pomodoro-lofi`의 유튜브 카드는 `merge_webtools.py`의 `EXTRA_CHECKS`와 `deploy_daily.sh` 6단계가 배포 후 라이브에서 다시 확인합니다.

## 세무·노동·개발 5종 (2026-12-16 3차 배치)

| 폴더 | URL | 내용 | 수익화 |
|---|---|---|---|
| `capital-gains-calc/` | `/capital-gains-calc/` | 부동산·해외주식·국내 대주주 양도차익 → 기본세율 6~45%, 장기보유특별공제(1주택 보유4%+거주4%, 최대 80%), 12억 초과분 안분, 다주택 중과 옵션, 취득세 간이 | 애드센스 + 쿠팡 |
| `severance-calc/` | `/severance-calc/` | 평균임금·퇴직금(1일 평균임금×30×재직일수/365)·퇴직소득세(근속연수공제→환산급여→환산급여공제), 2026년 구직급여 상한 68,100원·하한 66,048원, 소정급여일수 120~270일 | 애드센스 + 쿠팡 |
| `yearend-tax-calc/` | `/yearend-tax-calc/` | 근로소득공제·인적공제·신용카드·주택임차차입금·노란우산 + 연금계좌·보장성보험·의료비·교육비·월세·기부금·자녀·근로소득세액공제, 간이세액표(`taxTable.js`)로 기납부 추정 → 환급/추납 | 애드센스 + 쿠팡 |
| `cron-regex-lab/` | `/cron-regex-lab/` | 5필드 Cron 파서(매크로·이름·범위·증가·목록, 일/요일 OR 규칙), KST·UTC 다음 실행 8회, 정규식 매치·그룹·치환·패턴 해설·ReDoS 정적 경고 | 애드센스 + 쿠팡 |
| `markdown-pdf-kit/` | `/markdown-pdf-kit/` | 마크다운 → A4 인쇄용 HTML(제목·표·코드·체크리스트·인용·목차), 이력서·보고서·회의록 서식, 글자·단어·예상 페이지, 인쇄 대화상자로 PDF 저장·HTML 내려받기 | 애드센스 + 쿠팡 |

- 5종 모두 **폴더 자기완결**(`styles.css` + `calc.js` + `app.js`)이며 `../shared/tool.css`·`tool.js`만 공유합니다.
- `yearend-tax-calc`는 `salary-calc/taxTable.js`(2026 근로소득 간이세액표)를 사본으로 포함합니다.
- 검증: `python3 projects/web-tools-batch3/qa/run_tests.py`(371건) · `qa_static.py`(187건, 오류 0) · `dom_check.py`(16건).

## 매일 05:10 배포에서 살아남는 구조

`deploy_daily.sh` 5단계는 `main` 루트를 `.git`·`.github` 만 남기고 **전부 지운 뒤** `site/`(바다한입 빌드 산출물)를 미러합니다.
그래서 루트에 직접 올린 폴더는 다음 배포에서 사라집니다. 5-1단계에서 `scripts/merge_webtools.py` 가 다음을 매번 다시 합니다.

1. 이 폴더의 17종 + `shared/` 를 사이트 루트로 복사
2. `sitemap.xml` 에 17개 URL 추가(있으면 건너뜀)
3. 웹툴 폴더를 뺀 모든 HTML 의 `</footer>` 앞에 내비 블록(`WT-NAV-*` 마커, 한국어 7 / 세무·자산·생산성 5 / English 5 세 묶음), `</head>` 앞에 CSS 링크 주입
   — 이미 주입된 블록이 있으면 최신 내용으로 **교체**(툴 추가 시 자동 갱신), 같으면 건너뜀
4. 애드센스 pub-id(쿠팡 사용 9종은 쿠팡 ID까지)·로컬 리소스·sitemap·루트 index 링크·Gumroad/유튜브 링크 검증 → 실패 시 종료코드 1 로 **푸시 전 중단**

수동 실행(사이트 루트가 이미 미러된 상태에서):

```bash
python3 projects/badahanip-web/scripts/merge_webtools.py \
  --site projects/badahanip-pages \
  --webtools projects/badahanip-web/webtools
```

## 수익화 연결 (배포본 확인값, 2026-12-15)

- 애드센스 `ca-pub-9274941720298569` — 17종 모두 `<head>` 스크립트 + 슬롯 2개(`data-ad="<이름>"`, 영어 5종은 `insertion` 슬롯).
  슬롯 이름을 실제 숫자 슬롯 ID로 바꾸면 각 `app.js` 의 광고 초기화가 자동 push (숫자가 아니면 "승인 후 표시" 안내만).
- 쿠팡 파트너스 `AF8739977` — 한국어 7종 + `retirement-calc`·`vat-calc`(정적 제휴 링크 `subid=webtools-{slug}` + 대가성 문구). 영어 5종과 `dividend-calc`·`json-sql-tools`·`pomodoro-lofi`는 미사용.
- `ads.txt` 는 바다한입 빌드가 생성하며 `google.com, pub-9274941720298569, DIRECT, ...` 포함(배포 검증 단계에서 확인).

## 유료 상품 안내 배너 (2026-12-15)

무료 툴 결과 아래에 관련 유료 상품 1줄 CTA를 둡니다. 링크·가격·문구는 **`webtools/product-links.json` 한 파일**에서 관리합니다.

| 페이지 | 상품 | 링크 |
|---|---|---|
| `/jeonse-calc/` · `/loan-calc/` (결과 카드 아래) | 2026~2028 내 집 마련 자금계획 & 스트레스 DSR 엑셀(검증 수식 139개) | Gumroad $14 |
| `/dev-tools/` (툴 탭 아래) | Java 1.7·Oracle PL/SQL Legacy MCP Kit(도구 8종+룰북+프롬프트 20선) | Gumroad $29 |
| `/dividend-calc/` (목표 월배당 아래) | KR Market & IPO Telegram Briefing Bot Kit(의존성 0 파이썬, 수집 소스 28종) | Gumroad $35 |
| `/json-sql-tools/` (탭 아래) | Java 1.7·Oracle PL/SQL Legacy MCP Kit | Gumroad $29 |

- 배너 위치는 페이지 HTML의 `<!-- PROD-PROMO:<slug> -->` 마커입니다. 그 자리는 손대지 않습니다.
- 문구·가격·링크를 바꾼 뒤 `python3 scripts/inject_product_promo.py --site webtools` 를 실행하면 원본 HTML이 갱신됩니다.
  `deploy_daily.sh` 5-2단계가 배포본에서 같은 스크립트를 다시 실행하므로, 설정만 고쳐도 다음 05:10 배포에 반영됩니다.
- 크몽 #921924(19,000원)는 심사 중입니다. 승인되면 `products["housing-planner-pack"].offers` 에
  `{"channel":"kmong","label":"크몽 19,000원","url":"<승인 후 URL>"}` 을 추가하고 스크립트를 재실행하면 배너에 크몽 링크가 함께 붙습니다.
  배너 옆 주석(`<!-- 크몽 … 심사 중 -->`)이 그 자리를 알려 줍니다.

## 정적 파일(`static/`)

`static/` 아래 파일은 `build.py` 가 빌드 끝에 `site/` 로, `deploy_daily.sh` 5-0단계가 `main` 루트로 복사합니다.
지금은 Google Search Console 소유확인 파일 `google7f6caaadf60c0fe1.html` 하나입니다(미러가 루트를 비울 때 함께 지워지지 않게 하는 장치).

## 원본을 고칠 때

원본 프로젝트에서 고치고 QA 통과를 확인한 뒤 이 폴더로 다시 복사합니다.

```bash
cd projects/badahanip-web
rsync -a --delete ../web-tools/pace-calc/ webtools/pace-calc/          # web-tools 4종
rsync -a --delete ../web-tools-kr/loan-calc/ webtools/loan-calc/        # web-tools-kr 3종
rsync -a --delete ../web-tools-global/ai-stack/ webtools/ai-stack/      # web-tools-global 5종
# shared 는 tool.css·tool.js 만 복사(webtools-nav.css 보존)
```

QA: `projects/web-tools/qa/run_qa.py`(460건) · `projects/web-tools-kr/qa/run_qa.py`(1,142건) · `projects/web-tools-global/_qa/qa_static.py`.
