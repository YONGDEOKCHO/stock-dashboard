// 매일 아침 실행되는 데이터 수집 스크립트
// 네이버 증권(주 데이터), FRED(월간 거시지표), Nasdaq(경제·실적·배당 일정)에서 수집해
// public/data/latest.js 와 latest.json 으로 저장합니다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data');
const cfg = JSON.parse(await fs.readFile(path.join(ROOT, 'config.json'), 'utf8'));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const errors = [];
const started = Date.now();

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, { type = 'json', referer = 'https://m.stock.naver.com/', retries = 2, timeout = 20000 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, Referer: referer, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8' },
        signal: AbortSignal.timeout(timeout),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const ct = r.headers.get('content-type') || '';
      const text = new TextDecoder(/euc-kr/i.test(ct) ? 'euc-kr' : 'utf-8').decode(buf);
      return type === 'json' ? JSON.parse(text) : text;
    } catch (e) {
      lastErr = e;
      if (i < retries) await sleep(600 * (i + 1));
    }
  }
  throw lastErr;
}

async function safe(name, fn, fallback = null) {
  try { return await fn(); } catch (e) { errors.push(`${name}: ${e.message}`); return fallback; }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) { const i = idx++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const num = v => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  const m = String(v).replace(/,/g, '').match(/[-+]?\d*\.?\d+/);
  return m ? parseFloat(m[0]) : null;
};
// 등락 방향: 1 상한, 2 상승, 3 보합, 4 하한, 5 하락
const dirOf = o => {
  const n = o?.name || '';
  if (/RISING|UPPER/.test(n)) return 1;
  if (/FALLING|LOWER/.test(n)) return -1;
  return 0;
};
const signed = (v, dir) => { const x = num(v); if (x === null) return null; return dir < 0 ? -Math.abs(x) : dir > 0 ? Math.abs(x) : x; };
const ymd = s => { s = String(s); return s.length >= 8 && /^\d{8}/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s.slice(0, 10); };

// KST 날짜 유틸
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const kstDateStr = d => d.toISOString().slice(0, 10);

// ---------- 차트(일봉) ----------
async function fchart(symbol, count = 300) {
  const xml = await get(`https://fchart.stock.naver.com/sise.nhn?symbol=${symbol}&timeframe=day&count=${count}&requestType=0`, { type: 'text', referer: 'https://finance.naver.com/' });
  return [...xml.matchAll(/data="([^"]+)"/g)].map(m => {
    const [d, o, h, l, c, v] = m[1].split('|');
    return { t: ymd(d), o: +o, h: +h, l: +l, c: +c, v: +v };
  });
}
async function foreignChart(code) {
  const j = await get(`https://api.stock.naver.com/chart/foreign/index/${encodeURIComponent(code)}?periodType=dayCandle`);
  return (j.priceInfos || []).map(p => ({ t: ymd(p.localDate), o: p.openPrice, h: p.highPrice, l: p.lowPrice, c: p.closePrice, v: p.accumulatedTradingVolume || 0 }));
}

// ---------- 지수 ----------
const DOMESTIC_INDICES = [['KOSPI', '코스피'], ['KOSDAQ', '코스닥'], ['KPI200', '코스피200']];
const FOREIGN_INDICES = [['.DJI', '다우존스'], ['.INX', 'S&P 500'], ['.IXIC', '나스닥'], ['.SOX', '필라델피아 반도체'], ['.VIX', 'VIX 변동성'], ['.N225', '니케이225'], ['.HSI', '항셍'], ['.SSEC', '상해종합'], ['.GDAXI', '독일 DAX']];

