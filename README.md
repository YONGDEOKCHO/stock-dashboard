# 모닝 마켓 대시보드

네이버 증권 데이터를 중심으로 매일 아침 07:00(KST)에 자동 갱신되는 주식 대시보드입니다.
외부 패키지 없이 Node.js(v20 이상)만 있으면 동작합니다.

## 구성

| 경로 | 역할 |
|---|---|
| `scripts/update.mjs` | 데이터 수집 → `public/data/latest.js`, `latest.json`, `flow-history.json` 생성 |
| `public/` | 대시보드 화면 (index.html, app.js, style.css) |
| `server.mjs` | 웹 서버 + 매일 07:00 KST 자동 갱신 스케줄러 |
| `scripts/register-task.ps1` | Windows 작업 스케줄러 등록 (내 PC에서 사용할 때) |
| `.github/workflows/update-pages.yml` | GitHub Actions + Pages 무료 호스팅 |
| `config.json` | 관심종목, 섹터별 뉴스 종목, 미국 종목, 사용자 일정 |

## 담긴 정보

화면 순서대로:

- **일정 달력**: 아래 '일정 달력' 항목 참고 (맨 위에 표시)
- **개요**: 시장 브리핑, 시장 심리 온도(자체 산출), 이번 주 핵심 일정, 국내·해외 지수(스파크라인, 52주 범위), 환율, 국내외 국채 금리, 원자재
- **수급**: 개인·외국인·기관 순매수, 프로그램 매매, 상승·하락 종목 수(ADR), 일별 수급 추이(매일 누적)
- **거시지표(월간·주간)**: 미국 CPI, 근원 CPI, 근원 PCE, 실업률, 비농업 고용, 실업수당 청구, 기준금리, 소매판매, 산업생산, 소비자심리, 주택착공, M2. 한국 실업률, 수출입, 콜금리. 장단기 금리차, 하이일드 스프레드, 달러인덱스, 수익률 곡선
- **뉴스**: 주요뉴스, 속보, 많이 본 뉴스, 섹터별 8개, 관심종목별 뉴스, 검색
- **일정 달력**: 한·미·중·일·유로존 경제지표 발표일(실제/예상/이전 값), 미국 대형주 실적발표, 미국 배당락, 옵션 만기일과 동시만기일, 휴장일, 사용자 일정

## 사용법

```bash
npm run update     # 데이터 즉시 수집 (약 10초)
npm start          # http://localhost:8080 서버 + 매일 07:00 자동 갱신
```

`public/index.html` 을 더블클릭해서 서버 없이 열어도 됩니다.

### 관심종목·일정 바꾸기

`config.json` 을 수정합니다.
- `watchlist`: 6자리 종목코드 (뉴스의 '종목별' 탭에 사용)
- `sectors`: 섹터별 뉴스에 쓰는 대표 종목
- `customEvents`: 국내 기업 실적발표일 등 직접 넣는 일정. 예: `{ "date": "2027-01-08", "title": "삼성전자 4Q 잠정실적" }`

## 자동 갱신(스케줄러) 방식 3가지

1. **내 PC (Windows 작업 스케줄러)**: `powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1`
   PC가 07:00에 꺼져 있었다면 켜진 직후 실행됩니다. 로그는 `update.log`에 남습니다.
2. **서버 (VPS·클라우드)**: `npm start` 를 상시 실행하면 내장 스케줄러가 서버 시간대와 관계없이 KST 07:00에 갱신합니다. `pm2 start server.mjs --name dashboard` 처럼 프로세스 관리자와 함께 쓰는 것을 권장합니다.
3. **GitHub Actions + Pages (무료)**: 저장소에 올리고 Settings → Pages → Source를 "GitHub Actions"로 바꾸면 매일 07:00 KST에 자동 수집하고 배포합니다. GitHub cron은 몇 분에서 수십 분까지 늦게 실행될 수 있습니다.

### FRED API 키 (GitHub Actions 사용 시 필수)

GitHub 서버에서는 FRED CSV 주소가 응답하지 않아 공식 API를 사용합니다.
https://fredaccount.stlouisfed.org/apikeys 에서 무료 키를 받아 저장소 Settings → Secrets and variables → Actions 에 `FRED_API_KEY` 로 등록하세요.
로컬에서는 키 없이도 동작합니다.

## 참고

- 화면의 각 섹션·카드에 원본 출처 링크(↗)가 있습니다. "자체 계산" 표시 항목은 수집한 데이터로 직접 계산한 값입니다.

- 네이버 증권의 비공식 내부 API를 사용합니다. 네이버가 구조를 바꾸면 일부 항목이 비어 보일 수 있고, 그 경우 화면 하단에 "수집 중 경고"가 표시됩니다.
- 국내 개별 기업의 실적발표일은 공개 API가 없어 자동으로 넣지 못합니다. `customEvents` 에 직접 넣어 주세요.
- 한국 CPI는 FRED에 최신 값이 없어 넣지 않았습니다. 대신 달력의 한국 '물가상승률' 발표 일정에서 실제/예상 값을 볼 수 있습니다.
- 투자 판단의 참고용이며 투자 권유가 아닙니다.
