# 프로젝트 안내 (Claude용)

이 파일은 PC를 바꾼 뒤에도 Claude가 이전 작업을 이어서 할 수 있도록 남긴 기록입니다.

## 무엇인가
- 네이버 증권 중심의 한국 주식 아침 대시보드. 매일 07:00 KST 자동 갱신.
- 사이트: https://yongdeokcho.github.io/stock-dashboard/
- 저장소: https://github.com/YONGDEOKCHO/stock-dashboard (무료 공개 저장소)
- 사용자는 한국어로 소통. 답변도 한국어로.

## 구조
- `scripts/update.mjs`: 데이터 수집. 결과는 `public/data/latest.json`, `latest.js`(window.__DATA__, file://로도 열리게), `flow-history.json`(수급 일별 누적, 260개 유지).
- `public/index.html`, `app.js`, `style.css`: 화면. 다크 테마. 상승 빨강 #f04452, 하락 파랑 #3485fa.
- `config.json`: watchlist(뉴스 '종목별' 탭과 달력용), sectors(섹터 뉴스), usStocks, usDividendWatch, calendar.minEarningsMarketCapUSD, customEvents.
- `server.mjs`: 로컬 서버 + 07:00 스케줄러. 현재 사용 안 함.
- `scripts/register-task.ps1`: Windows 작업 스케줄러 등록용. 등록 안 되어 있음.
- 외부 패키지 없음. Node 20 이상, 내장 fetch만 사용. 화면은 CDN의 lightweight-charts 4.2.3, Chart.js 4.4.6.

## 화면 구성 (순서)
일정 달력 → 개요(브리핑, 심리 온도, 이번 주 일정, 국내·해외 지수, 환율, 국채, 원자재) → 수급 → 거시지표 → 뉴스.
- 각 섹션·카드에 출처 링크(↗) 표시.
- 사용자 요청으로 삭제한 것: 차트분석, 종가, 업종 히트맵, 주도주, 테마, 종목순위, 관심종목, 주식 설명, 미국 주요종목. 다시 넣지 말 것.

## 데이터 출처
- 네이버 비공식 API: m.stock.naver.com/api/index·stock·news, fchart.stock.naver.com(EUC-KR XML), api.stock.naver.com(해외지수), m.stock.naver.com/front-api/marketIndex(환율·채권·원자재).
- Yahoo Finance 비공식 API(query1.finance.yahoo.com/v8/finance/chart): 브렌트유를 뺀 원자재 7종의 가격·등락·일별 시세. 네이버가 이 품목들의 등락과 일별 시세를 로그인 사용자에게만 제공해서(HTTP 401) 대체함. 실패하면 네이버 현재가만 표시.
- FRED: GitHub 서버에서는 CSV 주소가 응답하지 않음. 그래서 Secrets의 `FRED_API_KEY`로 공식 API 사용. 실패하면 이전 값을 stale로 표시(PREV_DATA_URL에서 가져옴). 로컬은 키 없이 CSV로 동작.
- Nasdaq API(경제지표·실적·배당 일정): `gmt` 필드는 실제로 미 동부시간. etToKst로 변환(서머타임 +13, 아니면 +14). 가끔 하루씩 403.
- 달력: FOMC 성명서·기자회견은 중요 표시. 미 국채 입찰(10·30년물 중요) 포함. Fed 위원 연설, Bill 입찰, EIA 등은 제외.

## 자동 갱신과 배포
- `.github/workflows/update-pages.yml`: cron `0 22 * * *`(07:00 KST), 수동 실행, main push 시 실행(public/data/** 변경은 제외).
- 순서: 수집 → flow-history.json만 커밋(봇) → Pages 배포. 배포 실패 시 60초·120초 뒤 최대 3회 재시도.
- GitHub cron은 5~14시간까지 늦게 도는 경우가 있음. 대안으로 cron-job.org + PAT로 workflow_dispatch 호출을 제안했지만 미결정.
- 봇이 매일 커밋하므로 작업 전에 `git pull` 먼저.

## 작업 규칙
- 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 토큰·API 키는 채팅에 붙여넣지 않게 안내. 사용자가 GitHub 설정에 직접 입력.
- 구글 클라우드는 아직 사용하지 않기로 함.
- 검토만 하고 결정하지 않은 것: Gemini CLI 연동, 뉴스 '종목별' 탭 제거, 구글 시트 연동.

## 새 PC에서 시작
```
git clone https://github.com/YONGDEOKCHO/stock-dashboard.git
cd stock-dashboard
npm run update
```
그다음 `public/index.html`을 열면 됨. 처음 push할 때 GitHub 로그인 창이 한 번 뜸.