async function domesticIndex([code, name]) {
  const [b, hist, integ] = await Promise.all([
    get(`https://m.stock.naver.com/api/index/${code}/basic`),
    safe(`${code} 차트`, () => fchart(code, 300), []),
    safe(`${code} 통합`, () => get(`https://m.stock.naver.com/api/index/${code}/integration`)),
  ]);
  const dir = dirOf(b.compareToPreviousPrice);
  const infos = Object.fromEntries((integ?.totalInfos || []).map(x => [x.code, x.value]));
  return {
    id: code, name: b.stockName || name, price: num(b.closePrice), change: signed(b.compareToPreviousClosePrice, dir), pct: signed(b.fluctuationsRatio, dir), dir,
    time: b.localTradedAt, status: b.marketStatus, high52: num(infos.highPriceOf52Weeks), low52: num(infos.lowPriceOf52Weeks), tradingValue: infos.accumulatedTradingValue || null,
    flow: integ?.dealTrendInfo ? { date: ymd(integ.dealTrendInfo.bizdate), personal: num(integ.dealTrendInfo.personalValue), foreign: num(integ.dealTrendInfo.foreignValue), institution: num(integ.dealTrendInfo.institutionalValue) } : null,
    program: integ?.programTrendInfo ? { date: ymd(integ.programTrendInfo.bizdate), arbitrage: num(integ.programTrendInfo.indexDifferenceReal), nonArbitrage: num(integ.programTrendInfo.indexBiDifferenceReal), total: num(integ.programTrendInfo.indexTotalReal) } : null,
    breadth: integ?.upDownStockInfo ? { upper: num(integ.upDownStockInfo.upperCount), rise: num(integ.upDownStockInfo.riseCount), steady: num(integ.upDownStockInfo.steadyCount), fall: num(integ.upDownStockInfo.fallCount), lower: num(integ.upDownStockInfo.lowerCount) } : null,
    hist,
  };
}
async function foreignIndex([code, name]) {
  const [b, hist] = await Promise.all([
    get(`https://api.stock.naver.com/index/${encodeURIComponent(code)}/basic`),
    safe(`${code} 차트`, () => foreignChart(code), []),
  ]);
  const dir = dirOf(b.compareToPreviousPrice);
  return { id: code, name: b.indexName || name, price: num(b.closePrice), change: signed(b.compareToPreviousClosePrice, dir), pct: signed(b.fluctuationsRatio, dir), dir, time: b.localTradedAt, nation: b.stockExchangeType?.nationName, hist };
}

// ---------- 환율·금리·원자재 ----------
const MARKET_ITEMS = {
  fx: [['exchange', 'FX_USDKRW', '원/달러'], ['exchange', 'FX_JPYKRW', '원/엔(100엔)'], ['exchange', 'FX_EURKRW', '원/유로'], ['exchange', 'FX_CNYKRW', '원/위안'], ['exchangeWorld', 'USDJPY', '달러/엔'], ['exchangeWorld', 'EURUSD', '유로/달러']],
  bonds: [['bond', 'KR1YT=RR', '한국 1년'], ['bond', 'KR3YT=RR', '한국 3년'], ['bond', 'KR10YT=RR', '한국 10년'], ['bond', 'US2YT=RR', '미국 2년'], ['bond', 'US10YT=RR', '미국 10년'], ['bond', 'US30YT=RR', '미국 30년'], ['bond', 'JP10YT=RR', '일본 10년']],
  commodities: [['energy', 'CLcv1', 'WTI', 'CL=F'], ['energy', 'LCOcv1', '브렌트유'], ['energy', 'NGcv1', '천연가스', 'NG=F'], ['metals', 'GCcv1', '금', 'GC=F'], ['metals', 'SIcv1', '은', 'SI=F'], ['metals', 'HGcv1', '구리', 'HG=F'], ['agricultural', 'Wcv1', '소맥', 'ZW=F'], ['agricultural', 'Ccv1', '옥수수', 'ZC=F']],
};
// 네이버는 미국 거래소(NYMEX·COMEX·CBOT) 원자재의 등락·일별 시세를 로그인 사용자에게만 제공 → Yahoo Finance 사용
async function yahooFuture(symbol) {
  const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`, { referer: 'https://finance.yahoo.com/' });
  const r = j.chart?.result?.[0], m = r?.meta;
  if (num(m?.regularMarketPrice) === null) throw new Error('시세 없음');
  const closes = r.indicators?.quote?.[0]?.close || [];
  const hist = (r.timestamp || []).map((t, i) => ({ t: new Date((t + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10), c: closes[i] })).filter(x => x.c != null).slice(-60);
  const price = m.regularMarketPrice;
  const pct = num(m.regularMarketChangePercent); // 월물 교체기에는 hist가 이전 월물 값이라 hist로 계산하면 안 됨
  const round = (v, d) => (v === null ? null : +v.toFixed(d));
  return { price, change: round(pct === null ? null : price - price / (1 + pct / 100), 4), pct: round(pct, 2), dir: Math.sign(pct || 0), time: new Date(m.regularMarketTime * 1000).toISOString(), hist };
}
async function marketItem([category, code, label, yahoo]) {
  const q = `category=${category}&reutersCode=${encodeURIComponent(code)}`;
  const [d, p] = await Promise.all([
    get(`https://m.stock.naver.com/front-api/marketIndex/productDetail?${q}`),
    safe(`${code} 시세`, () => (yahoo ? yahooFuture(yahoo) : get(`https://m.stock.naver.com/front-api/marketIndex/prices?${q}&page=1&pageSize=60`))),
  ]);
  if (!d.isSuccess) throw new Error(d.message || 'fail');
  const r = d.result;
  const unit = r.unit || r.currencyType?.name || '';
  if (yahoo && p) return { id: code, name: label, fullName: r.name, ...p, unit };
  const dir = dirOf(r.fluctuationsType);
  const hist = (p?.result || []).map(x => ({ t: String(x.localTradedAt).slice(0, 10), c: num(x.closePrice) })).reverse();
  return { id: code, name: label, fullName: r.name, price: num(r.closePrice), change: signed(r.fluctuations, dir), pct: signed(r.fluctuationsRatio, dir), dir, time: r.localTradedAt, unit, hist };
}

