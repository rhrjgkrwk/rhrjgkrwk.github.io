# 배포 실행서 — GitHub(@rhrjgkrwk) 기준

2026-12-15 검증 완료. 세 가지 배포 방식 모두 `build.py` + `qa.py` 오류 0으로 통과했습니다.

## 0. 검증 결과 (2026-12-15 08:40 KST, 실제 실행)

| 빌드 환경 | 결과 |
|---|---|
| `SITE_URL=https://badahanip.kr` (기본) | 133페이지 · 내부링크 3,048 · 오류 0 · 경고 0 |
| `SITE_URL=https://rhrjgkrwk.github.io` (사용자 사이트, 루트) | 133페이지 · 내부링크 3,048 · 오류 0 · 경고 0 |
| `SITE_URL=https://rhrjgkrwk.github.io BASE_PATH=/badahanip-web` (프로젝트 사이트) | 133페이지 · 내부링크 3,049 · 오류 0 · 경고 0 |

`validate_data.py`(어종 35·포인트 60·관측소 22·프리셋 12), `check_js.py`(물때 계산기 렌더 정상)도 함께 통과.
빌드 산출물: `site/` 3.2MB / HTML 133개 — GitHub Pages 한도(사이트 1GB, 대역폭 100GB/월)에 여유가 큼.

### 이번에 고친 버그 2건 (하위 경로 배포에서만 드러나던 것)
1. `templates/*.html` 9개 파일 22곳 — Jinja 필터 우선순위 버그.
   `{{ '/fish/' ~ s.slug ~ '/'|u }}` 는 필터가 `'/'`에만 걸려 `/fish/bangeo/badahanip-web/` 같은 깨진 링크를 만들었습니다.
   → `{{ ('/fish/' ~ s.slug ~ '/')|u }}` 로 괄호를 씌웠습니다. (BASE_PATH가 빈 루트 배포에서는 증상이 없던 버그)
2. `scripts/qa.py` — `BASE_PATH`를 몰라서 하위 경로 빌드를 전부 오류로 판정했습니다.
   → `BASE_PATH` 환경변수를 읽어 링크·sitemap 경로에서 접두사를 제거한 뒤 검사합니다.

## 1. 방식별 비교

| | A. 사용자 사이트 `rhrjgkrwk.github.io` | B. 프로젝트 사이트 `.../badahanip-web` | C. 커스텀 도메인 `badahanip.kr` |
|---|---|---|---|
| 주소 | `https://rhrjgkrwk.github.io` | `https://rhrjgkrwk.github.io/badahanip-web/` | `https://badahanip.kr` |
| 코드 수정 | 없음 | 없음(위 버그 수정 완료) | 없음 |
| 제약 | 계정당 1개뿐인 루트 사이트를 이 프로젝트가 차지 → 다른 프로젝트는 모두 하위 경로로 밀림 | 하위 경로라 canonical·sitemap이 `rhrjgkrwk.github.io` 기준이 됨 | 도메인 구입(연 1.5~2만원대) + DNS(A/CNAME) 설정 필요. 현재 `badahanip.kr`은 A 레코드 없음(미등록/미설정) |
| 애드센스 | 승인은 가능하나 github.io 서브도메인은 신뢰도가 낮게 평가되는 편 | B와 같은 도메인 | 가장 유리 |

**저장소는 공개(public)여야 합니다.** GitHub Free 플랜은 공개 저장소에서만 Pages를 제공합니다(비공개는 Pro 이상).
**약관 주의:** GitHub Pages는 "온라인 사업·전자상거래·SaaS를 무료 호스팅으로 돌리는 용도"를 금지합니다. 광고 수익형 콘텐츠 사이트는 전자상거래는 아니지만 회색지대이므로, 수익이 붙으면 Cloudflare Pages(무료, 상업적 이용 허용, 대역폭 무제한)로 옮기는 편이 안전합니다. `daily.yml`에 Cloudflare 배포 잡이 주석으로 이미 들어 있습니다.

## 2. A안 실행 (가장 짧음, 수정 없음)

```bash
cd projects/badahanip-web
git init -b main
git add -A && git commit -m "feat: 바다한입 웹 초기 배포"
gh repo create rhrjgkrwk.github.io --public --source=. --push
# Settings → Pages → Source: GitHub Actions (또는 API)
gh api -X POST repos/rhrjgkrwk/rhrjgkrwk.github.io/pages -f build_type=workflow -f source[branch]=main
gh variable set SITE_URL -R rhrjgkrwk/rhrjgkrwk.github.io --body https://rhrjgkrwk.github.io
gh variable set DEPLOY_TARGET -R rhrjgkrwk/rhrjgkrwk.github.io --body github-pages
gh workflow run daily.yml -R rhrjgkrwk/rhrjgkrwk.github.io
```

## 3. B안 실행 (루트 사이트를 비워 둠)

```bash
gh repo create badahanip-web --public --source=. --push
gh api -X POST repos/rhrjgkrwk/badahanip-web/pages -f build_type=workflow -f source[branch]=main
gh variable set SITE_URL -R rhrjgkrwk/badahanip-web --body https://rhrjgkrwk.github.io
gh variable set DEPLOY_TARGET -R rhrjgkrwk/badahanip-web --body github-pages
gh variable set BASE_PATH -R rhrjgkrwk/badahanip-web --body /badahanip-web
# daily.yml 이 vars.BASE_PATH 를 읽어 빌드·검증하도록 수정해 둠 (2026-12-15)
```

## 4. 배포 후 남은 일

1. `npm` 의존성이 없으므로 Actions 설치 스텝은 `jinja2 korean-lunar-calendar pillow lxml` 만 필요(현행 유지).
2. `ADSENSE_CLIENT`, `COUPANG_PARTNER_ID` 시크릿을 저장소에 넣으면 광고·제휴 슬롯이 실제로 채워짐.
3. `ads.txt`의 `pub-0000000000000000`을 발급 pub-id로 교체(빌드 시 자동 반영 아님, 파일 직접 수정).
4. Search Console·네이버 서치어드바이저에 sitemap 제출.
5. `KHOA_API_KEY`를 저장소 시크릿으로 넣으면 조석 시각이 국립해양조사원 공식 예보로 대체됨(±30분 오차 해소).
