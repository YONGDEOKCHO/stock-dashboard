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
    const TYPES = [['econ-imp', '중요 경제지표'], ['econ', '전체 경제지표'], ['treasury', '미 국채 입찰'], ['earnings', '실적발표'], ['dividend', '배당'], ['derivative', '만기일'], ['holiday', '휴장'], ['custom', '사용자 일정']];
    const COUNTRIES = ['한국', '미국', '중국', '일본', '유로존'];
    const on = new Set(['econ-imp', 'treasury', 'earnings', 'dividend', 'derivative', 'holiday', 'custom', ...COUNTRIES]);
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
      if ((e.type === 'econ' || e.type === 'treasury') && e.source === 'nasdaq') return src(`https://www.nasdaq.com/market-activity/economic-calendar`, 'Nasdaq');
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
  run('flow', renderFlow); run('macro', renderMacro); run('news', renderNews); run('calendar', renderCalendar);
})();