// ---------- 종목 ----------
function normStock(s) {
  const dir = dirOf(s.compareToPreviousPrice);
  return {
    code: s.itemCode || s.reutersCode, name: s.stockName, price: num(s.closePrice), change: signed(s.compareToPreviousClosePrice, dir), pct: signed(s.fluctuationsRatio, dir), dir,
    limit: /UPPER|LOWER/.test(s.compareToPreviousPrice?.name || ''), volume: num(s.accumulatedTradingVolume), value: s.accumulatedTradingValueKrwHangeul || null, mcap: s.marketValueHangeul || null,
  };
}
async function rankings() {
  const out = {};
  for (const mkt of ['KOSPI', 'KOSDAQ']) {
    out[mkt] = {};
    for (const [key, path_] of [['mcap', 'marketValue'], ['up', 'up'], ['down', 'down'], ['volume', 'quantTop'], ['value', 'priceTop']]) {
      out[mkt][key] = await safe(`순위 ${mkt} ${key}`, async () => (await get(`https://m.stock.naver.com/api/stocks/${path_}/${mkt}?page=1&pageSize=15`)).stocks.map(normStock), []);
    }
  }
  return out;
}

async function stockNews(code) {
  const j = await get(`https://m.stock.naver.com/api/news/stock/${code}?pageSize=12&page=1`);
  return j.flatMap(g => g.items || []).map(n => ({
    title: n.titleFull || n.title, summary: n.body, press: n.officeName, time: fmtDt(n.datetime), url: n.mobileNewsUrl || `https://n.news.naver.com/mnews/article/${n.officeId}/${n.articleId}`, thumb: n.imageOriginLink || null, code,
  }));
}
const fmtDt = s => { s = String(s || ''); return s.length >= 12 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}` : s; };

async function watchStock(code) {
  const [b, integ] = await Promise.all([
    get(`https://m.stock.naver.com/api/stock/${code}/basic`),
    safe(`${code} 통합`, () => get(`https://m.stock.naver.com/api/stock/${code}/integration`)),
  ]);
  const hist = [], fin = null;
  const dir = dirOf(b.compareToPreviousPrice);
  const inf = Object.fromEntries((integ?.totalInfos || []).map(x => [x.code, x.value]));
  let finance = null;
  if (fin?.financeInfo) {
    const cols = fin.financeInfo.trTitleList || [];
    finance = {
      cols: cols.map(c => ({ key: c.key, title: c.title, consensus: c.isConsensus === 'Y' })),
      rows: (fin.financeInfo.rowList || []).slice(0, 12).map(r => ({ title: r.title, values: cols.map(c => r.columns?.[c.key]?.value ?? null) })),
    };
  }
  return {
    code, name: b.stockName, market: b.stockExchangeType?.nameKor || b.stockExchangeName || '', price: num(b.closePrice), change: signed(b.compareToPreviousClosePrice, dir), pct: signed(b.fluctuationsRatio, dir), dir,
    time: b.localTradedAt, industryCode: integ?.industryCode || null,
    info: {
      open: num(inf.openPrice), high: num(inf.highPrice), low: num(inf.lowPrice), volume: num(inf.accumulatedTradingVolume), tradingValue: inf.accumulatedTradingValue || null,
      mcap: inf.marketValue || null, foreignRate: num(inf.foreignRate), high52: num(inf.highPriceOf52Weeks), low52: num(inf.lowPriceOf52Weeks),
      per: num(inf.per), eps: num(inf.eps), cnsPer: num(inf.cnsPer), cnsEps: num(inf.cnsEps), pbr: num(inf.pbr), bps: num(inf.bps), divYield: num(inf.dividendYieldRatio), dps: num(inf.dividend),
    },
    consensus: integ?.consensusInfo ? { date: integ.consensusInfo.createDate, opinion: num(integ.consensusInfo.recommMean), target: num(integ.consensusInfo.priceTargetMean) } : null,
    flows: (integ?.dealTrendInfos || []).map(f => ({ date: ymd(f.bizdate), foreign: num(f.foreignerPureBuyQuant), institution: num(f.organPureBuyQuant), individual: num(f.individualPureBuyQuant), foreignHold: num(f.foreignerHoldRatio), close: num(f.closePrice) })),
    research: (integ?.researches || []).slice(0, 4).map(r => ({ title: r.tit, broker: r.bnm, date: ymd(r.wdt), url: `https://m.stock.naver.com/research/company/${r.id}` })),
    irSchedule: integ?.irScheduleInfo || null, shareholdersMeeting: integ?.shareholdersMeetingInfo || null,
    finance, hist,
  };
}

