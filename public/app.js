/* 모닝 마켓 대시보드 – 화면 렌더링 */
(() => {
  'use strict';
  const D = window.__DATA__;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  if (!D) { $('#nodata').hidden = false; return; }

  const UP = '#f04452', DOWN = '#3485fa', FLAT = '#9aa3b5', GRID = '#222a3a', MUTED = '#8a93a6';

  // ---------- 유틸 ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const decoder = document.createElement('textarea');
  const decode = s => { decoder.innerHTML = s ?? ''; return decoder.value; };
  const txt = s => esc(decode(s));
  const safeUrl = u => (/^https:\/\//.test(u || '') ? u : '#');
  // 출처 링크
  const src = (u, l = '출처') => `<a class="src" href="${esc(safeUrl(u))}" target="_blank" rel="noopener">${esc(l)} ↗</a>`;
  const naverIdx = id => (id.startsWith('.') ? `https://m.stock.naver.com/worldstock/index/${encodeURIComponent(id)}/total` : `https://m.stock.naver.com/domestic/index/${encodeURIComponent(id)}/total`);
  const naverStock = code => `https://m.stock.naver.com/domestic/stock/${encodeURIComponent(code)}/total`;
  const naverMkt = id => {
    const c = /^FX_/.test(id) ? 'exchange' : ['USDJPY', 'EURUSD'].includes(id) ? 'exchangeWorld' : /YT=RR$/.test(id) ? 'bond' : /^(CL|LCO|NG)/.test(id) ? 'energy' : /^(GC|SI|HG)/.test(id) ? 'metals' : 'agricultural';
    return `https://m.stock.naver.com/marketindex/${c}/${encodeURIComponent(id)}`;
  };
  const naverGroup = (kind, no) => `https://finance.naver.com/sise/sise_group_detail.naver?type=${kind === 'theme' ? 'theme' : 'upjong'}&no=${encodeURIComponent(no)}`;
  const fredUrl = id => `https://fred.stlouisfed.org/series/${encodeURIComponent(id)}`;
  const noLink = fn => e => { if (!e.target.closest('a')) fn(e); };
  const isNum = v => typeof v === 'number' && isFinite(v);
  const fmt = (v, d = 2) => (isNum(v) ? v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-');
  const fmtS = (v, d = 2) => (isNum(v) ? (v > 0 ? '+' : '') + fmt(v, d) : '-');
  const pct = (v, d = 2) => (isNum(v) ? fmtS(v, d) + '%' : '-');
  const cls = v => (!isNum(v) || v === 0 ? 'flat' : v > 0 ? 'up' : 'down');
  const arrow = v => (!isNum(v) || v === 0 ? '' : v > 0 ? '▲' : '▼');
  const decOf = v => (!isNum(v) ? 2 : Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 10 ? 2 : 3);
  const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const byId = Object.fromEntries([...D.indices.domestic, ...D.indices.foreign].map(x => [x.id, x]));
  const mk = Object.fromEntries(Object.values(D.markets).flat().map(x => [x.id, x]));
  const macroById = Object.fromEntries(D.macro.map(m => [m.id, m]));

  function spark(values, w = 200, h = 40, color) {
    const v = values.filter(isNum);
    if (v.length < 2) return '';
    const min = Math.min(...v), max = Math.max(...v), r = max - min || 1;
    const pts = v.map((x, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (x - min) / r * (h - 4)).toFixed(1)}`).join(' ');
    const c = color || (v.at(-1) >= v[0] ? UP : DOWN);
    const id = 'g' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" height="${h}"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><polygon points="0,${h} ${pts} ${w},${h}" fill="url(#${id})"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
  }

  // ---------- 기술적 지표 ----------
  const sma = (a, n) => a.map((_, i) => (i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n));
  const ema = (a, n) => { const k = 2 / (n + 1); let prev = null; return a.map((x, i) => { if (x == null) return null; prev = prev == null ? x : x * k + prev * (1 - k); return i < n - 1 ? null : prev; }); };
  function rsi(c, n = 14) {
    const out = Array(c.length).fill(null); let g = 0, l = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
      if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
      else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
    }
    return out;
  }
  function macd(c) {
    const e12 = ema(c, 12), e26 = ema(c, 26);
    const line = c.map((_, i) => (e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null));
    const start = line.findIndex(x => x != null);
    const sig = Array(c.length).fill(null);
    if (start >= 0) { const s = ema(line.slice(start), 9); s.forEach((x, i) => (sig[start + i] = x)); }
    return { line, sig, hist: line.map((x, i) => (x != null && sig[i] != null ? x - sig[i] : null)) };
  }
  function bollinger(c, n = 20, k = 2) {
    const m = sma(c, n);
    const sd = c.map((_, i) => { if (i < n - 1) return null; const s = c.slice(i - n + 1, i + 1), mu = m[i]; return Math.sqrt(s.reduce((a, x) => a + (x - mu) ** 2, 0) / n); });
    return { mid: m, up: m.map((x, i) => (x == null ? null : x + k * sd[i])), dn: m.map((x, i) => (x == null ? null : x - k * sd[i])) };
  }
  function stoch(hist, n = 14, sk = 3, sd = 3) {
    const raw = hist.map((_, i) => { if (i < n - 1) return null; const s = hist.slice(i - n + 1, i + 1); const hh = Math.max(...s.map(x => x.h)), ll = Math.min(...s.map(x => x.l)); return hh === ll ? 50 : (hist[i].c - ll) / (hh - ll) * 100; });
    const smooth = (a, p) => a.map((_, i) => { const s = a.slice(Math.max(0, i - p + 1), i + 1); return s.length < p || s.some(x => x == null) ? null : s.reduce((x, y) => x + y, 0) / p; });
    const k = smooth(raw, sk); return { k, d: smooth(k, sd) };
  }
  function analyze(hist) {
    if (!hist || hist.length < 30) return null;
    const c = hist.map(x => x.c), n = c.length - 1;
    const ma5 = sma(c, 5), ma20 = sma(c, 20), ma60 = sma(c, 60), ma120 = sma(c, 120);
    const r = rsi(c), m = macd(c), bb = bollinger(c), st = stoch(hist);
    let cross = null;
    for (let i = n; i > n - 10 && i > 0; i--) {
      if (ma5[i] == null || ma20[i] == null || ma5[i - 1] == null || ma20[i - 1] == null) break;
      if (ma5[i - 1] <= ma20[i - 1] && ma5[i] > ma20[i]) { cross = { type: 'golden', ago: n - i }; break; }
      if (ma5[i - 1] >= ma20[i - 1] && ma5[i] < ma20[i]) { cross = { type: 'dead', ago: n - i }; break; }
    }
    const vol20 = sma(hist.map(x => x.v), 20)[n];
    const pctB = bb.up[n] != null ? (c[n] - bb.dn[n]) / (bb.up[n] - bb.dn[n]) * 100 : null;
    const h52 = Math.max(...hist.slice(-250).map(x => x.h)), l52 = Math.min(...hist.slice(-250).map(x => x.l));
    const macdUp = m.line[n] != null && m.sig[n] != null && m.line[n] > m.sig[n];
    const macdCross = m.hist[n] != null && m.hist[n - 1] != null && Math.sign(m.hist[n]) !== Math.sign(m.hist[n - 1]);
    let score = 0;
    if (ma20[n] && c[n] > ma20[n]) score++; else score--;
    if (ma60[n] && c[n] > ma60[n]) score++; else score--;
    if (macdUp) score++; else score--;
    if (r[n] != null) { if (r[n] < 30) score++; if (r[n] > 70) score--; }
    if (cross?.type === 'golden') score++; if (cross?.type === 'dead') score--;
    return {
      close: c[n], ma5: ma5[n], ma20: ma20[n], ma60: ma60[n], ma120: ma120[n], rsi: r[n], macd: m.line[n], macdSig: m.sig[n], macdHist: m.hist[n], macdUp, macdCross,
      stochK: st.k[n], stochD: st.d[n], pctB, cross, volRatio: vol20 ? hist[n].v / vol20 : null, h52, l52, score,
      series: { ma5, ma20, ma60, ma120, rsi: r, macd: m, bb, stoch: st },
    };
  }
  const signalChip = a => {
    if (!a) return '<span class="signal neutral">-</span>';
    const s = a.score;
    return s >= 3 ? '<span class="signal buy">강한 상승추세</span>' : s >= 1 ? '<span class="signal buy">상승 우위</span>' : s <= -3 ? '<span class="signal sell">강한 하락추세</span>' : s <= -1 ? '<span class="signal sell">하락 우위</span>' : '<span class="signal neutral">중립</span>';
  };

  // ---------- 헤더 ----------
  $('#updated').textContent = `최종 업데이트 ${D.updatedAt} · 매일 07:00 자동 갱신`;
  if (D.errors?.length) {
    $('#errors').innerHTML = `<details><summary>수집 중 경고 ${D.errors.length}건</summary><pre class="small">${esc(D.errors.join('\n'))}</pre></details>`;
  }
  // 현재 섹션 표시
  const navLinks = $$('#nav a');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
  $$('main > section').forEach(s => io.observe(s));

  // ---------- 개요: 브리핑 ----------
  function renderBrief() {
    const k = byId.KOSPI, q = byId.KOSDAQ, sp = byId['.INX'], nq = byId['.IXIC'], sox = byId['.SOX'], vix = byId['.VIX'];
    const usd = mk.FX_USDKRW, us10 = mk['US10YT=RR'], kr3 = mk['KR3YT=RR'], wti = mk.CLcv1, gold = mk.GCcv1;
    const li = (tag, html) => `<li><span class="tag">${tag}</span><span>${html}</span></li>`;
    const ch = (x, d = 2) => (x ? `<b>${esc(x.name)}</b> ${fmt(x.price, d)} <span class="${cls(x.pct)}">${pct(x.pct)}</span>` : '-');
    const flowTxt = k?.flow ? ['foreign', 'institution', 'personal'].map(t => `${{ foreign: '외국인', institution: '기관', personal: '개인' }[t]} <span class="${cls(k.flow[t])}">${fmtS(k.flow[t], 0)}억</span>`).join(' · ') : '-';
    const items = [
      li('미국 증시', [sp, nq, sox].map(x => ch(x)).join(' &nbsp; ')),
      li('국내 증시', [k, q].map(x => ch(x)).join(' &nbsp; ')),
      li('코스피 수급', flowTxt + (k?.flow ? ` <span class="muted small">(${esc(k.flow.date)})</span>` : '')),
      li('환율·금리', `${ch(usd)} &nbsp; ${ch(us10, 3)} &nbsp; ${ch(kr3, 3)}`),
      li('원자재', `${ch(wti)} &nbsp; ${ch(gold)}`),
      li('변동성', vix ? `VIX ${fmt(vix.price)} <span class="${cls(vix.pct)}">${pct(vix.pct)}</span> → ${vix.price >= 30 ? '<b class="up">공포 구간</b>' : vix.price >= 20 ? '<b style="color:#f5a142">경계 구간</b>' : '<b class="down">안정 구간</b>'}` : '-'),
    ];
    const ka = analyze(k?.hist);
    if (ka) items.push(li('코스피 추세', `20일선 ${fmt(ka.ma20)} 대비 <span class="${cls(ka.close - ka.ma20)}">${pct((ka.close / ka.ma20 - 1) * 100)}</span> · RSI ${fmt(ka.rsi, 1)} · MACD ${ka.macdUp ? '<span class="up">매수 신호</span>' : '<span class="down">매도 신호</span>'} ${signalChip(ka)}`));
    $('#brief').innerHTML = `<h3>오늘의 시장 브리핑 <span class="hint">아래 지수·환율·수급 데이터 요약</span> ${src('https://m.stock.naver.com/', '네이버 증권')}</h3><ul class="brief-list">${items.join('')}</ul>`;
  }

  // 시장 심리 온도 (0=극단적 공포, 100=극단적 탐욕) – 자체 산출 참고 지표
  function renderSentiment() {
    const f = [];
    const clamp = x => Math.max(0, Math.min(100, x));
    const vix = byId['.VIX']?.price; if (isNum(vix)) f.push(['VIX', fmt(vix), clamp(100 - (vix - 12) / (40 - 12) * 100)]);
    const hy = macroById.BAMLH0A0HYM2?.last?.v; if (isNum(hy)) f.push(['하이일드 스프레드', fmt(hy) + '%p', clamp(100 - (hy - 2.5) / (7 - 2.5) * 100)]);
    const b = byId.KOSPI?.breadth; if (b) { const r = (b.rise + b.upper) / Math.max(1, b.rise + b.upper + b.fall + b.lower); f.push(['코스피 상승종목 비율', fmt(r * 100, 0) + '%', clamp(r * 100)]); }
    const ka = analyze(byId.KOSPI?.hist); if (ka) { const d = (ka.close / ka.ma60 - 1) * 100; f.push(['코스피 60일선 이격', pct(d), clamp(50 + d * 5)]); f.push(['코스피 RSI', fmt(ka.rsi, 1), clamp(ka.rsi)]); }
    const usd = mk.FX_USDKRW?.hist; if (usd?.length > 20) { const d = (usd.at(-1).c / usd.at(-21).c - 1) * 100; f.push(['원/달러 20일 변화', pct(d), clamp(50 - d * 12)]); }
    const score = f.length ? Math.round(f.reduce((s, x) => s + x[2], 0) / f.length) : null;
    const label = score == null ? '-' : score < 20 ? '극단적 공포' : score < 40 ? '공포' : score < 60 ? '중립' : score < 80 ? '탐욕' : '극단적 탐욕';
    $('#sentiment').innerHTML = `<h3>시장 심리 온도 <span class="hint">자체 계산 참고치</span> ${src(naverIdx('.VIX'), 'VIX')} ${src(fredUrl('BAMLH0A0HYM2'), '하이일드')}</h3>
      <div class="gauge-value">${score ?? '-'} <span style="font-size:15px;font-weight:600" class="${score >= 60 ? 'up' : score < 40 ? 'down' : 'flat'}">${label}</span></div>
      <div class="gauge"><div class="needle" style="left:${score ?? 50}%"></div></div>
      <div class="gauge-scale"><span>공포</span><span>중립</span><span>탐욕</span></div>
      <div class="factor-list">${f.map(([n, v, s]) => `<div><span>${esc(n)}</span><b>${esc(v)} <span class="muted">(${Math.round(s)})</span></b></div>`).join('')}</div>`;
  }

  // ---------- 지수 타일 ----------
  function tile(x, { big = false, onclick } = {}) {
    const hist = (x.hist || []).slice(big ? -120 : -60).map(p => p.c);
    let range = '';
    if (big && isNum(x.high52) && isNum(x.low52) && x.high52 > x.low52) {
      const p = (x.price - x.low52) / (x.high52 - x.low52) * 100;
      range = `<div class="range-bar"><i style="left:${Math.max(0, Math.min(100, p))}%"></i></div><div class="meta"><span>52주 최저 ${fmt(x.low52)}</span><span>최고 ${fmt(x.high52)}</span></div>`;
    }
    const meta = big && x.tradingValue ? `<div class="meta"><span>거래대금</span><span>${esc(x.tradingValue)}</span></div>` : x.nation ? `<div class="meta"><span>${esc(x.nation)}</span><span>${esc(String(x.time || '').slice(0, 10))}</span></div>` : '';
    return `<div class="tile" data-sym="${esc(onclick || '')}">
      <div class="name"><span>${esc(x.name)}</span><span>${x.status === 'OPEN' ? '장중 ' : ''}${src(naverIdx(x.id), '네이버')}</span></div>
      <div class="price">${fmt(x.price, decOf(x.price))}</div>
      <div class="chg ${cls(x.pct)}">${arrow(x.pct)} ${fmt(Math.abs(x.change ?? NaN), 2)} (${pct(x.pct)})</div>
      ${spark(hist, 200, big ? 54 : 38)}${range}${meta}</div>`;
  }
  function renderIndices() {
    $('#dom-indices').innerHTML = D.indices.domestic.map(x => tile(x, { big: true, onclick: 'idx:' + x.id })).join('');
    $('#for-indices').innerHTML = D.indices.foreign.map(x => tile(x, { onclick: 'idx:' + x.id })).join('');
    $$('.tile[data-sym]').forEach(t => t.addEventListener('click', noLink(() => { if (t.dataset.sym) { selectChart(t.dataset.sym); location.hash = '#chart'; } })));
  }
  function renderMiniList(el, list, d) {
    el.innerHTML = list.map(x => `<div class="mini-row"><a class="n" href="${esc(naverMkt(x.id))}" target="_blank" rel="noopener" title="네이버 증권에서 보기">${esc(x.name)} <span class="src">↗</span></a><span class="p">${fmt(x.price, d ?? decOf(x.price))}</span><span class="c ${cls(x.pct)}">${arrow(x.pct)} ${pct(x.pct)}</span><span>${spark(x.hist.map(p => p.c), 80, 22)}</span></div>`).join('') || '<div class="empty">데이터 없음</div>';
  }

  function renderTodayEvents() {
    const today = kstToday();
    const end = new Date(Date.now() + 9 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
    const evs = (D.calendar?.events || []).filter(e => e.date >= today && e.date <= end && (e.imp === 2 || ['derivative', 'holiday', 'custom', 'meeting'].includes(e.type) || e.type === 'earnings' && (e.cap || 0) > 2e11 || e.country === '한국' && e.type === 'econ'));
    $('#today-events').innerHTML = `<h3>이번 주 핵심 일정 <a href="#calendar" class="hint">달력 보기 →</a></h3><div class="ev-mini">${evs.slice(0, 30).map(e => `<div><span class="t">${esc(e.date.slice(5).replace('-', '/'))} ${esc(e.time || '')}</span><span><span class="badge">${esc(e.country)}</span>${esc(e.title)}</span></div>`).join('') || '<div class="muted">예정된 주요 일정이 없습니다.</div>'}</div>`;
  }

  // ---------- 차트 분석 ----------
  const chartSources = [
    ...D.indices.domestic.map(x => ({ key: 'idx:' + x.id, label: `[지수] ${x.name}`, hist: x.hist, name: x.name, high52: x.high52, low52: x.low52 })),
    ...D.indices.foreign.filter(x => x.hist?.length).map(x => ({ key: 'idx:' + x.id, label: `[해외] ${x.name}`, hist: x.hist, name: x.name })),
    ...D.watch.map(s => ({ key: 'stk:' + s.code, label: `[종목] ${s.name} (${s.code})`, hist: s.hist, name: s.name, stock: s })),
  ];
  const state = { sym: 'idx:KOSPI', bars: 130, ov: new Set(['ma5', 'ma20', 'ma60']), osc: 'rsi' };
  let charts = [];
  $('#chart-symbol').innerHTML = chartSources.map(s => `<option value="${esc(s.key)}">${esc(s.label)}</option>`).join('');
  $('#chart-symbol').addEventListener('change', e => selectChart(e.target.value));
  $$('#chart-period button').forEach(b => b.addEventListener('click', () => { $$('#chart-period button').forEach(x => x.classList.toggle('on', x === b)); state.bars = +b.dataset.n; applyRange(); }));
  $$('#chart-overlays button').forEach(b => b.addEventListener('click', () => { b.classList.toggle('on'); state.ov[b.classList.contains('on') ? 'add' : 'delete'](b.dataset.k); drawChart(); }));
  $$('#chart-osc button').forEach(b => b.addEventListener('click', () => { $$('#chart-osc button').forEach(x => x.classList.toggle('on', x === b)); state.osc = b.dataset.k; drawChart(); }));

  function selectChart(key) {
    if (!chartSources.some(s => s.key === key)) return;
    state.sym = key; $('#chart-symbol').value = key; drawChart();
  }
  function applyRange() {
    const src = chartSources.find(s => s.key === state.sym);
    const n = src?.hist?.length || 0;
    charts.forEach(c => c.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - state.bars) - 0.5, to: n - 0.5 + 2 }));
  }
  function drawChart() {
    charts.forEach(c => c.remove()); charts = [];
    const src = chartSources.find(s => s.key === state.sym);
    if (!src || !window.LightweightCharts || !src.hist?.length) { $('#chart-stats').innerHTML = '<div class="muted">차트 데이터가 없습니다.</div>'; return; }
    const LC = window.LightweightCharts;
    const base = {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: MUTED, fontFamily: 'Pretendard Variable, sans-serif', fontSize: 11 },
      grid: { vertLines: { color: GRID }, horzLines: { color: GRID } }, rightPriceScale: { borderColor: GRID, minimumWidth: 70 }, timeScale: { borderColor: GRID },
      crosshair: { mode: LC.CrosshairMode.Normal }, localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' },
    };
    const hist = src.hist, a = analyze(hist);
    const T = hist.map(x => x.t);
    const line = (arr) => arr.map((v, i) => (v == null ? { time: T[i] } : { time: T[i], value: v }));
    const main = LC.createChart($('#chart-main'), base);
    const candle = main.addCandlestickSeries({ upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN });
    candle.setData(hist.map(x => ({ time: x.t, open: x.o, high: x.h, low: x.l, close: x.c })));
    const vol = main.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vol.setData(hist.map((x, i) => ({ time: x.t, value: x.v, color: (i && x.c < hist[i - 1].c ? DOWN : UP) + '66' })));
    const legend = [];
    const addLine = (chart, arr, color, title, opts = {}) => { const s = chart.addLineSeries({ color, lineWidth: 1.4, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...opts }); s.setData(line(arr)); if (title) legend.push(`<span style="color:${color}">■</span> ${title}`); return s; };
    if (a) {
      const ser = a.series;
      if (state.ov.has('ma5')) addLine(main, ser.ma5, '#f5b942', 'MA5');
      if (state.ov.has('ma20')) addLine(main, ser.ma20, '#f472b6', 'MA20');
      if (state.ov.has('ma60')) addLine(main, ser.ma60, '#34d399', 'MA60');
      if (state.ov.has('ma120')) addLine(main, ser.ma120, '#a78bfa', 'MA120');
      if (state.ov.has('bb')) { addLine(main, ser.bb.up, '#7dd3fc', '볼린저(20,2)', { lineStyle: 2 }); addLine(main, ser.bb.dn, '#7dd3fc', '', { lineStyle: 2 }); }
    }
    $('#chart-legend').innerHTML = `<b>${esc(src.name)}</b> ${legend.join(' ')}`;
    const origin = src.stock ? naverStock(src.stock.code) : naverIdx(src.key.slice(4));
    $('#chart-src').innerHTML = `<a class="src" href="${esc(origin)}" target="_blank" rel="noopener">${esc(src.name)} 원본 차트 ↗</a>`;

    const sub = LC.createChart($('#chart-osc-pane'), { ...base, timeScale: { ...base.timeScale, visible: false } });
    const mac = LC.createChart($('#chart-macd'), base);
    if (a) {
      if (state.osc === 'rsi') {
        $('#osc-label').textContent = 'RSI (14) · 70 과매수 / 30 과매도';
        const r = addLine(sub, a.series.rsi, '#f5b942');
        [70, 30].forEach(p => r.createPriceLine({ price: p, color: p === 70 ? UP : DOWN, lineWidth: 1, lineStyle: 2, axisLabelVisible: true }));
      } else {
        $('#osc-label').textContent = '스토캐스틱 슬로우 (14, 3, 3) · 80 과매수 / 20 과매도';
        const k = addLine(sub, a.series.stoch.k, '#f5b942'); addLine(sub, a.series.stoch.d, '#f472b6');
        [80, 20].forEach(p => k.createPriceLine({ price: p, color: p === 80 ? UP : DOWN, lineWidth: 1, lineStyle: 2, axisLabelVisible: true }));
      }
      const m = a.series.macd;
      const h = mac.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
      h.setData(m.hist.map((v, i) => (v == null ? { time: T[i] } : { time: T[i], value: v, color: v >= 0 ? UP + 'aa' : DOWN + 'aa' })));
      addLine(mac, m.line, '#f5b942'); addLine(mac, m.sig, '#7dd3fc');
    }
    charts = [main, sub, mac];
    let syncing = false;
    charts.forEach(c => c.timeScale().subscribeVisibleLogicalRangeChange(r => {
      if (syncing || !r) return; syncing = true; charts.forEach(o => o !== c && o.timeScale().setVisibleLogicalRange(r)); syncing = false;
    }));
    applyRange();
    renderChartStats(src, a);
  }
  function renderChartStats(src, a) {
    const last = src.hist.at(-1), prev = src.hist.at(-2);
    const chg = prev ? (last.c / prev.c - 1) * 100 : null;
    const s = src.stock;
    const kv = (k, v) => `<div class="kv"><span>${k}</span><span>${v}</span></div>`;
    const dist = m => (isNum(m) ? `<span class="${cls(a.close - m)}">${pct((a.close / m - 1) * 100)}</span>` : '-');
    const d = last.c >= 1000 ? 0 : 2;
    let html = `<div class="muted small">${esc(last.t)} 종가</div><div class="stat-big">${fmt(last.c, src.key.startsWith('stk') ? 0 : 2)}</div><div class="${cls(chg)}">${arrow(chg)} ${pct(chg)}</div><div style="margin:10px 0">${signalChip(a)}</div>`;
    if (a) {
      html += kv('5일선 이격', dist(a.ma5)) + kv('20일선 이격', dist(a.ma20)) + kv('60일선 이격', dist(a.ma60)) + kv('120일선 이격', dist(a.ma120))
        + kv('RSI(14)', `<span class="${a.rsi > 70 ? 'up' : a.rsi < 30 ? 'down' : ''}">${fmt(a.rsi, 1)}</span>`)
        + kv('스토캐스틱 %K/%D', `${fmt(a.stochK, 1)} / ${fmt(a.stochD, 1)}`)
        + kv('MACD', `${a.macdUp ? '<span class="up">시그널 상회</span>' : '<span class="down">시그널 하회</span>'}${a.macdCross ? ' · 교차' : ''}`)
        + kv('볼린저 %B', fmt(a.pctB, 0) + '%')
        + kv('이동평균 교차', a.cross ? `${a.cross.type === 'golden' ? '<span class="up">골든크로스</span>' : '<span class="down">데드크로스</span>'} (${a.cross.ago}일 전)` : '-')
        + kv('거래량 (20일 평균 대비)', isNum(a.volRatio) ? fmt(a.volRatio * 100, 0) + '%' : '-')
        + kv('52주 최고 / 최저', `${fmt(s?.info?.high52 ?? src.high52 ?? a.h52, d)} / ${fmt(s?.info?.low52 ?? src.low52 ?? a.l52, d)}`);
    }
    if (s) html += kv('PER / PBR', `${fmt(s.info.per)} / ${fmt(s.info.pbr)}`) + kv('목표주가', s.consensus ? fmt(s.consensus.target, 0) : '-');
    $('#chart-stats').innerHTML = html;
  }

  // ---------- 수급 ----------
  Chart.defaults.color = MUTED; Chart.defaults.borderColor = GRID; Chart.defaults.font.family = 'Pretendard Variable, sans-serif'; Chart.defaults.font.size = 11;
  const barColors = arr => arr.map(v => (v >= 0 ? UP : DOWN));
  function renderFlow() {
    const mkts = D.indices.domestic.filter(x => x.flow && x.id !== 'KPI200');
    const labels = ['개인', '외국인', '기관'];
    new Chart($('#flow-today'), {
      type: 'bar',
      data: { labels, datasets: mkts.map((m, i) => { const v = [m.flow.personal, m.flow.foreign, m.flow.institution]; return { label: m.name, data: v, backgroundColor: barColors(v).map(c => c + (i ? '88' : 'ee')), borderRadius: 4 }; }) },
      options: { maintainAspectRatio: false, plugins: { legend: { labels: { boxWidth: 10 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmtS(c.raw, 0)}억원` } } }, scales: { y: { ticks: { callback: v => v.toLocaleString() } }, x: { grid: { display: false } } } },
    });
    $('#program').innerHTML = mkts.map(m => m.program ? `<span>${esc(m.name)} 프로그램 <b class="${cls(m.program.total)}">${fmtS(m.program.total, 0)}억</b> <span class="small">(차익 ${fmtS(m.program.arbitrage, 0)} · 비차익 ${fmtS(m.program.nonArbitrage, 0)})</span></span>` : '').join('') + (mkts[0] ? `<span class="small">기준일 ${esc(mkts[0].flow.date)}</span>` : '');
    $('#breadth').innerHTML = D.indices.domestic.filter(x => x.breadth).map(x => {
      const b = x.breadth, up = b.rise + b.upper, dn = b.fall + b.lower, tot = up + dn + b.steady || 1;
      const seg = (n, c, l) => (n ? `<div style="width:${n / tot * 100}%;background:${c}">${n / tot > 0.06 ? l + ' ' + n : ''}</div>` : '');
      return `<div class="breadth-row"><div class="lbl"><b>${esc(x.name)}</b><span class="muted small">상한 ${b.upper} · 상승 ${b.rise} · 보합 ${b.steady} · 하락 ${b.fall} · 하한 ${b.lower}</span></div>
        <div class="stack">${seg(b.upper, '#c01f2e', '상한')}${seg(b.rise, UP, '상승')}${seg(b.steady, '#4b5468', '보합')}${seg(b.fall, DOWN, '하락')}${seg(b.lower, '#1f5ad1', '하한')}</div>
        <div class="adr">상승/하락 비율(ADR) ${fmt(up / Math.max(1, dn) * 100, 0)}% · ${up > dn ? '<span class="up">상승 종목 우위</span>' : '<span class="down">하락 종목 우위</span>'}</div></div>`;
    }).join('');
    let flowChart;
    const drawHist = m => {
      const h = D.flowHistory?.[m] || {};
      const dates = Object.keys(h).sort().slice(-60);
      $('#flow-hist-hint').textContent = dates.length < 5 ? `매일 07:00 수집 시 하루씩 누적됩니다 (현재 ${dates.length}일)` : `최근 ${dates.length}거래일`;
      flowChart?.destroy();
      flowChart = new Chart($('#flow-hist'), {
        type: 'bar',
        data: { labels: dates.map(d => d.slice(5)), datasets: [['personal', '개인', '#9aa3b5'], ['foreign', '외국인', '#f5b942'], ['institution', '기관', '#a78bfa']].map(([k, l, c]) => ({ label: l, data: dates.map(d => h[d][k]), backgroundColor: c, borderRadius: 3 })) },
        options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmtS(c.raw, 0)}억원` } } }, scales: { x: { grid: { display: false } } } },
      });
    };
    $$('#flow-mkt button').forEach(b => b.addEventListener('click', () => { $$('#flow-mkt button').forEach(x => x.classList.toggle('on', x === b)); drawHist(b.dataset.m); }));
    drawHist('KOSPI');
  }

  // ---------- 업종·테마 ----------
  const heat = p => { const a = Math.min(Math.abs(p || 0) / 6, 1); return p > 0 ? `rgba(240,68,82,${0.18 + 0.72 * a})` : p < 0 ? `rgba(52,133,250,${0.18 + 0.72 * a})` : 'rgba(120,130,150,.25)'; };
  function renderSectors() {
    const ind = [...D.industries].sort((a, b) => b.pct - a.pct);
    $('#heatmap').innerHTML = ind.map(g => `<a class="heat" href="${esc(naverGroup('industry', g.no))}" target="_blank" rel="noopener" style="background:${heat(g.pct)}" title="${esc(g.name)} · 상승 ${g.rise} / 하락 ${g.fall} / 보합 ${g.steady}${g.leaders?.length ? '\n' + g.leaders.map(l => `${l.name} ${pct(l.pct)}`).join('\n') : ''}\n(클릭: 네이버 업종 상세)">
      <div class="hn">${esc(g.name)}</div><div class="hp">${pct(g.pct)}</div><div class="hc">▲${g.rise} ▼${g.fall}</div></a>`).join('');
    const block = kind => g => `<div class="leader-block"><div class="ln"><a href="${esc(naverGroup(kind, g.no))}" target="_blank" rel="noopener">${esc(g.name)} <span class="src">↗</span></a><span class="${cls(g.pct)}">${pct(g.pct)}</span></div><div class="ls">${(g.leaders || []).map(l => `<a href="${esc(naverStock(l.code))}" target="_blank" rel="noopener">${esc(l.name)}</a> <span class="${cls(l.pct)}">${pct(l.pct)}</span>`).join(' · ') || '-'}</div></div>`;
    $('#ind-leaders').innerHTML = `<div class="col2"><div><div class="col-title">강세 업종 TOP 5</div>${ind.slice(0, 5).map(block('industry')).join('')}</div><div><div class="col-title">약세 업종 TOP 5</div>${ind.slice(-5).reverse().map(block('industry')).join('')}</div></div>`;
    const th = [...D.themes].sort((a, b) => b.pct - a.pct);
    $('#theme-count').textContent = `전체 ${th.length}개 테마`;
    $('#themes').innerHTML = `<div class="col2"><div><div class="col-title">상승 테마 TOP 8</div>${th.slice(0, 8).map(block('theme')).join('')}</div><div><div class="col-title">하락 테마 TOP 5</div>${th.slice(-5).reverse().map(block('theme')).join('')}</div></div>`;
  }

  // ---------- 순위 ----------
  function renderRank() {
    const st = { m: 'KOSPI', t: 'mcap' };
    const RANK_SRC = { mcap: ['sise_market_sum', '시가총액'], up: ['sise_rise', '상승'], down: ['sise_fall', '하락'], volume: ['sise_quant', '거래량'], value: ['sise_quant', '거래상위'] };
    const draw = () => {
      const list = D.rankings?.[st.m]?.[st.t] || [];
      const [page, label] = RANK_SRC[st.t];
      $('#rank-src').innerHTML = src(`https://finance.naver.com/sise/${page}.naver?sosok=${st.m === 'KOSDAQ' ? 1 : 0}`, `네이버 ${st.m === 'KOSDAQ' ? '코스닥' : '코스피'} ${label}`);
      $('#rank-table').innerHTML = `<thead><tr><th class="l">#</th><th class="l">종목명</th><th>현재가</th><th>전일비</th><th>등락률</th><th>거래량</th><th>거래대금</th><th>시가총액</th></tr></thead><tbody>${list.map((s, i) => `<tr><td class="rank-no">${i + 1}</td><td class="l"><a href="https://m.stock.naver.com/domestic/stock/${esc(s.code)}/total" target="_blank" rel="noopener">${esc(s.name)}</a> <span class="muted small">${esc(s.code)}</span></td><td>${fmt(s.price, 0)}</td><td class="${cls(s.change)}">${arrow(s.change)} ${fmt(Math.abs(s.change ?? NaN), 0)}</td><td class="${cls(s.pct)}">${pct(s.pct)}${s.limit ? ' <span class="signal ' + (s.pct > 0 ? 'buy' : 'sell') + '">' + (s.pct > 0 ? '상한' : '하한') + '</span>' : ''}</td><td>${fmt(s.volume, 0)}</td><td>${esc(s.value || '-')}</td><td>${esc(s.mcap || '-')}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">데이터 없음</td></tr>'}</tbody>`;
    };
    $$('#rank-mkt button').forEach(b => b.addEventListener('click', () => { $$('#rank-mkt button').forEach(x => x.classList.toggle('on', x === b)); st.m = b.dataset.m; draw(); }));
    $$('#rank-type button').forEach(b => b.addEventListener('click', () => { $$('#rank-type button').forEach(x => x.classList.toggle('on', x === b)); st.t = b.dataset.t; draw(); }));
    draw();
  }

  // ---------- 관심종목 ----------
  function renderWatch() {
    const rows = D.watch.map(s => {
      const a = analyze(s.hist);
      const pos = isNum(s.info.high52) && s.info.high52 > s.info.low52 ? (s.price - s.info.low52) / (s.info.high52 - s.info.low52) * 100 : null;
      const upside = s.consensus?.target && s.price ? (s.consensus.target / s.price - 1) * 100 : null;
      const f = s.flows?.[0] || {};
      return { s, a, pos, upside, f };
    });
    const cols = [
      ['종목', r => r.s.name, r => `<b>${esc(r.s.name)}</b> <span class="muted small">${esc(r.s.code)}</span> ${src(naverStock(r.s.code), '')}`, 'l'],
      ['현재가', r => r.s.price, r => fmt(r.s.price, 0)],
      ['등락률', r => r.s.pct, r => `<span class="${cls(r.s.pct)}">${pct(r.s.pct)}</span>`],
      ['시가총액', r => parseKrw(r.s.info.mcap), r => esc(r.s.info.mcap ? r.s.info.mcap + '원' : '-')],
      ['PER', r => r.s.info.per, r => fmt(r.s.info.per)],
      ['추정PER', r => r.s.info.cnsPer, r => fmt(r.s.info.cnsPer)],
      ['PBR', r => r.s.info.pbr, r => fmt(r.s.info.pbr)],
      ['배당률', r => r.s.info.divYield, r => (isNum(r.s.info.divYield) ? fmt(r.s.info.divYield) + '%' : '-')],
      ['외인소진', r => r.s.info.foreignRate, r => (isNum(r.s.info.foreignRate) ? fmt(r.s.info.foreignRate) + '%' : '-')],
      ['52주 위치', r => r.pos, r => (isNum(r.pos) ? `<span class="pos52" title="${fmt(r.pos, 0)}%"><i style="left:${r.pos}%"></i></span> ${fmt(r.pos, 0)}%` : '-')],
      ['목표가', r => r.s.consensus?.target, r => fmt(r.s.consensus?.target, 0)],
      ['상승여력', r => r.upside, r => `<span class="${cls(r.upside)}">${pct(r.upside, 1)}</span>`],
      ['투자의견', r => r.s.consensus?.opinion, r => (isNum(r.s.consensus?.opinion) ? `${fmt(r.s.consensus.opinion, 1)} <span class="muted small">${opinionLabel(r.s.consensus.opinion)}</span>` : '-')],
      ['RSI', r => r.a?.rsi, r => `<span class="${r.a?.rsi > 70 ? 'up' : r.a?.rsi < 30 ? 'down' : ''}">${fmt(r.a?.rsi, 1)}</span>`],
      ['20일선', r => (r.a ? r.a.close / r.a.ma20 - 1 : null), r => (r.a?.ma20 ? `<span class="${cls(r.a.close - r.a.ma20)}">${pct((r.a.close / r.a.ma20 - 1) * 100, 1)}</span>` : '-')],
      ['MACD', r => (r.a ? (r.a.macdUp ? 1 : -1) : null), r => (r.a ? (r.a.macdUp ? '<span class="up">▲ 상회</span>' : '<span class="down">▼ 하회</span>') : '-')],
      ['외국인(주)', r => r.f.foreign, r => `<span class="${cls(r.f.foreign)}">${fmtS(r.f.foreign, 0)}</span>`],
      ['기관(주)', r => r.f.institution, r => `<span class="${cls(r.f.institution)}">${fmtS(r.f.institution, 0)}</span>`],
      ['시그널', r => r.a?.score, r => signalChip(r.a)],
    ];
    const st = { col: 3, asc: false };
    const draw = () => {
      const [, key] = cols[st.col];
      const sorted = [...rows].sort((x, y) => { const a = key(x), b = key(y); if (a == null) return 1; if (b == null) return -1; return (a > b ? 1 : a < b ? -1 : 0) * (st.asc ? 1 : -1); });
      $('#watch-table').innerHTML = `<thead><tr>${cols.map((c, i) => `<th class="${c[3] || ''} ${i === st.col ? 'sorted' + (st.asc ? ' asc' : '') : ''}" data-i="${i}">${c[0]}</th>`).join('')}</tr></thead>
        <tbody>${sorted.map(r => `<tr class="clickable" data-code="${esc(r.s.code)}">${cols.map(c => `<td class="${c[3] || ''}">${c[2](r)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      $$('#watch-table th').forEach(th => th.addEventListener('click', () => { const i = +th.dataset.i; st.asc = st.col === i ? !st.asc : false; st.col = i; draw(); }));
      $$('#watch-table tbody tr').forEach(tr => tr.addEventListener('click', noLink(() => { $$('#watch-table tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); showDetail(tr.dataset.code); })));
    };
    draw();
    $('#us-stocks').innerHTML = D.us.map(s => `<a class="tile" href="https://m.stock.naver.com/worldstock/stock/${esc(s.code)}/total" target="_blank" rel="noopener"><div class="name"><span>${esc(s.name)}</span><span>${esc(s.symbol)}</span></div><div class="price">$${fmt(s.price)}</div><div class="chg ${cls(s.pct)}">${arrow(s.pct)} ${fmt(Math.abs(s.change ?? NaN))} (${pct(s.pct)})</div></a>`).join('');
  }
  const opinionLabel = v => (v >= 4.5 ? '강력매수' : v >= 3.5 ? '매수' : v >= 2.5 ? '중립' : v >= 1.5 ? '매도' : '강력매도');
  function parseKrw(s) { if (!s) return null; let t = 0; const jo = /([\d,]+)조/.exec(s), eok = /([\d,]+)억/.exec(s); if (jo) t += +jo[1].replace(/,/g, '') * 1e4; if (eok) t += +eok[1].replace(/,/g, ''); return t || null; }

  function showDetail(code) {
    const s = D.watch.find(x => x.code === code); if (!s) return;
    const el = $('#stock-detail'); el.hidden = false;
    const f = s.finance;
    const finTable = f ? `<div class="small" style="margin-bottom:6px">${src(`https://m.stock.naver.com/domestic/stock/${encodeURIComponent(s.code)}/finance/quarter`, '네이버 분기 재무')} ${src(`https://finance.naver.com/research/company_list.naver?searchType=itemCode&itemCode=${encodeURIComponent(s.code)}`, '네이버 종목 리포트')} ${src(`https://m.stock.naver.com/domestic/stock/${encodeURIComponent(s.code)}/news`, '네이버 종목 뉴스')}</div><div class="table-wrap"><table class="tbl"><thead><tr><th class="l">분기 실적 (억원, %)</th>${f.cols.map(c => `<th>${esc(c.title)}${c.consensus ? ' <span class="badge">예상</span>' : ''}</th>`).join('')}</tr></thead><tbody>${f.rows.map(r => `<tr><td class="l">${esc(r.title)}</td>${r.values.map(v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return `<td class="${/이익|EPS|ROE/.test(r.title) && n < 0 ? 'down' : ''}">${esc(v ?? '-')}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="muted">재무 데이터 없음</div>';
    const flows = s.flows?.length ? `<table class="tbl"><thead><tr><th class="l">일자</th><th>종가</th><th>외국인</th><th>기관</th><th>개인</th><th>외인보유</th></tr></thead><tbody>${s.flows.map(x => `<tr><td class="l">${esc(x.date)}</td><td>${fmt(x.close, 0)}</td><td class="${cls(x.foreign)}">${fmtS(x.foreign, 0)}</td><td class="${cls(x.institution)}">${fmtS(x.institution, 0)}</td><td class="${cls(x.individual)}">${fmtS(x.individual, 0)}</td><td>${fmt(x.foreignHold)}%</td></tr>`).join('')}</tbody></table>` : '';
    el.innerHTML = `<div class="detail-head"><div><h3 style="margin:0">${esc(s.name)} <span class="muted small">${esc(s.code)} · ${esc(s.market)}</span></h3>
      <div class="small muted">EPS ${fmt(s.info.eps, 0)}원 · BPS ${fmt(s.info.bps, 0)}원 · 주당배당금 ${fmt(s.info.dps, 0)}원 · 거래대금 ${esc(s.info.tradingValue || '-')}</div></div>
      <div><button class="btn" id="go-chart">차트 분석 보기</button> <a class="btn" href="https://m.stock.naver.com/domestic/stock/${esc(s.code)}/total" target="_blank" rel="noopener">네이버 증권 ↗</a></div></div>
      <div class="detail-grid"><div>${finTable}<h3 style="margin-top:16px">최근 투자자별 순매수 (주)</h3>${flows}</div>
      <div><h3>증권사 리포트</h3><div class="research">${s.research.map(r => `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${txt(r.title)}<div class="small muted">${esc(r.broker)} · ${esc(r.date)}</div></a>`).join('') || '<div class="muted">최근 리포트 없음</div>'}</div>
      <h3 style="margin-top:16px">최신 뉴스</h3><div class="research">${(D.news.stocks[s.code] || []).slice(0, 5).map(n => `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener">${txt(n.title)}<div class="small muted">${esc(n.press)} · ${esc(n.time)}</div></a>`).join('')}</div></div></div>`;
    $('#go-chart').addEventListener('click', () => { selectChart('stk:' + s.code); location.hash = '#chart'; });
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- 거시지표 ----------
  function renderMacro() {
    const b = id => mk[id]?.price;
    new Chart($('#yield-curve'), {
      type: 'line',
      data: { labels: ['1년', '2년', '3년', '10년', '30년'], datasets: [
        { label: '한국', data: [b('KR1YT=RR'), null, b('KR3YT=RR'), b('KR10YT=RR'), null], borderColor: UP, backgroundColor: UP, spanGaps: true, tension: .3 },
        { label: '미국', data: [null, b('US2YT=RR'), null, b('US10YT=RR'), b('US30YT=RR')], borderColor: '#7dd3fc', backgroundColor: '#7dd3fc', spanGaps: true, tension: .3 },
        { label: '일본', data: [null, null, null, b('JP10YT=RR'), null], borderColor: '#f5b942', backgroundColor: '#f5b942', pointRadius: 5 },
      ] },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmt(c.raw, 3)}%` } } }, scales: { y: { ticks: { callback: v => v + '%' } }, x: { grid: { display: false } } } },
    });
    const sp = [
      ['미국 10년 − 2년', b('US10YT=RR') - b('US2YT=RR'), '장단기 금리 역전(음수)은 경기침체 선행 신호로 해석됩니다'],
      ['한국 10년 − 3년', b('KR10YT=RR') - b('KR3YT=RR'), '국내 장단기 금리차'],
      ['미국 10년 − 한국 10년', b('US10YT=RR') - b('KR10YT=RR'), '한미 금리차 (양수일수록 외국인 자금 유출 압력)'],
      ['하이일드 스프레드', macroById.BAMLH0A0HYM2?.last?.v, '신용위험 지표 · 상승 시 위험회피'],
    ];
    $('#spreads').innerHTML = sp.map(([n, v, d]) => `<div class="spread-row"><div><div>${esc(n)}</div><div class="small muted">${esc(d)}</div></div><div class="sv ${isNum(v) && v < 0 ? 'down' : ''}">${isNum(v) ? fmtS(v, 3) + '%p' : '-'}</div></div>`).join('');

    const groups = [...new Set(D.macro.map(m => m.group))];
    $('#macro-groups').innerHTML = groups.map(g => `<div class="group-title">${esc(g)}</div><div class="macro-grid">${D.macro.filter(m => m.group === g).map(m => {
      const diff = m.prev ? m.last.v - m.prev.v : null;
      const dec = Math.abs(m.last.v) >= 1000 ? 0 : 2;
      return `<div class="macro-card"><div class="mn" style="display:flex;justify-content:space-between"><span>${esc(m.name)}</span>${src(fredUrl(m.id), 'FRED ' + m.id)}</div><div class="mv">${fmt(m.last.v, dec)}<span class="small muted"> ${esc(m.unit)}</span></div>
        <div class="md">${esc(m.last.d)} 기준${m.stale ? ' <span class="badge">이전 수집값</span>' : ''} · 직전 대비 <span class="${cls(diff)}">${fmtS(diff, dec)}</span></div><div class="canvas-box"><canvas data-macro="${esc(m.id)}"></canvas></div></div>`;
    }).join('')}</div>`).join('');
    $$('canvas[data-macro]').forEach(cv => {
      const m = macroById[cv.dataset.macro];
      new Chart(cv, {
        type: m.id === 'PAYEMS' ? 'bar' : 'line',
        data: { labels: m.points.map(p => p.d), datasets: [{ data: m.points.map(p => p.v), borderColor: '#f5b942', backgroundColor: m.id === 'PAYEMS' ? m.points.map(p => (p.v >= 0 ? UP : DOWN)) : 'rgba(245,185,66,.08)', fill: true, pointRadius: 0, borderWidth: 1.5, tension: .25 }] },
        options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${fmt(c.raw, 2)} ${m.unit}` } } }, scales: { x: { display: false }, y: { ticks: { maxTicksLimit: 3, font: { size: 10 } }, grid: { color: '#1d2433' } } } },
      });
    });
  }

  // ---------- 뉴스 ----------
  function renderNews() {
    const st = { tab: 'main', sub: 0, q: '' };
    const sub = $('#news-sub');
    const getItems = () => {
      if (st.tab === 'sector') return D.news.sectors[st.sub]?.items || [];
      if (st.tab === 'stock') return D.news.stocks[D.watch[st.sub]?.code] || [];
      return D.news[st.tab] || [];
    };
    const drawSub = () => {
      const list = st.tab === 'sector' ? D.news.sectors.map(s => s.name) : st.tab === 'stock' ? D.watch.map(s => s.name) : [];
      sub.innerHTML = list.map((n, i) => `<button data-i="${i}" class="${i === st.sub ? 'on' : ''}">${esc(n)}</button>`).join('');
      $$('button', sub).forEach(b => b.addEventListener('click', () => { st.sub = +b.dataset.i; drawSub(); draw(); }));
    };
    const NEWS_SRC = { main: 'https://finance.naver.com/news/mainnews.naver', flash: 'https://finance.naver.com/news/news_list.naver?mode=LSS2D&section_id=101&section_id2=258', rank: 'https://finance.naver.com/news/news_list.naver?mode=RANK' };
    const draw = () => {
      if (st.tab === 'stock') { const s = D.watch[st.sub]; $('#news-src').innerHTML = s ? src(`https://m.stock.naver.com/domestic/stock/${encodeURIComponent(s.code)}/news`, `네이버 ${s.name} 뉴스`) : ''; }
      else if (st.tab === 'sector') { const sec = D.news.sectors[st.sub]; $('#news-src').innerHTML = `<span class="hint">대표 종목 뉴스 모음:</span> ` + (sec?.codes || []).map(c => src(`https://m.stock.naver.com/domestic/stock/${encodeURIComponent(c)}/news`, D.names[c] || c)).join(' '); }
      else $('#news-src').innerHTML = src(NEWS_SRC[st.tab], '네이버 증권 뉴스');
      const q = st.q.trim().toLowerCase();
      const items = getItems().filter(n => !q || decode(n.title + ' ' + (n.summary || '')).toLowerCase().includes(q));
      $('#news-list').innerHTML = items.map(n => `<div class="news-item">${n.thumb ? `<img src="${esc(safeUrl(n.thumb))}" loading="lazy" alt="" onerror="this.remove()">` : ''}<div><a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener"><div class="nt">${n.code && D.names[n.code] && st.tab === 'sector' ? `<span class="stock-tag">${esc(D.names[n.code])}</span>` : ''}${txt(n.title)}</div></a><div class="ns">${txt(n.summary)}</div><div class="nm">${esc(n.press)} · ${esc(n.time)}</div></div></div>`).join('') || '<div class="empty">뉴스가 없습니다.</div>';
    };
    $$('#news-tabs button').forEach(b => b.addEventListener('click', () => { $$('#news-tabs button').forEach(x => x.classList.toggle('on', x === b)); st.tab = b.dataset.tab; st.sub = 0; drawSub(); draw(); }));
    $('#news-search').addEventListener('input', e => { st.q = e.target.value; draw(); });
    drawSub(); draw();
  }

  // ---------- 달력 ----------
  function renderCalendar() {
    const TYPES = [['econ-imp', '중요 경제지표'], ['econ', '전체 경제지표'], ['earnings', '실적발표'], ['dividend', '배당'], ['derivative', '만기일'], ['holiday', '휴장'], ['custom', '사용자 일정']];
    const COUNTRIES = ['한국', '미국', '중국', '일본', '유로존'];
    const on = new Set(['econ-imp', 'earnings', 'dividend', 'derivative', 'holiday', 'custom', ...COUNTRIES]);
    const all = D.calendar?.events || [];
    const today = kstToday();
    const st = { y: +today.slice(0, 4), m: +today.slice(5, 7) - 1, sel: today };
    const minM = D.calendar?.from?.slice(0, 7), maxM = D.calendar?.to?.slice(0, 7);
    const visible = e => {
      if (!on.has(e.country) && COUNTRIES.includes(e.country)) return false;
      if (e.type === 'econ') return on.has('econ') || (on.has('econ-imp') && (e.imp === 2 || e.country === '한국' && !e.source));
      if (e.type === 'meeting') return on.has('custom');
      return on.has(e.type);
    };
    $('#cal-filters').innerHTML = [...TYPES.map(([k, l]) => [k, l]), ...COUNTRIES.map(c => [c, c])].map(([k, l]) => `<button data-k="${esc(k)}" class="${on.has(k) ? 'on' : ''}">${esc(l)}</button>`).join('');
    $$('#cal-filters button').forEach(b => b.addEventListener('click', () => { const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.classList.toggle('on'); draw(); }));
    const evTitle = e => (e.type === 'earnings' && e.country === '미국' ? e.title.replace(/ 실적발표$/, '').replace(/^(\S+) .*/, '$1') + ' 실적' : e.title);
    const draw = () => {
      const ym = `${st.y}-${String(st.m + 1).padStart(2, '0')}`;
      $('#cal-title').textContent = `${st.y}년 ${st.m + 1}월`;
      $('#cal-prev').disabled = minM && ym <= minM; $('#cal-next').disabled = maxM && ym >= maxM;
      const first = new Date(Date.UTC(st.y, st.m, 1)), startDow = first.getUTCDay();
      const days = new Date(Date.UTC(st.y, st.m + 1, 0)).getUTCDate();
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(Date.UTC(st.y, st.m, 1 - startDow + i));
        if (i >= 35 && d.getUTCMonth() !== st.m) break;
        cells.push(d.toISOString().slice(0, 10));
      }
      const byDate = {};
      all.filter(visible).forEach(e => (byDate[e.date] ||= []).push(e));
      const rank = e => (e.imp === 2 ? 0 : e.type === 'derivative' || e.type === 'holiday' ? 1 : e.type === 'earnings' ? 2 + (e.cap ? -Math.log10(e.cap) / 100 : 0) : 3);
      $('#cal-grid').innerHTML = ['일', '월', '화', '수', '목', '금', '토'].map((d, i) => `<div class="cal-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('') + cells.map(ds => {
        const d = new Date(ds + 'T00:00:00Z'), dow = d.getUTCDay();
        const evs = (byDate[ds] || []).slice().sort((a, b) => rank(a) - rank(b));
        return `<div class="cal-day ${d.getUTCMonth() !== st.m ? 'other' : ''} ${ds === today ? 'today' : ''} ${ds === st.sel ? 'sel' : ''} ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}" data-d="${ds}">
          <div class="dn"><span>${d.getUTCDate()}</span>${evs.length ? `<span class="cnt">${evs.length}</span>` : ''}</div>
          ${evs.slice(0, 4).map(e => `<div class="ev t-${esc(e.type)} ${e.imp === 2 ? 'imp' : ''}" title="${esc(e.country + ' ' + e.title)}">${esc(evTitle(e))}</div>`).join('')}${evs.length > 4 ? `<div class="ev more">+${evs.length - 4}건 더보기</div>` : ''}</div>`;
      }).join('');
      $$('.cal-day').forEach(c => c.addEventListener('click', () => { st.sel = c.dataset.d; draw(); }));
      drawDetail(byDate[st.sel] || []);
    };
    const drawDetail = evs => {
      const d = new Date(st.sel + 'T00:00:00Z');
      evs = evs.slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
      $('#cal-detail').innerHTML = `<h4>${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]}) · ${evs.length}건</h4>` + (evs.map(e => `<div class="cd-item t-${esc(e.type)}">
        <div class="ct"><span class="badge">${esc(e.country)}</span>${e.imp === 2 ? '★ ' : ''}${esc(e.title)}</div>
        <div class="cm">${esc(e.time || '시간 미정')}${e.orig && e.orig !== e.title ? ' · ' + esc(e.orig) : ''}${e.detail ? ' · ' + esc(e.detail) : ''} · ${evSource(e)}</div>
        ${e.actual || e.consensus || e.previous ? `<div class="cv">${e.actual ? `<span>실제 <b>${esc(e.actual)}</b></span>` : ''}${e.consensus ? `<span>예상 ${esc(e.consensus)}</span>` : ''}${e.previous ? `<span class="muted">이전 ${esc(e.previous)}</span>` : ''}</div>` : ''}</div>`).join('') || '<div class="muted">선택한 조건의 일정이 없습니다.</div>');
    };
    function evSource(e) {
      if (e.type === 'econ' && e.source === 'nasdaq') return src(`https://www.nasdaq.com/market-activity/economic-calendar`, 'Nasdaq');
      if (e.type === 'earnings' && e.symbol) return src(`https://www.nasdaq.com/market-activity/stocks/${encodeURIComponent(e.symbol.toLowerCase())}/earnings`, `Nasdaq ${e.symbol}`);
      if (e.type === 'dividend' && e.symbol) return src(`https://www.nasdaq.com/market-activity/stocks/${encodeURIComponent(e.symbol.toLowerCase())}/dividend-history`, `Nasdaq ${e.symbol}`);
      if (e.type === 'custom') return '<span class="muted">사용자 입력 (config.json)</span>';
      if (e.type === 'derivative' || e.type === 'holiday' || e.type === 'dividend') return '<span class="muted">규칙으로 자체 계산</span>';
      return '<span class="muted">네이버 증권</span>';
    }
    $('#cal-prev').addEventListener('click', () => { st.m--; if (st.m < 0) { st.m = 11; st.y--; } draw(); });
    $('#cal-next').addEventListener('click', () => { st.m++; if (st.m > 11) { st.m = 0; st.y++; } draw(); });
    draw();
  }

  // ---------- 실행 ----------
  const run = (name, fn) => { try { fn(); } catch (e) { console.error(name, e); } };
  run('brief', renderBrief); run('sentiment', renderSentiment); run('today', renderTodayEvents); run('indices', renderIndices);
  run('fx', () => renderMiniList($('#fx'), D.markets.fx || []));
  run('bonds', () => renderMiniList($('#bonds'), D.markets.bonds || [], 3));
  run('commodities', () => renderMiniList($('#commodities'), D.markets.commodities || []));
  run('chart', drawChart); run('flow', renderFlow); run('sectors', renderSectors); run('rank', renderRank);
  run('watch', renderWatch); run('macro', renderMacro); run('news', renderNews); run('calendar', renderCalendar);
})();
