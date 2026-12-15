# webtools/ — 루트 사이트에 함께 배포하는 무료 계산기 7종

`https://rhrjgkrwk.github.io/` 의 루트 바로 아래 `/{slug}/` 로 서빙되는 자체 포함 정적 웹앱입니다.
소스 원본은 `projects/web-tools/`(4종)와 `projects/web-tools-kr/`(3종)이고, 이 폴더는 **배포용 사본**입니다
(배포 트리는 `main` = 빌드 산출물만 두는 구조라, 원본은 `source` 브랜치인 이 폴더에 둡니다).

| 폴더 | URL | 원본 |
|---|---|---|
| `pace-calc/` | `/pace-calc/` | `projects/web-tools/pace-calc` |
| `jeonse-calc/` | `/jeonse-calc/` | `projects/web-tools/jeonse-calc` |
| `salary-calc/` | `/salary-calc/` | `projects/web-tools/salary-calc` |
| `dev-tools/` | `/dev-tools/` | `projects/web-tools/dev-tools` |
| `loan-calc/` | `/loan-calc/` | `projects/web-tools-kr/loan-calc` |
| `health-calc/` | `/health-calc/` | `projects/web-tools-kr/health-calc` |
| `qr-gen/` | `/qr-gen/` | `projects/web-tools-kr/qr-gen` |
| `shared/` | `/shared/` | `projects/web-tools/shared` (+ `webtools-nav.css` 자체 제작) |

- `shared/tool.css`·`shared/tool.js` 는 앞의 4종이 `../shared/...` 로 참조하므로 **루트 `/shared/` 에 있어야** 합니다.
- 뒤의 3종은 각자 폴더의 `styles.css` 만 쓰므로 `shared/` 에 의존하지 않습니다.

## 매일 05:10 배포에서 살아남는 구조

`deploy_daily.sh` 5단계는 `main` 루트를 `.git`·`.github` 만 남기고 **전부 지운 뒤** `site/`(바다한입 빌드 산출물)를 미러합니다.
그래서 루트에 직접 올린 폴더는 다음 배포에서 사라집니다. 5-1단계에서 `scripts/merge_webtools.py` 가 다음을 매번 다시 합니다.

1. 이 폴더의 7종 + `shared/` 를 사이트 루트로 복사
2. `sitemap.xml` 에 7개 URL 추가(있으면 건너뜀)
3. 웹툴 폴더를 뺀 모든 HTML 의 `</footer>` 앞에 내비 블록(`WT-NAV-*` 마커), `</head>` 앞에 CSS 링크 주입(있으면 건너뜀)
4. 애드센스 pub-id·쿠팡 파트너스 ID·sitemap·루트 index 링크 검증 → 실패 시 종료코드 1 로 **푸시 전 중단**

수동 실행(사이트 루트가 이미 미러된 상태에서):

```bash
python3 projects/badahanip-web/scripts/merge_webtools.py \
  --site projects/badahanip-pages \
  --webtools projects/badahanip-web/webtools
```

## 수익화 연결 (배포본 확인값)

- 애드센스 `ca-pub-9274941720298569` — 7종 모두 `<head>` 스크립트 + `adsbygoogle` 슬롯 2개(`data-ad="<이름>"`).
  슬롯 이름을 실제 숫자 슬롯 ID로 바꾸면 각 `app.js`의 `initAds()` 가 자동 push (숫자가 아니면 "승인 후 표시" 안내만).
- 쿠팡 파트너스 `AF8739977` — 7종 모두 정적 제휴 링크(`subid=webtools-{slug}`) + 대가성 문구.
- `ads.txt` 는 바다한입 빌드가 생성하며 `google.com, pub-9274941720298569, DIRECT, ...` 포함(배포 검증 단계에서 확인).

## 원본을 고칠 때

`projects/web-tools[-kr]/` 에서 고치고 `qa/run_qa.py` 통과를 확인한 뒤 이 폴더로 다시 복사합니다.

```bash
cd projects/badahanip-web
rsync -a --delete ../web-tools/pace-calc/ webtools/pace-calc/
# ... 나머지 슬러그 동일, shared 는 tool.css·tool.js 만 복사(webtools-nav.css 보존)
```