async function usStock(code) {
  const b = await get(`https://api.stock.naver.com/stock/${encodeURIComponent(code)}/basic`);
  const dir = dirOf(b.compareToPreviousPrice);
  return { code, symbol: b.symbolCode, name: b.stockName, nameEng: b.stockNameEng, price: num(b.closePrice), change: signed(b.compareToPreviousClosePrice, dir), pct: signed(b.fluctuationsRatio, dir), dir, time: b.localTradedAt, currency: b.currencyType?.name || 'USD' };
}

// ---------- 업종·테마 ----------
async function groups(kind) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const j = await get(`https://m.stock.naver.com/api/stocks/${kind}?page=${page}&pageSize=100`);
    all.push(...(j.groups || []));
    if (all.length >= (j.totalCount || 0) || !(j.groups || []).length) break;
  }
  return all.map(g => ({ no: g.no, name: g.name, pct: num(g.changeRate), total: g.totalCount, rise: g.riseCount, fall: g.fallCount, steady: g.steadyCount }));
}
async function groupLeaders(kind, no) {
  const j = await get(`https://m.stock.naver.com/api/stocks/${kind}/${no}?page=1&pageSize=5`);
  return (j.stocks || []).map(normStock).map(s => ({ code: s.code, name: s.name, pct: s.pct }));
}

// ---------- 뉴스 ----------
async function newsList(category) {
  const j = await get(`https://m.stock.naver.com/api/news/list?category=${category}&pageSize=30&page=1`);
  return j.map(n => ({ title: n.tit, summary: n.subcontent, press: n.ohnm, time: fmtDt(n.dt), url: `https://n.news.naver.com/mnews/article/${n.oid}/${n.aid}`, thumb: n.thumbUrl || null }));
}

// ---------- FRED 거시지표 ----------
const FRED = [
  // group, id, name, transform, unit, freq
  ['미국', 'CPIAUCSL', '소비자물가 CPI (YoY)', 'yoy', '%', 'M'],
  ['미국', 'CPILFESL', '근원 CPI (YoY)', 'yoy', '%', 'M'],
  ['미국', 'PCEPILFE', '근원 PCE 물가 (YoY)', 'yoy', '%', 'M'],
  ['미국', 'UNRATE', '실업률', 'level', '%', 'M'],
  ['미국', 'PAYEMS', '비농업 고용 증감', 'diff', '천명', 'M'],
  ['미국', 'ICSA', '신규 실업수당 청구', 'level', '건', 'W'],
  ['미국', 'FEDFUNDS', '연방기금금리', 'level', '%', 'M'],
  ['미국', 'RSAFS', '소매판매 (MoM)', 'mom', '%', 'M'],
  ['미국', 'INDPRO', '산업생산 (YoY)', 'yoy', '%', 'M'],
  ['미국', 'UMCSENT', '미시간대 소비자심리', 'level', 'pt', 'M'],
  ['미국', 'HOUST', '주택착공', 'level', '천호', 'M'],
  ['미국', 'M2SL', 'M2 통화량 (YoY)', 'yoy', '%', 'M'],
  ['한국', 'LRHUTTTTKRM156S', '한국 실업률', 'level', '%', 'M'],
  ['한국', 'XTEXVA01KRM667S', '한국 수출 (YoY)', 'yoy', '%', 'M'],
  ['한국', 'XTIMVA01KRM667S', '한국 수입 (YoY)', 'yoy', '%', 'M'],
  ['한국', 'IRSTCI01KRM156N', '한국 콜금리', 'level', '%', 'M'],
  ['위험지표', 'T10Y2Y', '미 장단기 금리차 (10Y-2Y)', 'level', '%p', 'D'],
  ['위험지표', 'BAMLH0A0HYM2', '하이일드 스프레드', 'level', '%p', 'D'],
  ['위험지표', 'VIXCLS', 'VIX (FRED)', 'level', 'pt', 'D'],
  ['위험지표', 'DTWEXBGS', '달러인덱스 (Broad)', 'level', 'pt', 'D'],
];
// FRED_API_KEY 가 있으면 공식 API(api.stlouisfed.org), 없으면 CSV 다운로드 사용
// (GitHub Actions 서버에서는 CSV 주소가 응답하지 않는 경우가 있어 API 키 사용을 권장)
async function fredRaw(id, start) {
  const key = process.env.FRED_API_KEY;
  if (key) {
    const j = await get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json&observation_start=${start}`, { timeout: 40000 });
    return (j.observations || []).filter(o => o.value !== '.').map(o => ({ d: o.date, v: +o.value }));
  }
  const csv = await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`, { type: 'text', referer: 'https://fred.stlouisfed.org/', timeout: 40000 });
  return csv.trim().split('\n').slice(1).map(l => l.split(',')).filter(([, v]) => v && v !== '.').map(([d, v]) => ({ d, v: +v }));
}
async function fredSeries([group, id, name, transform, unit, freq]) {
  const start = new Date(); start.setFullYear(start.getFullYear() - (freq === 'D' ? 2 : 5));
  const raw = await fredRaw(id, start.toISOString().slice(0, 10));
  let pts = raw;
  if (transform === 'yoy') pts = raw.map((p, i) => { const base = raw.find(q => q.d === shiftYear(p.d)); return base ? { d: p.d, v: (p.v / base.v - 1) * 100 } : null; }).filter(Boolean);
  if (transform === 'mom') pts = raw.slice(1).map((p, i) => ({ d: p.d, v: (p.v / raw[i].v - 1) * 100 }));
  if (transform === 'diff') pts = raw.slice(1).map((p, i) => ({ d: p.d, v: p.v - raw[i].v }));
  const keep = freq === 'D' ? 300 : freq === 'W' ? 104 : 36;
  pts = pts.slice(-keep).map(p => ({ d: p.d, v: Math.round(p.v * 1000) / 1000 }));
  if (!pts.length) throw new Error('데이터 없음');
  return { group, id, name, unit, freq, last: pts.at(-1), prev: pts.at(-2) || null, points: pts };
}
const shiftYear = d => `${+d.slice(0, 4) - 1}${d.slice(4)}`;

// ---------- 일정(달력) ----------
const NASDAQ_HEADERS = { referer: 'https://www.nasdaq.com/' };
const COUNTRY_KO = { 'United States': '미국', 'South Korea': '한국', China: '중국', Japan: '일본', 'Euro Area': '유로존' };
const US_KEY = /Note Auction|Bond Auction|TIPS Auction|CPI|PPI|Nonfarm|Non-Farm|Unemployment Rate|Fed |FOMC|Interest Rate|GDP|Retail Sales|ISM|PCE|Jobless Claims|Michigan|Industrial Production|Housing Starts|JOLTS|Powell|Durable Goods|Consumer Confidence|Beige Book/i;
const OTHER_KEY = /Interest Rate|Inflation|CPI|GDP|PMI|Unemployment|Trade Balance|Exports|Retail Sales|Industrial Production/i;

// Nasdaq 일정의 'gmt' 필드는 실제로 미국 동부시간(ET) → KST 로 변환
function isUsDst(dateStr) {
  const y = +dateStr.slice(0, 4);
  const start = nthWeekday(y, 2, 0, 2).toISOString().slice(0, 10); // 3월 둘째 일요일
  const end = nthWeekday(y, 10, 0, 1).toISOString().slice(0, 10); // 11월 첫째 일요일
  return dateStr >= start && dateStr < end;
}
function etToKst(dateStr, et) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(et || '');
  if (!m) return { date: dateStr, time: '' };
  const offset = isUsDst(dateStr) ? 13 : 14;
  const d = new Date(`${dateStr}T${m[1].padStart(2, '0')}:${m[2]}:00Z`);
  const k = new Date(d.getTime() + offset * 3600e3);
  return { date: k.toISOString().slice(0, 10), time: k.toISOString().slice(11, 16) };
}
const TITLE_KO = [
  [/Fed Interest Rate Decision/i, 'FOMC 기준금리 결정'], [/FOMC Minutes/i, 'FOMC 의사록'], [/FOMC Economic Projections/i, 'FOMC 경제전망'], [/FOMC Statement/i, 'FOMC 성명서'], [/FOMC Press Conference/i, 'FOMC 기자회견 (파월 의장)'], [/Fed Chair Powell Speech/i, '파월 의장 연설'],
  [/BoK Interest Rate Decision/i, '한국은행 기준금리 결정'], [/BoJ Interest Rate Decision/i, '일본은행 금리 결정'], [/ECB Interest Rate Decision/i, 'ECB 금리 결정'], [/Loan Prime Rate/i, 'LPR 대출우대금리'],
  [/Non ?Farm Payrolls/i, '비농업 고용'], [/Initial Jobless Claims/i, '신규 실업수당 청구'], [/Continuing Jobless Claims/i, '연속 실업수당 청구'], [/Unemployment Rate/i, '실업률'], [/JOLTs Job Openings/i, 'JOLTS 구인건수'],
  [/Core PCE Price Index/i, '근원 PCE 물가'], [/PCE Price Index/i, 'PCE 물가'], [/Core Inflation Rate/i, '근원 물가상승률'], [/Inflation Rate/i, '물가상승률'], [/Core PPI/i, '근원 PPI'], [/PPI/i, '생산자물가 PPI'], [/Core CPI/i, '근원 CPI'], [/CPI/i, 'CPI'],
  [/GDP Growth Rate/i, 'GDP 성장률'], [/GDP/i, 'GDP'], [/Retail Sales/i, '소매판매'], [/Industrial Production/i, '산업생산'], [/Housing Starts/i, '주택착공'], [/Durable Goods Orders/i, '내구재 주문'],
  [/ISM Manufacturing PMI/i, 'ISM 제조업 PMI'], [/ISM Services PMI/i, 'ISM 서비스업 PMI'], [/ISM/i, 'ISM'], [/Manufacturing PMI/i, '제조업 PMI'], [/Services PMI/i, '서비스업 PMI'], [/Composite PMI/i, '종합 PMI'],
  [/Michigan Consumer Sentiment/i, '미시간대 소비자심리'], [/Consumer Confidence/i, '소비자신뢰지수'], [/Beige Book/i, '베이지북'],
  [/Interest Rate Decision/i, '기준금리 결정'], [/Trade Balance/i, '무역수지'], [/Exports/i, '수출'], [/Imports/i, '수입'], [/Business Confidence/i, '기업경기실사'], [/Current Account/i, '경상수지'],
];
const toKo = s => { for (const [re, ko] of TITLE_KO) if (re.test(s)) return s.replace(re, ko); return s; };
const HIGH_IMPORTANCE = /Interest Rate Decision|Non ?Farm Payrolls$|^CPI$|^Core CPI$|^CPI YoY|Inflation Rate YoY|Core PCE Price Index YoY|GDP Growth Rate|FOMC Minutes|FOMC Economic Projections|FOMC Statement|FOMC Press Conference|Fed Chair Powell|^Exports YoY|^Unemployment Rate$|^Retail Sales MoM$|ISM Manufacturing PMI$/i;
const SKIP_EVENTS = /FOMC Member|Fed .* Speech|Fed (Governor|President)|Bill Auction|API Crude|EIA |Baker Hughes|MBA |Redbook/i;
// 미 국채 입찰 (단기 Bill 제외, Note·Bond·TIPS). 10년·30년물은 중요 표시
const TREASURY = /(\d+)-Year (Note|Bond|TIPS) Auction/i;
const treasuryTitle = name => { const m = TREASURY.exec(name); return m[2].toUpperCase() === 'TIPS' ? `미 물가연동국채(TIPS) ${m[1]}년물 입찰` : `미 국채 ${m[1]}년물 입찰`; };
const clean = s => (s == null ? '' : String(s).replace(/&nbsp;/g, '').trim());

async function nasdaqDay(dateStr, weekday, usSymbols, divWatch) {
  const events = [];
  const econ = await safe(`경제일정 ${dateStr}`, () => get(`https://api.nasdaq.com/api/calendar/economicevents?date=${dateStr}`, NASDAQ_HEADERS));
  for (const r of econ?.data?.rows || []) {
    const country = COUNTRY_KO[r.country];
    if (!country || SKIP_EVENTS.test(r.eventName || '')) continue;
    if (country === '미국' ? !US_KEY.test(r.eventName) : country !== '한국' && !OTHER_KEY.test(r.eventName)) continue;
    const { date, time } = etToKst(dateStr, r.gmt);
    const name = clean(r.eventName);
    if (country === '미국' && TREASURY.test(name)) {
      events.push({ date, time, type: 'treasury', country, title: treasuryTitle(name), orig: name, imp: /^(10|30)-Year/.test(name) ? 2 : 1, actual: clean(r.actual), consensus: clean(r.consensus), previous: clean(r.previous) });
      continue;
    }
    events.push({ date, time, type: 'econ', country, title: toKo(name), orig: name, imp: HIGH_IMPORTANCE.test(name) ? 2 : 1, actual: clean(r.actual), consensus: clean(r.consensus), previous: clean(r.previous) });
  }
  if (!weekday) return events;
  const earn = await safe(`실적일정 ${dateStr}`, () => get(`https://api.nasdaq.com/api/calendar/earnings?date=${dateStr}`, NASDAQ_HEADERS));
  for (const r of earn?.data?.rows || []) {
    const cap = num(r.marketCap) || 0;
    if (cap < cfg.calendar.minEarningsMarketCapUSD && !usSymbols.has(r.symbol)) continue;
    const when = /after/.test(r.time) ? '장마감 후' : /pre/.test(r.time) ? '장 시작 전' : '';
    events.push({ date: dateStr, time: when, type: 'earnings', country: '미국', title: `${r.symbol} ${r.name} 실적발표`, symbol: r.symbol, consensus: clean(r.epsForecast), previous: clean(r.lastYearEPS), cap });
  }
  const div = await safe(`배당일정 ${dateStr}`, () => get(`https://api.nasdaq.com/api/calendar/dividends?date=${dateStr}`, NASDAQ_HEADERS));
  for (const r of div?.data?.calendar?.rows || []) {
    if (!divWatch.has(r.symbol)) continue;
    events.push({ date: dateStr, time: '', type: 'dividend', country: '미국', title: `${r.symbol} 배당락 ($${r.dividend_Rate})`, symbol: r.symbol, detail: `지급일 ${r.payment_Date} · 기준일 ${r.record_Date} · 연간 $${r.indicated_Annual_Dividend}` });
  }
  return events;
}

function nthWeekday(y, m, weekday, n) { // m: 0-based
  const d = new Date(Date.UTC(y, m, 1));
  const shift = (weekday - d.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(y, m, 1 + shift + (n - 1) * 7));
}
function ruleEvents(year, month) { // month 0-based
  const ev = [];
  const iso = d => d.toISOString().slice(0, 10);
  const optExp = nthWeekday(year, month, 4, 2);
  const quad = [2, 5, 8, 11].includes(month);
  ev.push({ date: iso(optExp), type: 'derivative', country: '한국', title: quad ? '선물·옵션 동시만기일 (쿼드러플 위칭)' : '코스피200 옵션 만기일', time: '15:20' });
  ev.push({ date: iso(nthWeekday(year, month, 5, 3)), type: 'derivative', country: '미국', title: quad ? '미국 선물·옵션 동시만기 (트리플 위칭)' : '미국 월간 옵션 만기', time: '' });
  if (month === 11) {
    ev.push({ date: `${year}-12-31`, type: 'holiday', country: '한국', title: '증시 휴장 (연말)', time: '' });
    let d = new Date(Date.UTC(year, 11, 30));
    while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() - 864e5);
    ev.push({ date: iso(d), type: 'dividend', country: '한국', title: '연말 폐장일 · 12월 결산법인 배당 확인 (기업별 기준일 상이)', time: '' });
  }
  if (month === 0) ev.push({ date: `${year}-01-02`, type: 'holiday', country: '한국', title: '증시 개장일 (10시 개장)', time: '10:00' });
  return ev;
}

async function calendar(prevEvents, watch) {
  const now = kstNow();
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const start = new Date(Date.UTC(y, m, 1));
  const end = new Date(Date.UTC(y, m + 2, 0));
  const days = [];
  for (let d = start; d <= end; d = new Date(d.getTime() + 864e5)) days.push(d);
  const usSymbols = new Set(cfg.usStocks.map(s => s.split('.')[0]));
  const divWatch = new Set(cfg.usDividendWatch);
  const errBefore = errors.length;
  const perDay = await mapLimit(days, 4, d => nasdaqDay(d.toISOString().slice(0, 10), ![0, 6].includes(d.getUTCDay()), usSymbols, divWatch));
  let remote = perDay.flat();
  const failed = errors.length - errBefore;
  if (failed > days.length) { // 대부분 실패 → 이전 데이터 유지
    remote = (prevEvents || []).filter(e => e.source === 'nasdaq');
    errors.push('Nasdaq 일정 대부분 실패 → 이전 일정 데이터 사용');
  } else remote.forEach(e => (e.source = 'nasdaq'));
  const rules = [...ruleEvents(y, m), ...ruleEvents(m === 11 ? y + 1 : y, (m + 1) % 12)];
  const stockEvents = [];
  for (const s of watch) {
    if (s.irSchedule) stockEvents.push({ date: String(s.irSchedule.date || s.irSchedule.irDate || '').slice(0, 10), type: 'earnings', country: '한국', title: `${s.name} IR/실적`, detail: JSON.stringify(s.irSchedule).slice(0, 200) });
    if (s.shareholdersMeeting) stockEvents.push({ date: String(s.shareholdersMeeting.date || s.shareholdersMeeting.meetingDate || '').slice(0, 10), type: 'meeting', country: '한국', title: `${s.name} 주주총회` });
  }
  const custom = (cfg.customEvents || []).map(e => ({ type: 'custom', country: '한국', time: '', ...e }));
  const all = [...remote, ...rules, ...stockEvents.filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.date)), ...custom];
  all.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), events: all };
}

// ---------- 실행 ----------
async function readJson(file, fallback) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; } }

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  let prev = await readJson(path.join(OUT, 'latest.json'), null);
  // GitHub Actions 처럼 로컬에 이전 데이터가 없으면 배포된 사이트에서 가져옴
  if (!prev && process.env.PREV_DATA_URL) prev = await safe('이전 데이터', () => get(process.env.PREV_DATA_URL, { timeout: 30000 }));
  prev ||= {};
  console.log('[1/8] 지수');
  const domestic = (await mapLimit(DOMESTIC_INDICES, 3, i => safe(`지수 ${i[0]}`, () => domesticIndex(i)))).filter(Boolean);
  const foreign = (await mapLimit(FOREIGN_INDICES, 4, i => safe(`해외지수 ${i[0]}`, () => foreignIndex(i)))).filter(Boolean);

  console.log('[2/8] 환율·금리·원자재');
  const markets = {};
  for (const [k, list] of Object.entries(MARKET_ITEMS)) markets[k] = (await mapLimit(list, 4, i => safe(`${k} ${i[1]}`, () => marketItem(i)))).filter(Boolean);

  console.log('[3/8] 관심종목');
  const watch = (await mapLimit(cfg.watchlist, 4, c => safe(`종목 ${c}`, () => watchStock(c)))).filter(Boolean);
  // 미국종목·업종·테마·순위는 화면에서 제외되어 수집하지 않음
  const us = [], industries = [], themes = [], rank = {};

  console.log('[5/8] 뉴스');
  const news = { main: await safe('주요뉴스', () => newsList('mainnews'), []), flash: await safe('속보', () => newsList('flashnews'), []), rank: await safe('많이 본 뉴스', () => newsList('ranknews'), []), sectors: [], stocks: {} };
  const newsCodes = [...new Set([...cfg.watchlist, ...cfg.sectors.flatMap(s => s.codes)])];
  const newsByCode = {};
  await mapLimit(newsCodes, 4, async c => { newsByCode[c] = await safe(`종목뉴스 ${c}`, () => stockNews(c), []); });
  const nameOf = Object.fromEntries(watch.map(s => [s.code, s.name]));
  for (const c of cfg.watchlist) news.stocks[c] = newsByCode[c] || [];
  for (const sec of cfg.sectors) {
    const seen = new Set();
    const items = sec.codes.flatMap(c => newsByCode[c] || []).filter(n => { const k = n.url || n.title; if (seen.has(k)) return false; seen.add(k); return true; });
    items.sort((a, b) => b.time.localeCompare(a.time));
    news.sectors.push({ name: sec.name, codes: sec.codes, items: items.slice(0, 30) });
  }

  console.log('[6/8] 거시지표(FRED)');
  const prevMacro = Object.fromEntries((prev.macro || []).map(m => [m.id, m]));
  const macro = (await mapLimit(FRED, 3, async s => {
    const fresh = await safe(`FRED ${s[1]}`, () => fredSeries(s));
    if (fresh) return fresh;
    return prevMacro[s[1]] ? { ...prevMacro[s[1]], stale: true } : null; // 실패 시 직전 값 유지
  })).filter(Boolean);

  console.log('[7/8] 일정');
  const cal = await safe('일정', () => calendar(prev.calendar?.events, watch), prev.calendar || { events: [] });

  console.log('[8/8] 수급 기록 저장');
  const flowFile = path.join(OUT, 'flow-history.json');
  const flowHist = await readJson(flowFile, {});
  for (const d of domestic) {
    if (!d.flow?.date) continue;
    flowHist[d.id] ||= {};
    flowHist[d.id][d.flow.date] = { personal: d.flow.personal, foreign: d.flow.foreign, institution: d.flow.institution, program: d.program?.total ?? null, rise: d.breadth?.rise ?? null, fall: d.breadth?.fall ?? null };
    const keys = Object.keys(flowHist[d.id]).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 260))) delete flowHist[d.id][k];
  }
  await fs.writeFile(flowFile, JSON.stringify(flowHist));

  const now = kstNow();
  const data = {
    updatedAt: `${kstDateStr(now)} ${now.toISOString().slice(11, 16)} KST`,
    elapsedSec: Math.round((Date.now() - started) / 1000),
    indices: { domestic, foreign }, markets, watch, us, industries, themes, rankings: rank, news, macro, calendar: cal, flowHistory: flowHist,
    names: nameOf, sectorsConfig: cfg.sectors, errors,
  };
  const json = JSON.stringify(data);
  await fs.writeFile(path.join(OUT, 'latest.json'), json);
  await fs.writeFile(path.join(OUT, 'latest.js'), `window.__DATA__=${json};`);
  console.log(`완료: ${data.updatedAt}, ${data.elapsedSec}초, 오류 ${errors.length}건, ${(json.length / 1024).toFixed(0)}KB`);
  if (errors.length) console.log(errors.map(e => ' - ' + e).join('\n'));
}

main().catch(e => { console.error('치명적 오류:', e); process.exit(1); });
