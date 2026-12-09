/* =========================================================
   2026 학교평가 분석 대시보드 — 원묵고등학교
   React 18 + htm (빌드 없이 동작), Chart.js 4
   ========================================================= */
(() => {
  'use strict';
  const { useState, useEffect, useMemo, useRef, useCallback, Fragment } = React;
  const html = htm.bind(React.createElement);
  const P = window.SchoolEvalParser;

  /* ---------------- 상수 ---------------- */
  const STORAGE_KEY = 'wm-school-eval-2026';
  const GROUP_META = {
    student: { label: '학생', color: '#3b82f6', soft: '#dbeafe' },
    parent: { label: '학부모', color: '#10b981', soft: '#d1fae5' },
    teacher: { label: '교원', color: '#8b5cf6', soft: '#ede9fe' },
    staff: { label: '직원', color: '#f59e0b', soft: '#fef3c7' },
  };
  const ORDER = ['student', 'parent', 'teacher', 'staff'];
  const SCALE = ['매우 그렇다', '그렇다', '보통이다', '그렇지 않다', '전혀 그렇지 않다'];
  const SCALE_COLORS = ['#3b5bdb', '#748ffc', '#cbd5e1', '#fca5a5', '#ef4444'];

  // 서술형 의견 주제 분류 사전
  const THEMES = [
    { key: 'uniform', label: '체육복·교복', re: /체육복|교복|사복|복장|하의/ },
    { key: 'trip', label: '수학여행·수련·체험', re: /수학여행|수련|체험학습|체험활동|현장학습|체육대회|축제|행사/ },
    { key: 'meal', label: '급식', re: /급식|석식|중식|식단/ },
    { key: 'facility', label: '시설·환경', re: /시설|후문|음악실|추워|더워|덥|냉난방|화장실|향학당|카드\s*키|환경|교실/ },
    { key: 'exam', label: '수업·평가', re: /수행|시험|평가|고사|성적|수업/ },
    { key: 'career', label: '진로·진학', re: /진로|진학|컨설팅|대입|입시|예체능|전공/ },
    { key: 'rule', label: '생활지도·규정', re: /휴대폰|핸드폰|스마트폰|벌점|규정|등교\s*시간|등교시간|생활지도/ },
    { key: 'comm', label: '소통·자치', re: /학생회|대의원|소통|의견|자치|공지|메신저|안내|링크/ },
    { key: 'thanks', label: '감사·격려', re: /감사|좋아|사랑|최고|만족|좋다|맛있어/ },
  ];

  /* ---------------- 유틸 ---------------- */
  const r2 = (v) => (v == null || isNaN(v) ? null : Math.round(v * 100 + Number.EPSILON) / 100);
  const r1 = (v) => (v == null || isNaN(v) ? null : Math.round(v * 10 + Number.EPSILON) / 10);
  const mean = (arr) => {
    const a = arr.filter((x) => x != null && !isNaN(x));
    return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  };
  const f2 = (v) => (v == null ? '-' : Number(v).toFixed(2));
  const f1 = (v) => (v == null ? '-' : Number(v).toFixed(1));
  const diff = (a, b) => (a == null || b == null ? null : r2(r2(a) - r2(b)));
  const sum = (a) => a.reduce((s, x) => s + (x || 0), 0);
  const posRate = (dist) => {
    const t = sum(dist);
    return t ? ((dist[0] + dist[1]) / t) * 100 : null;
  };
  const shortQ = (q, n = 42) => (q.length > n ? q.slice(0, n).trim() + '…' : q);

  // 3.6 ~ 5.0 구간 히트맵 색상
  const heat = (v, dark = false) => {
    if (v == null) return {};
    const t = Math.max(0, Math.min(1, (v - 3.6) / 1.4));
    const from = dark ? [40, 55, 105] : [238, 242, 255];
    const to = dark ? [99, 132, 255] : [49, 46, 129];
    const c = from.map((f, i) => Math.round(f + (to[i] - f) * t));
    return { background: `rgb(${c.join(',')})`, color: dark || t > 0.5 ? '#fff' : '#1e1b4b' };
  };

  /* ---------------- 데이터 모델 ---------------- */
  function buildModel(data) {
    const keys = ORDER.filter((k) => data.groups[k]);
    const groups = keys.map((k) => {
      const g = data.groups[k];
      const items = g.items.map((it) => ({
        ...it,
        group: k,
        groupLabel: GROUP_META[k].label,
        delta: diff(it.score, it.prevScore),
        positive: posRate(it.dist),
        total: sum(it.dist),
      }));
      const allDist = [0, 1, 2, 3, 4].map((i) => sum(items.map((it) => it.dist[i])));
      return {
        ...g,
        ...GROUP_META[k],
        items,
        avg: r2(g.average),
        prev: r2(g.prevAverage),
        delta: diff(g.average, g.prevAverage),
        respDelta: g.prevRespondents != null ? g.respondents - g.prevRespondents : null,
        positive: posRate(allDist),
        dist: allDist,
        top: [...items].sort((a, b) => b.score - a.score).slice(0, 3),
        bottom: [...items].sort((a, b) => a.score - b.score).slice(0, 3),
      };
    });
    const G = Object.fromEntries(groups.map((g) => [g.key, g]));
    const overall = r2(mean(groups.map((g) => g.average)));
    const prevOverall = r2(mean(groups.map((g) => g.prevAverage)));
    const totalResp = sum(groups.map((g) => g.respondents));
    const prevTotalResp = groups.every((g) => g.prevRespondents != null) ? sum(groups.map((g) => g.prevRespondents)) : null;
    const weighted = r2(sum(groups.map((g) => g.average * g.respondents)) / totalResp);

    const trend = data.trend.map((t) => ({ ...t, overall: r2(mean(keys.map((k) => t[k]))) }));
    const allItems = groups.flatMap((g) => g.items);

    // 세부영역 / 영역 합집합
    const collect = (field) => {
      const map = new Map();
      groups.forEach((g) =>
        g[field].forEach((s) => {
          if (!map.has(s.code)) map.set(s.code, { code: s.code, name: s.name, domainCode: s.domainCode, by: {} });
          map.get(s.code).by[g.key] = s;
        })
      );
      return [...map.values()]
        .map((s) => ({
          ...s,
          avg: r2(mean(Object.values(s.by).map((x) => x.score))),
          prevAvg: r2(mean(Object.values(s.by).map((x) => x.prevScore))),
        }))
        .sort((a, b) => a.code.localeCompare(b.code, 'ko'));
    };
    const subdomains = collect('subdomains');
    const domains = collect('domains');

    // 공통 문항 (구성원 간 동일 문항)
    const norm = (q) => q.replace(/[\s.·･,]/g, '');
    const cmap = new Map();
    allItems.forEach((it) => {
      const k = norm(it.question);
      if (!cmap.has(k)) cmap.set(k, { question: it.question, sub: it.sub, subCode: it.subCode, by: {} });
      cmap.get(k).by[it.group] = it;
    });
    const common = [...cmap.values()]
      .filter((c) => Object.keys(c.by).length >= 2)
      .map((c) => ({ ...c, avg: r2(mean(Object.values(c.by).map((x) => x.score))) }))
      .sort((a, b) => a.subCode.localeCompare(b.subCode, 'ko'));

    // 서술형 의견
    const comments = groups.flatMap((g) =>
      g.comments.map((text) => ({ text, group: g.key, themes: THEMES.filter((t) => t.re.test(text)).map((t) => t.key) }))
    );
    const themes = THEMES.map((t) => {
      const list = comments.filter((c) => c.themes.includes(t.key));
      return { ...t, count: list.length, by: Object.fromEntries(keys.map((k) => [k, list.filter((c) => c.group === k).length])) };
    })
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count);

    const model = {
      data,
      year: data.academicYear,
      prevYear: data.prevYear,
      semester: data.semester,
      school: data.schoolName,
      keys,
      groups,
      G,
      overall,
      prevOverall,
      overallDelta: diff(overall, prevOverall),
      weighted,
      totalResp,
      prevTotalResp,
      respDelta: prevTotalResp != null ? totalResp - prevTotalResp : null,
      trend,
      allItems,
      subdomains,
      domains,
      common,
      comments,
      themes,
    };
    model.insights = buildInsights(model);
    model.actions = buildActions(model);
    model.movers = {
      up: allItems.filter((i) => i.delta != null).sort((a, b) => b.delta - a.delta).slice(0, 5),
      down: allItems.filter((i) => i.delta != null && i.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5),
    };
    return model;
  }

  function buildInsights(m) {
    const out = [];
    const { groups, overall, prevOverall, overallDelta, prevYear } = m;
    if (overallDelta != null) {
      out.push({
        kind: overallDelta >= 0 ? 'good' : 'warn',
        icon: overallDelta >= 0 ? '📈' : '📉',
        title: `종합 만족도 ${f2(overall)}점, 전년 대비 ${overallDelta >= 0 ? '상승' : '하락'}`,
        text: `4개 구성원 평균 만족도가 ${prevYear}학년도 ${f2(prevOverall)}점에서 ${f2(overall)}점으로 ${f2(Math.abs(overallDelta))}점 ${overallDelta >= 0 ? '올랐습니다' : '낮아졌습니다'}.`,
      });
    }
    const ups = groups.filter((g) => g.delta != null && g.delta > 0);
    const best = [...groups].filter((g) => g.delta != null).sort((a, b) => b.delta - a.delta)[0];
    if (best) {
      out.push({
        kind: 'good',
        icon: '🏆',
        title: `${groups.length}개 구성원 중 ${ups.length}개 구성원 만족도 상승`,
        text: `${best.label} 만족도가 ${f2(best.prev)}점 → ${f2(best.avg)}점으로 가장 크게(${best.delta > 0 ? '+' : ''}${f2(best.delta)}) 변화했습니다.`,
      });
    }
    const sorted = [...m.subdomains].filter((s) => Object.keys(s.by).length >= 2).sort((a, b) => b.avg - a.avg);
    if (sorted.length) {
      const top = sorted[0];
      const low = sorted[sorted.length - 1];
      out.push({ kind: 'good', icon: '💪', title: `강점 영역: ${top.name}`, text: `참여 구성원 평균 ${f2(top.avg)}점으로 세부영역 중 가장 높습니다.` });
      const lowDetail = Object.values(low.by).sort((a, b) => a.score - b.score)[0];
      out.push({
        kind: 'warn',
        icon: '🔧',
        title: `보완 영역: ${low.name}`,
        text: `참여 구성원 평균 ${f2(low.avg)}점으로 가장 낮습니다${lowDetail ? ` (${GROUP_META[groups.find((g) => g.subdomains.includes(lowDetail)).key].label} ${f2(lowDetail.score)}점)` : ''}.`,
      });
    }
    const lowest = [...groups].sort((a, b) => a.avg - b.avg)[0];
    if (lowest) {
      const declines = lowest.items.filter((i) => i.delta != null && i.delta <= -0.05).sort((a, b) => a.delta - b.delta);
      out.push({
        kind: 'warn',
        icon: '🎯',
        title: `${lowest.label} 체감 만족도 제고 필요`,
        text:
          `${lowest.label} 평균 ${f2(lowest.avg)}점으로 구성원 중 가장 낮습니다.` +
          (declines.length ? ` 특히 '${shortQ(declines[0].question, 34)}' 문항이 ${f2(declines[0].delta)}점 하락했습니다.` : ''),
      });
    }
    groups
      .filter((g) => g.responseRate != null && g.responseRate < 30)
      .forEach((g) =>
        out.push({
          kind: 'info',
          icon: '📣',
          title: `${g.label} 응답률 ${f1(g.responseRate)}%`,
          text: `${g.respondents}명이 응답했습니다. 결과의 대표성을 높이기 위해 참여 독려가 필요합니다.`,
        })
      );
    const theme = m.themes.find((t) => t.key !== 'thanks');
    if (theme) {
      out.push({
        kind: 'info',
        icon: '💬',
        title: `서술형 의견 최다 주제: ${theme.label}`,
        text: `전체 ${m.comments.length}건의 의견 중 ${theme.count}건이 '${theme.label}' 관련 내용입니다.`,
      });
    }
    return out;
  }

  function buildActions(m) {
    const acts = [];
    const sorted = [...m.subdomains].filter((s) => Object.keys(s.by).length >= 2).sort((a, b) => a.avg - b.avg);
    if (sorted[0]) {
      const s = sorted[0];
      const items = m.allItems.filter((i) => i.subCode === s.code).sort((a, b) => a.score - b.score);
      acts.push({
        title: `${s.name} 강화`,
        details: [
          `세부영역 평균 ${f2(s.avg)}점 (최하위)`,
          items[0] ? `최저 문항: ${items[0].groupLabel} '${shortQ(items[0].question, 30)}' ${f2(items[0].score)}점` : null,
          '세부영역 내 하위 문항 중심의 개선 방안 마련',
        ].filter(Boolean),
      });
    }
    const low = [...m.groups].sort((a, b) => a.avg - b.avg)[0];
    if (low) {
      acts.push({
        title: `${low.label} 만족도 하위 문항 개선`,
        details: low.bottom.slice(0, 2).map((i) => `${shortQ(i.question, 32)} (${f2(i.score)}점)`).concat(['해당 업무 담당 부서별 개선 방안 수립']),
      });
    }
    const lowRate = m.groups.filter((g) => g.responseRate != null && g.responseRate < 30);
    lowRate.forEach((g) =>
      acts.push({
        title: `${g.label} 설문 참여 확대`,
        details: [`응답률 ${f1(g.responseRate)}% (${g.respondents}명)`, '안내 채널 다양화 및 학교 행사 연계 설문 실시'],
      })
    );
    const theme = m.themes.find((t) => t.key !== 'thanks');
    if (theme) {
      const byText = m.keys.filter((k) => theme.by[k]).map((k) => `${GROUP_META[k].label} ${theme.by[k]}건`).join(', ');
      acts.push({
        title: `'${theme.label}' 건의사항 검토`,
        details: [`서술형 의견 ${theme.count}건 (${byText})`, '관련 부서 검토 후 결과를 구성원에게 안내'],
      });
    }
    return acts.slice(0, 4);
  }

  /* ---------------- 저장소 ---------------- */
  const loadStored = () => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      if (!s) return null;
      const d = JSON.parse(s);
      return d && d.groups ? d : null;
    } catch (e) {
      return null;
    }
  };
  const saveStored = (d) => {
    try {
      if (d) localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* ignore */
    }
  };

  const loadScript = (src) =>
    new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error('스크립트를 불러오지 못했습니다: ' + src));
      document.head.appendChild(s);
    });

  async function parseFiles(files, schoolName) {
    if (!window.XLSX) await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
    const workbooks = [];
    for (const f of files) {
      const buf = new Uint8Array(await f.arrayBuffer());
      const wb = XLSX.read(buf, { type: 'array' });
      const sheets = {};
      wb.SheetNames.forEach((n) => (sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null })));
      workbooks.push({ sheetNames: wb.SheetNames, sheets });
    }
    // 통계 파일을 먼저 처리
    workbooks.sort((a, b) => (a.sheetNames.some((n) => n.includes('결과 분석')) ? -1 : 1));
    const d = P.parseWorkbooks(workbooks, { schoolName });
    d.sourceFiles = files.map((f) => f.name);
    return d;
  }

  /* ---------------- 아이콘 ---------------- */
  const I = {
    play: html`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>`,
    upload: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></svg>`,
    print: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg>`,
    left: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`,
    right: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`,
    close: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    search: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>`,
    star: html`<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>`,
    users: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    check: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
    chart: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>`,
  };

  /* ---------------- 공통 컴포넌트 ---------------- */
  const Delta = ({ v, unit = '', digits = 2 }) => {
    if (v == null) return html`<span class="delta none">-</span>`;
    const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
    const sign = v > 0 ? '▲' : v < 0 ? '▼' : '';
    return html`<span class=${'delta num ' + cls}>${sign} ${Math.abs(v).toFixed(digits)}${unit}</span>`;
  };

  const GroupTag = ({ k }) =>
    html`<span class="tag"><i class="dot" style=${{ background: GROUP_META[k].color }}></i>${GROUP_META[k].label}</span>`;

  const DistBar = ({ dist }) => {
    const t = sum(dist) || 1;
    return html`<div class="dist" title=${SCALE.map((s, i) => `${s} ${dist[i]}명 (${((dist[i] / t) * 100).toFixed(1)}%)`).join('\n')}>
      ${dist.map((d, i) => html`<i key=${i} style=${{ width: (d / t) * 100 + '%', background: SCALE_COLORS[i] }}></i>`)}
    </div>`;
  };

  const ScaleLegend = () =>
    html`<div class="legend">${SCALE.map((s, i) => html`<span key=${s}><i style=${{ background: SCALE_COLORS[i] }}></i>${s}</span>`)}</div>`;

  function useCountUp(target, duration = 1200, deps = []) {
    const [v, setV] = useState(0);
    useEffect(() => {
      if (target == null) return;
      let raf;
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / duration);
        setV(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }, [target, ...deps]);
    return v;
  }

  function ChartBox({ config, height = 300 }) {
    const ref = useRef(null);
    useEffect(() => {
      if (!ref.current || !window.Chart) return;
      const chart = new Chart(ref.current.getContext('2d'), config);
      return () => chart.destroy();
    }, [JSON.stringify(config.data), config.type]);
    return html`<div class="chart-box" style=${{ height: height + 'px' }}><canvas ref=${ref}></canvas></div>`;
  }

  if (window.Chart) {
    Chart.defaults.font.family = "'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif";
    Chart.defaults.color = '#64748b';
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.tooltip.backgroundColor = '#0f172a';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
  }

  const trendConfig = (m, dark = false) => {
    const grid = dark ? 'rgba(255,255,255,0.08)' : '#eef1f6';
    const tick = dark ? '#94a3b8' : '#64748b';
    return {
      type: 'line',
      data: {
        labels: m.trend.map((t) => t.year + '학년도'),
        datasets: [
          ...m.keys.map((k) => ({
            label: GROUP_META[k].label,
            data: m.trend.map((t) => t[k]),
            borderColor: GROUP_META[k].color,
            backgroundColor: GROUP_META[k].color,
            tension: 0.35,
            borderWidth: 2.5,
            pointRadius: 4,
            pointHoverRadius: 6,
          })),
          {
            label: '종합(구성원 평균)',
            data: m.trend.map((t) => t.overall),
            borderColor: dark ? '#ffffff' : '#0f172a',
            backgroundColor: dark ? '#ffffff' : '#0f172a',
            borderDash: [6, 5],
            tension: 0.35,
            borderWidth: 2,
            pointRadius: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          y: { min: 3.4, max: 5, ticks: { stepSize: 0.2, color: tick }, grid: { color: grid } },
          x: { ticks: { color: tick }, grid: { display: false } },
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: dark ? '#cbd5e1' : '#475569', padding: 16 } },
          tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(2)}점` } },
        },
      },
    };
  };

  const groupBarConfig = (m, dark = false) => {
    const tick = dark ? '#94a3b8' : '#64748b';
    return {
      type: 'bar',
      data: {
        labels: m.groups.map((g) => g.label),
        datasets: [
          { label: `${m.prevYear}학년도`, data: m.groups.map((g) => g.prev), backgroundColor: dark ? 'rgba(255,255,255,0.18)' : '#d6dcef', borderRadius: 8, barPercentage: 0.7 },
          { label: `${m.year}학년도`, data: m.groups.map((g) => g.avg), backgroundColor: m.groups.map((g) => g.color), borderRadius: 8, barPercentage: 0.7 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { min: 3.4, max: 5, ticks: { stepSize: 0.2, color: tick }, grid: { color: dark ? 'rgba(255,255,255,0.08)' : '#eef1f6' } },
          x: { ticks: { color: dark ? '#e2e8f0' : '#334155', font: { weight: 600 } }, grid: { display: false } },
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: dark ? '#cbd5e1' : '#475569' } },
          tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(2)}점` } },
        },
      },
    };
  };

  /* =========================================================
     대시보드 화면
     ========================================================= */
  function Hero({ m, onPresent }) {
    const v = useCountUp(m.overall, 1400, [m.year]);
    return html`<section class="hero">
      <div class="hero-grid">
        <div>
          <span class="eyebrow">${I.chart && html`<span style=${{ width: 14, height: 14, display: 'inline-flex' }}>${I.chart}</span>`} ${m.year}학년도 ${m.semester} 학교평가</span>
          <h1>${m.school}<br />학교평가 결과 분석</h1>
          <p class="hero-desc">학생·학부모·교원·직원 ${m.totalResp.toLocaleString()}명이 참여한 설문 결과를 분석했습니다.</p>
          <div class="hero-score">
            <span class="big num">${v.toFixed(2)}</span>
            <span class="unit">/ 5.00 종합 만족도</span>
          </div>
          <div class="hero-meta">
            <span class="pill">${m.prevYear}학년도 ${f2(m.prevOverall)}점</span>
            ${m.overallDelta != null &&
            html`<span class=${'pill ' + (m.overallDelta >= 0 ? 'up' : 'down')}>${m.overallDelta >= 0 ? '▲' : '▼'} ${f2(Math.abs(m.overallDelta))}점</span>`}
            <span class="pill">응답자 가중 평균 ${f2(m.weighted)}점</span>
          </div>
        </div>
        <div class="hero-groups">
          ${m.groups.map(
            (g) => html`<div class="hg" key=${g.key}>
              <div class="hg-label"><i class="dot" style=${{ background: g.color }}></i>${g.label}</div>
              <div class="hg-score num">${f2(g.avg)}</div>
              <${Delta} v=${g.delta} />
              <div class="meter"><i style=${{ width: (g.avg / 5) * 100 + '%', background: g.color }}></i></div>
              <div class="hg-foot" style=${{ marginTop: 10 }}><span>${g.respondents}명 응답</span><span>${g.responseRate != null ? f1(g.responseRate) + '%' : ''}</span></div>
            </div>`
          )}
        </div>
      </div>
    </section>`;
  }

  function KpiRow({ m }) {
    const best = [...m.groups].sort((a, b) => b.avg - a.avg)[0];
    const posAll = r1(mean(m.groups.map((g) => g.positive)));
    const upCount = m.allItems.filter((i) => i.delta != null && i.delta > 0).length;
    const cmpCount = m.allItems.filter((i) => i.delta != null).length;
    const K = ({ icon, label, value, unit, foot }) => html`<div class="card kpi">
      <div class="kpi-label"><span class="kpi-icon">${icon}</span>${label}</div>
      <div class="kpi-value num">${value}<small>${unit}</small></div>
      <div class="kpi-foot">${foot}</div>
    </div>`;
    return html`<div class="grid g-4">
      <${K} icon=${I.users} label="총 참여 인원" value=${m.totalResp.toLocaleString()} unit="명"
        foot=${html`${m.prevYear}학년도 ${m.prevTotalResp ?? '-'}명 <${Delta} v=${m.respDelta} digits=${0} unit="명" />`} />
      <${K} icon=${I.check} label="긍정 응답 비율" value=${f1(posAll)} unit="%" foot="'매우 그렇다'+'그렇다' 비율 (구성원 평균)" />
      <${K} icon=${I.chart} label="전년 대비 상승 문항" value=${upCount} unit=${`/ ${cmpCount}개`} foot=${`전체 문항의 ${cmpCount ? Math.round((upCount / cmpCount) * 100) : 0}%가 상승`} />
      <${K} icon=${I.star} label="최고 만족 구성원" value=${best.label} unit=${` ${f2(best.avg)}점`} foot=${html`전년 대비 <${Delta} v=${best.delta} />`} />
    </div>`;
  }

  function RankList({ items, showGroup = true, mode = 'score' }) {
    return html`<div class="rank">
      ${items.map(
        (it, i) => html`<div class="rank-item" key=${it.group + it.no} title=${it.question}>
          <span class="rank-no">${i + 1}</span>
          <div style=${{ minWidth: 0 }}>
            <div class="rank-q">${it.question}</div>
            <div class="rank-meta">${showGroup && html`<${GroupTag} k=${it.group} />`}<span>${it.subCode} ${it.sub}</span></div>
          </div>
          <div class="rank-score num">
            ${mode === 'delta' ? html`<${Delta} v=${it.delta} />` : f2(it.score)}
            ${mode === 'delta' ? html`<div class="card-sub" style=${{ fontSize: 12 }}>${f2(it.prevScore)} → ${f2(it.score)}</div>` : html`<${Delta} v=${it.delta} />`}
          </div>
        </div>`
      )}
    </div>`;
  }

  function Insights({ m }) {
    return html`<div class="grid g-main">
      <div class="card">
        <div class="card-head"><div><div class="card-title">핵심 분석</div><div class="card-sub">데이터를 바탕으로 자동 도출한 주요 결과</div></div></div>
        <div class="grid g-2" style=${{ gap: 12 }}>
          ${m.insights.map(
            (x, i) => html`<div class=${'insight ' + x.kind} key=${i}>
              <div class="insight-ic">${x.icon}</div>
              <div><h4>${x.title}</h4><p>${x.text}</p></div>
            </div>`
          )}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">개선 과제 제안</div><div class="card-sub">하위 영역·문항, 응답률, 서술형 의견 기반</div></div></div>
        <div class="grid" style=${{ gap: 12 }}>
          ${m.actions.map(
            (a, i) => html`<div class="action" key=${i}>
              <span class="action-no">과제 ${String(i + 1).padStart(2, '0')}</span>
              <h4>${a.title}</h4>
              <ul>${a.details.map((d, j) => html`<li key=${j}>${d}</li>`)}</ul>
            </div>`
          )}
        </div>
      </div>
    </div>`;
  }

  function Overview({ m, onPresent }) {
    const [grp, setGrp] = useState('all');
    const pool = grp === 'all' ? m.allItems : m.G[grp].items;
    const top = [...pool].sort((a, b) => b.score - a.score).slice(0, 5);
    const bottom = [...pool].sort((a, b) => a.score - b.score).slice(0, 5);
    return html`<${Fragment}>
      <${Hero} m=${m} onPresent=${onPresent} />
      <${KpiRow} m=${m} />
      <div class="grid g-2">
        <div class="card">
          <div class="card-head"><div><div class="card-title">구성원별 만족도</div><div class="card-sub">${m.prevYear} vs ${m.year}학년도 평균 점수</div></div></div>
          <${ChartBox} config=${groupBarConfig(m)} height=${290} />
        </div>
        <div class="card">
          <div class="card-head"><div><div class="card-title">연도별 만족도 추이</div><div class="card-sub">${m.trend[0]?.year}~${m.trend[m.trend.length - 1]?.year}학년도 2학기 결과</div></div></div>
          <${ChartBox} config=${trendConfig(m)} height=${290} />
        </div>
      </div>
      <${Insights} m=${m} />
      <div class="toolbar">
        <div class="section-title"><h2>만족도 상·하위 문항</h2><p>구성원별로 골라 볼 수 있습니다</p></div>
        <${GroupSeg} m=${m} value=${grp} onChange=${setGrp} all />
      </div>
      <div class="grid g-2">
        <div class="card"><div class="card-head"><div class="card-title">🏅 상위 5개 문항</div></div><${RankList} items=${top} showGroup=${grp === 'all'} /></div>
        <div class="card"><div class="card-head"><div class="card-title">🔍 하위 5개 문항</div></div><${RankList} items=${bottom} showGroup=${grp === 'all'} /></div>
      </div>
      <div class="grid g-2">
        <div class="card"><div class="card-head"><div><div class="card-title">📈 전년 대비 상승 폭 TOP 5</div><div class="card-sub">동일 문항 기준</div></div></div><${RankList} items=${m.movers.up} mode="delta" /></div>
        <div class="card"><div class="card-head"><div><div class="card-title">📉 전년 대비 하락 문항</div><div class="card-sub">하락 폭이 큰 순서</div></div></div>
          ${m.movers.down.length ? html`<${RankList} items=${m.movers.down} mode="delta" />` : html`<div class="empty-state">하락한 문항이 없습니다 🎉</div>`}
        </div>
      </div>
    <//>`;
  }

  function GroupSeg({ m, value, onChange, all = false }) {
    return html`<div class="seg">
      ${all && html`<button class=${value === 'all' ? 'on' : ''} onClick=${() => onChange('all')}>전체</button>`}
      ${m.groups.map(
        (g) => html`<button key=${g.key} class=${value === g.key ? 'on' : ''} onClick=${() => onChange(g.key)}><i class="dot" style=${{ background: g.color }}></i>${g.label}</button>`
      )}
    </div>`;
  }

  /* ---------------- 영역별 분석 ---------------- */
  function Domains({ m }) {
    const [showDelta, setShowDelta] = useState(true);
    const HeatTable = ({ rows, title, sub }) => html`<div class="card">
      <div class="card-head">
        <div><div class="card-title">${title}</div><div class="card-sub">${sub}</div></div>
      </div>
      <div class="table-wrap">
        <table class="tbl heat">
          <thead><tr><th>영역</th>${m.groups.map((g) => html`<th class="c" key=${g.key}>${g.label}</th>`)}<th class="c">구성원 평균</th></tr></thead>
          <tbody>
            ${rows.map(
              (s) => html`<tr key=${s.code}>
                <td><div class="q-text">${s.code} ${s.name}</div></td>
                ${m.groups.map((g) => {
                  const c = s.by[g.key];
                  if (!c) return html`<td class="empty" key=${g.key}>–</td>`;
                  const d = diff(c.score, c.prevScore);
                  return html`<td class="cell num" key=${g.key} style=${heat(c.score)}>${f2(c.score)}${showDelta && html`<small>${d == null ? '' : (d > 0 ? '▲' : d < 0 ? '▼' : '') + Math.abs(d).toFixed(2)}</small>`}</td>`;
                })}
                <td class="cell num" style=${heat(s.avg)}>${f2(s.avg)}${showDelta && html`<small>${s.prevAvg != null ? `전년 ${f2(s.prevAvg)}` : ''}</small>`}</td>
              </tr>`
            )}
          </tbody>
        </table>
      </div>
    </div>`;

    const radarCfg = {
      type: 'radar',
      data: {
        labels: m.subdomains.map((s) => s.code + ' ' + s.name),
        datasets: m.groups.map((g) => ({
          label: g.label,
          data: m.subdomains.map((s) => (s.by[g.key] ? s.by[g.key].score : null)),
          borderColor: g.color,
          backgroundColor: g.color + '22',
          pointBackgroundColor: g.color,
          borderWidth: 2,
          spanGaps: true,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { r: { min: 3.5, max: 5, ticks: { stepSize: 0.5, backdropColor: 'transparent' }, pointLabels: { font: { size: 11 } } } },
        plugins: { legend: { position: 'bottom' } },
      },
    };
    const subBar = {
      type: 'bar',
      data: {
        labels: m.subdomains.map((s) => s.name),
        datasets: [
          { label: `${m.prevYear}학년도`, data: m.subdomains.map((s) => s.prevAvg), backgroundColor: '#d6dcef', borderRadius: 6 },
          { label: `${m.year}학년도`, data: m.subdomains.map((s) => s.avg), backgroundColor: '#3b5bdb', borderRadius: 6 },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: { x: { min: 3.6, max: 5, grid: { color: '#eef1f6' } }, y: { grid: { display: false }, ticks: { font: { size: 12 } } } },
        plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.x?.toFixed(2)}점` } } },
      },
    };
    return html`<${Fragment}>
      <div class="toolbar">
        <div class="section-title"><h2>영역별 분석</h2><p>3개 영역 · ${m.subdomains.length}개 세부영역</p></div>
        <div class="seg"><button class=${showDelta ? 'on' : ''} onClick=${() => setShowDelta(true)}>전년 대비 표시</button><button class=${!showDelta ? 'on' : ''} onClick=${() => setShowDelta(false)}>점수만</button></div>
      </div>
      <div class="grid g-3">
        ${m.domains.map(
          (d) => html`<div class="card kpi" key=${d.code}>
            <div class="kpi-label"><span class="kpi-icon" style=${{ fontWeight: 800 }}>${d.code}</span>${d.name}</div>
            <div class="kpi-value num">${f2(d.avg)}<small>점</small></div>
            <div class="kpi-foot">
              ${m.groups.map((g) => (d.by[g.key] ? html`<span key=${g.key} class="tag"><i class="dot" style=${{ background: g.color }}></i>${g.label} ${f2(d.by[g.key].score)}</span>` : null))}
            </div>
          </div>`
        )}
      </div>
      <${HeatTable} rows=${m.subdomains} title="세부영역 × 구성원 히트맵" sub="색이 진할수록 만족도가 높습니다 · 작은 숫자는 전년 대비 증감" />
      <div class="grid g-2">
        <div class="card"><div class="card-head"><div><div class="card-title">구성원별 세부영역 프로필</div><div class="card-sub">세부영역 평균 점수</div></div></div><${ChartBox} config=${radarCfg} height=${380} /></div>
        <div class="card"><div class="card-head"><div><div class="card-title">세부영역 전년 대비</div><div class="card-sub">참여 구성원 평균</div></div></div><${ChartBox} config=${subBar} height=${380} /></div>
      </div>
      <${HeatTable} rows=${m.domains} title="영역 × 구성원" sub="통계 자료의 영역별 만족도 기준 · 작은 숫자는 전년 대비 증감" />
    <//>`;
  }

  /* ---------------- 문항별 분석 ---------------- */
  function Items({ m }) {
    const [view, setView] = useState('group');
    const [grp, setGrp] = useState(m.keys[0]);
    const [q, setQ] = useState('');
    const [sub, setSub] = useState('all');
    const [sort, setSort] = useState({ key: 'no', dir: 1 });
    const g = m.G[grp];
    const subs = [...new Map(g.items.map((i) => [i.subCode, i.sub])).entries()];
    let rows = g.items.filter((i) => (sub === 'all' || i.subCode === sub) && (!q || (i.question + i.examples).includes(q)));
    rows = [...rows].sort((a, b) => {
      const av = a[sort.key] ?? -99;
      const bv = b[sort.key] ?? -99;
      return (av > bv ? 1 : av < bv ? -1 : 0) * sort.dir;
    });
    const Th = ({ k, children, cls = 'c' }) =>
      html`<th class=${'sortable ' + cls} onClick=${() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : k === 'no' ? 1 : -1 }))}>${children}${sort.key === k ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;

    return html`<${Fragment}>
      <div class="toolbar">
        <div class="section-title"><h2>문항별 분석</h2><p>응답 분포와 전년 대비 증감</p></div>
        <div class="seg"><button class=${view === 'group' ? 'on' : ''} onClick=${() => setView('group')}>구성원별 문항</button><button class=${view === 'common' ? 'on' : ''} onClick=${() => setView('common')}>공통 문항 비교</button></div>
      </div>
      ${view === 'group'
        ? html`<div class="card">
            <div class="toolbar" style=${{ marginBottom: 16 }}>
              <${GroupSeg} m=${m} value=${grp} onChange=${(k) => { setGrp(k); setSub('all'); }} />
              <div style=${{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select class="select" value=${sub} onChange=${(e) => setSub(e.target.value)}>
                  <option value="all">전체 세부영역</option>
                  ${subs.map(([c, n]) => html`<option key=${c} value=${c}>${c} ${n}</option>`)}
                </select>
                <label class="search">${I.search}<input placeholder="문항 검색" value=${q} onInput=${(e) => setQ(e.target.value)} /></label>
              </div>
            </div>
            <div class="toolbar" style=${{ marginBottom: 12 }}>
              <div class="card-sub">${g.label} ${g.respondents}명 응답 · 평균 ${f2(g.avg)}점 · 긍정 응답 ${f1(g.positive)}% · ${rows.length}개 문항</div>
              <${ScaleLegend} />
            </div>
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr>
                  <${Th} k="no">번호<//>
                  <th>설문 문항</th>
                  <th>응답 분포</th>
                  <${Th} k="positive">긍정률<//>
                  <${Th} k="score">${m.year}<//>
                  <${Th} k="prevScore">${m.prevYear}<//>
                  <${Th} k="delta">증감<//>
                </tr></thead>
                <tbody>
                  ${rows.map(
                    (it) => html`<tr key=${it.no}>
                      <td class="c num">${it.no}</td>
                      <td style=${{ minWidth: 320 }}>
                        <div class="q-text">${it.question}</div>
                        ${it.examples && html`<div class="q-ex">${it.examples}</div>`}
                        <div style=${{ marginTop: 6 }}><span class="tag">${it.subCode} ${it.sub}</span></div>
                      </td>
                      <td style=${{ minWidth: 170 }}><${DistBar} dist=${it.dist} /></td>
                      <td class="c num">${f1(it.positive)}%</td>
                      <td class="c num" style=${{ fontWeight: 800 }}>${f2(it.score)}</td>
                      <td class="c num" style=${{ color: 'var(--muted)' }}>${f2(it.prevScore)}</td>
                      <td class="c"><${Delta} v=${it.delta} /></td>
                    </tr>`
                  )}
                  ${!rows.length && html`<tr><td colspan="7" class="empty-state">검색 결과가 없습니다.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>`
        : html`<div class="card">
            <div class="card-head"><div><div class="card-title">공통 문항 구성원 비교</div><div class="card-sub">2개 이상 구성원에게 동일하게 질문한 ${m.common.length}개 문항 · 색이 진할수록 높음</div></div></div>
            <div class="table-wrap">
              <table class="tbl heat">
                <thead><tr><th>문항</th>${m.groups.map((g) => html`<th class="c" key=${g.key}>${g.label}</th>`)}<th class="c">격차</th></tr></thead>
                <tbody>
                  ${m.common.map((c, i) => {
                    const vals = Object.values(c.by).map((x) => x.score);
                    const gap = r2(Math.max(...vals) - Math.min(...vals));
                    return html`<tr key=${i}>
                      <td style=${{ minWidth: 320 }}><div class="q-text">${c.question}</div><div style=${{ marginTop: 4 }}><span class="tag">${c.subCode} ${c.sub}</span></div></td>
                      ${m.groups.map((g) => (c.by[g.key] ? html`<td class="cell num" key=${g.key} style=${heat(c.by[g.key].score)}>${f2(c.by[g.key].score)}</td>` : html`<td class="empty" key=${g.key}>–</td>`))}
                      <td class="c num" style=${{ fontWeight: 700, color: gap >= 0.6 ? 'var(--down)' : 'var(--ink-2)' }}>${f2(gap)}</td>
                    </tr>`;
                  })}
                </tbody>
              </table>
            </div>
          </div>`}
    <//>`;
  }

  /* ---------------- 연도별 추이 ---------------- */
  function Trend({ m }) {
    return html`<${Fragment}>
      <div class="section-title"><h2>연도별 추이</h2><p>매년 2학기 학교평가 결과</p></div>
      <div class="card"><${ChartBox} config=${trendConfig(m)} height=${380} /></div>
      <div class="card">
        <div class="card-head"><div class="card-title">연도별 결과표</div></div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>학년도</th>${m.keys.map((k) => html`<th class="c" key=${k}>${GROUP_META[k].label}</th>`)}<th class="c">종합(평균)</th><th class="c">전년 대비</th></tr></thead>
            <tbody>
              ${m.trend.map((t, i) => {
                const prev = m.trend[i - 1];
                return html`<tr key=${t.year} style=${t.year === m.year ? { background: 'var(--brand-soft)' } : null}>
                  <td style=${{ fontWeight: 700 }}>${t.year}학년도${t.year === m.year ? ' ★' : ''}</td>
                  ${m.keys.map((k) => html`<td class="c num" key=${k}>${f2(t[k])}${prev && html`<div><${Delta} v=${diff(t[k], prev[k])} /></div>`}</td>`)}
                  <td class="c num" style=${{ fontWeight: 800 }}>${f2(t.overall)}</td>
                  <td class="c">${prev ? html`<${Delta} v=${diff(t.overall, prev.overall)} />` : '-'}</td>
                </tr>`;
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div class="grid g-4">
        ${m.groups.map((g) => {
          const vals = m.trend.map((t) => t[g.key]).filter((x) => x != null);
          const maxY = m.trend.find((t) => t[g.key] === Math.max(...vals));
          return html`<div class="card kpi" key=${g.key}>
            <div class="kpi-label"><i class="dot" style=${{ background: g.color }}></i>${g.label}</div>
            <div class="kpi-value num">${f2(g.avg)}<small>점</small></div>
            <div class="kpi-foot">${m.trend.length}개년 평균 ${f2(mean(vals))} · 최고 ${maxY ? maxY.year : '-'}년 ${f2(Math.max(...vals))}</div>
          </div>`;
        })}
      </div>
    <//>`;
  }

  /* ---------------- 서술형 의견 ---------------- */
  function Comments({ m }) {
    const [grp, setGrp] = useState('all');
    const [theme, setTheme] = useState('all');
    const list = m.comments.filter((c) => (grp === 'all' || c.group === grp) && (theme === 'all' || c.themes.includes(theme)));
    const maxCount = Math.max(1, ...m.themes.map((t) => t.count));
    return html`<${Fragment}>
      <div class="section-title"><h2>서술형 의견</h2><p>기타 교육활동에 관한 건의사항 ${m.comments.length}건</p></div>
      <div class="grid g-main">
        <div class="card">
          <div class="card-head"><div><div class="card-title">주제별 의견 수</div><div class="card-sub">키워드 기반 자동 분류 (한 의견이 여러 주제에 포함될 수 있음)</div></div></div>
          <div class="theme-bars">
            ${m.themes.map(
              (t) => html`<div class="theme-bar" key=${t.key}>
                <span style=${{ fontWeight: 600 }}>${t.label}</span>
                <div class="track" style=${{ width: (t.count / maxCount) * 100 + '%' }}>
                  ${m.keys.map((k) => (t.by[k] ? html`<i key=${k} style=${{ width: (t.by[k] / t.count) * 100 + '%', background: GROUP_META[k].color }} title=${`${GROUP_META[k].label} ${t.by[k]}건`}></i>` : null))}
                </div>
                <span class="num" style=${{ fontWeight: 700 }}>${t.count}</span>
              </div>`
            )}
          </div>
          <div class="legend" style=${{ marginTop: 14 }}>${m.keys.map((k) => html`<span key=${k}><i style=${{ background: GROUP_META[k].color }}></i>${GROUP_META[k].label}</span>`)}</div>
        </div>
        <div class="card">
          <div class="card-head"><div class="card-title">구성원별 의견 수</div></div>
          <div class="rank">
            ${m.groups.map(
              (g) => html`<div class="rank-item" key=${g.key}>
                <i class="dot" style=${{ background: g.color, width: 12, height: 12, justifySelf: 'center' }}></i>
                <div><div class="rank-q">${g.label}</div><div class="rank-meta">응답자 ${g.respondents}명</div></div>
                <div class="rank-score num">${g.comments.length}<span class="card-sub" style=${{ display: 'inline' }}> 건</span></div>
              </div>`
            )}
          </div>
        </div>
      </div>
      <div class="toolbar">
        <div class="theme-chips">
          <button class=${'chip ' + (theme === 'all' ? 'on' : '')} onClick=${() => setTheme('all')}>전체 <b>${m.comments.length}</b></button>
          ${m.themes.map((t) => html`<button key=${t.key} class=${'chip ' + (theme === t.key ? 'on' : '')} onClick=${() => setTheme(t.key)}>${t.label} <b>${t.count}</b></button>`)}
        </div>
        <${GroupSeg} m=${m} value=${grp} onChange=${setGrp} all />
      </div>
      ${list.length
        ? html`<div class="comments">
            ${list.map(
              (c, i) => html`<div class="comment" key=${i}>
                ${c.text}
                <div class="comment-foot"><${GroupTag} k=${c.group} />${c.themes.map((t) => html`<span class="tag" key=${t}>${THEMES.find((x) => x.key === t).label}</span>`)}</div>
              </div>`
            )}
          </div>`
        : html`<div class="card empty-state">해당하는 의견이 없습니다.</div>`}
    <//>`;
  }

  /* =========================================================
     발표 모드
     ========================================================= */
  const S = ({ kicker, title, sub, children }) => html`<div class="slide-inner">
    ${(kicker || title) &&
    html`<div>
      ${kicker && html`<div class="s-kicker">${kicker}</div>`}
      ${title && html`<div class="s-title-row"><img class="s-title-logo" src="assets/logo.png" alt="" /><div class="s-title">${title}</div></div>`}
      ${sub && html`<div class="s-sub">${sub}</div>`}
    </div>`}
    ${children}
  </div>`;

  function SlideCover({ m }) {
    return html`<div class="slide-inner" style=${{ justifyContent: 'center', gap: '2.4cqw' }}>
      <div class="s-kicker">${m.year}학년도 ${m.semester} 학교평가</div>
      <div style=${{ fontSize: '6.4cqw', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.15, color: '#0b1324' }}>${m.school}<br />학교평가 결과 분석</div>
      <div class="s-sub" style=${{ fontSize: '2.2cqw' }}>학생 · 학부모 · 교원 · 직원 ${m.totalResp}명 참여</div>
      <div style=${{ display: 'flex', gap: '1cqw', marginTop: '2cqw' }}>
        ${m.groups.map((g) => html`<div key=${g.key} style=${{ height: '0.9cqw', width: '8cqw', borderRadius: 99, background: g.color }}></div>`)}
      </div>
    </div>`;
  }

  function SlideParticipants({ m }) {
    return html`<${S} kicker="01 · 응답 현황" title="구성원별 참여 현황" sub=${`총 ${m.totalResp}명 참여 · ${m.prevYear}학년도 ${m.prevTotalResp ?? '-'}명`}>
      <div class="s-body" style=${{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        ${m.groups.map(
          (g) => html`<div class="s-card" key=${g.key} style=${{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <h5><i class="dot" style=${{ background: g.color, width: '1.3cqw', height: '1.3cqw' }}></i>${g.label}</h5>
            <div><span class="s-big num">${g.respondents}</span><span class="s-muted"> 명</span></div>
            <div class="s-muted">전년 ${g.prevRespondents ?? '-'}명 <${Delta} v=${g.respDelta} digits=${0} /></div>
            <div>
              <div style=${{ display: 'flex', justifyContent: 'space-between', fontSize: '1.7cqw', marginBottom: '0.6cqw', alignItems: 'baseline' }}><span class="s-muted">응답률</span><b class="num" style=${{ fontSize: '2.2cqw' }}>${f1(g.responseRate)}%</b></div>
              <div class="s-bar"><i style=${{ width: (g.responseRate || 0) + '%', background: g.color }}></i></div>
            </div>
          </div>`
        )}
      </div>
    <//>`;
  }

  // 슬라이드 안의 차트는 컨테이너 높이에 맞춥니다
  function SlideChart({ config }) {
    const ref = useRef(null);
    useEffect(() => {
      const chart = new Chart(ref.current.getContext('2d'), config);
      return () => chart.destroy();
    }, []);
    return html`<div style=${{ position: 'relative', height: '100%', width: '100%' }}><canvas ref=${ref}></canvas></div>`;
  }

  function SlideOverall2({ m }) {
    const v = useCountUp(m.overall, 1400);
    return html`<${S} kicker="02 · 종합 만족도" title="구성원 평균 종합 만족도">
      <div class="s-body" style=${{ gridTemplateColumns: '1fr 1.6fr' }}>
        <div class="s-card" style=${{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '1.2cqw' }}>
          <div class="s-muted">${m.year}학년도 종합</div>
          <div style=${{ fontSize: '10cqw', fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1, color: '#1d4ed8' }} class="num">${v.toFixed(2)}</div>
          <div class="s-text">${m.prevYear}학년도 ${f2(m.prevOverall)}점 <${Delta} v=${m.overallDelta} /></div>
          <div class="s-muted">응답자 가중 평균 ${f2(m.weighted)}점</div>
        </div>
        <div class="s-card"><${SlideChart} config=${scaleFonts(groupBarConfig(m))} /></div>
      </div>
    <//>`;
  }

  // 발표 화면용: 큰 글꼴 · 진한 글자색 · 굵은 선
  const scaleFonts = (cfg) => {
    const slideW = Math.min(window.innerWidth - 48, ((window.innerHeight - 130) * 16) / 9);
    const s = Math.max(13, Math.round(slideW / 52));
    const ink = '#1e293b';
    Object.values(cfg.options.scales || {}).forEach((ax) => {
      ax.ticks = { ...(ax.ticks || {}), color: ink, font: { size: s, weight: 700 } };
      if (ax.grid && ax.grid.display !== false) ax.grid = { ...ax.grid, color: '#d5dceb' };
    });
    cfg.options.plugins.legend.labels = { ...cfg.options.plugins.legend.labels, color: ink, font: { size: s, weight: 700 }, padding: s * 1.4, boxWidth: s * 0.8 };
    cfg.options.plugins.tooltip = { ...cfg.options.plugins.tooltip, titleFont: { size: s }, bodyFont: { size: s } };
    cfg.data.datasets.forEach((d) => {
      if (cfg.type === 'line') Object.assign(d, { borderWidth: (d.borderWidth || 2) + 2, pointRadius: 7, pointHoverRadius: 9 });
    });
    return cfg;
  };

  function SlideTrend({ m }) {
    return html`<${S} kicker="03 · 연도별 추이" title=${`${m.trend[0]?.year}~${m.year}학년도 만족도 변화`}>
      <div class="s-body"><div class="s-card"><${SlideChart} config=${scaleFonts(trendConfig(m))} /></div></div>
    <//>`;
  }

  function SlideHeat({ m }) {
    return html`<${S} kicker="04 · 영역별 분석" title="세부영역 × 구성원 만족도" sub="색이 진할수록 높은 점수 · 작은 숫자는 전년 대비 증감">
      <div class="s-body" style=${{ alignContent: 'start' }}>
        <table class="s-heat">
          <thead><tr><th>세부영역</th>${m.groups.map((g) => html`<th key=${g.key}>${g.label}</th>`)}<th>평균</th></tr></thead>
          <tbody>
            ${m.subdomains.map(
              (s) => html`<tr key=${s.code}>
                <td class="name">${s.code} ${s.name}</td>
                ${m.groups.map((g) => {
                  const c = s.by[g.key];
                  if (!c) return html`<td key=${g.key} style=${{ background: '#f1f4f9', color: '#94a3b8' }}>–</td>`;
                  const d = diff(c.score, c.prevScore);
                  return html`<td key=${g.key} class="num" style=${heat(c.score)}>${f2(c.score)}<small>${d == null ? '' : (d > 0 ? '▲' : d < 0 ? '▼' : '') + Math.abs(d).toFixed(2)}</small></td>`;
                })}
                <td class="num" style=${heat(s.avg)}>${f2(s.avg)}</td>
              </tr>`
            )}
          </tbody>
        </table>
      </div>
    <//>`;
  }

  const SlideItems = ({ m, kind }) => {
    const top = kind === 'top';
    return html`<${S} kicker=${top ? '05 · 강점' : '06 · 보완점'} title=${top ? '구성원별 만족도 상위 문항' : '구성원별 만족도 하위 문항'}>
      <div class="s-body" style=${{ gridTemplateColumns: 'repeat(2, 1fr)', gridTemplateRows: 'repeat(2, 1fr)' }}>
        ${m.groups.map(
          (g) => html`<div class="s-card" key=${g.key}>
            <h5><i class="dot" style=${{ background: g.color, width: '1.3cqw', height: '1.3cqw' }}></i>${g.label}<span class="s-muted" style=${{ marginLeft: 'auto' }}>평균 ${f2(g.avg)}</span></h5>
            <div class="s-list">
              ${(top ? g.top : g.bottom).map(
                (it, i) => html`<div class="s-li" key=${i}><span class="n">${i + 1}</span><span class="t" title=${it.question}>${it.question}</span><span class="v num">${f2(it.score)}</span></div>`
              )}
            </div>
          </div>`
        )}
      </div>
    <//>`;
  };

  function SlideMovers({ m }) {
    const Col = ({ title, items }) => html`<div class="s-card">
      <h5>${title}</h5>
      <div class="s-list">
        ${items.length
          ? items.map(
              (it, i) => html`<div class="s-li" key=${i} style=${{ gridTemplateColumns: '6.2cqw minmax(0,1fr) auto' }}>
                <span style=${{ background: GROUP_META[it.group].color, color: '#fff', fontWeight: 800, fontSize: '1.3cqw', borderRadius: '0.6cqw', padding: '0.3cqw 0', textAlign: 'center' }}>${it.groupLabel}</span>
                <span class="t" title=${it.question}>${it.question}</span>
                <${Delta} v=${it.delta} />
              </div>`
            )
          : html`<div class="s-muted">해당 문항 없음</div>`}
      </div>
    </div>`;
    return html`<${S} kicker="07 · 변화" title="전년 대비 크게 변한 문항">
      <div class="s-body" style=${{ gridTemplateColumns: '1fr 1fr' }}>
        <${Col} title="📈 상승 폭 TOP 5" items=${m.movers.up} />
        <${Col} title="📉 하락 문항" items=${m.movers.down} />
      </div>
    <//>`;
  }

  function SlideVoices({ m }) {
    const themes = m.themes.filter((t) => t.key !== 'thanks').slice(0, 5);
    const max = Math.max(1, ...themes.map((t) => t.count));
    const quotes = themes
      .slice(0, 3)
      .map((t) => m.comments.filter((c) => c.themes.includes(t.key)).sort((a, b) => a.text.length - b.text.length).find((c) => c.text.length > 10))
      .filter(Boolean);
    return html`<${S} kicker="08 · 구성원의 목소리" title="서술형 의견 주요 주제" sub=${`총 ${m.comments.length}건의 건의사항`}>
      <div class="s-body" style=${{ gridTemplateColumns: '1fr 1.2fr' }}>
        <div class="s-card">
          <h5>주제별 의견 수</h5>
          <div class="s-list" style=${{ gap: '1.1cqw' }}>
            ${themes.map(
              (t) => html`<div key=${t.key}>
                <div style=${{ display: 'flex', justifyContent: 'space-between', fontSize: '1.7cqw', marginBottom: '0.5cqw', fontWeight: 600 }}><span>${t.label}</span><b class="num">${t.count}건</b></div>
                <div class="s-bar"><i style=${{ width: (t.count / max) * 100 + '%', background: 'linear-gradient(90deg,#1d4ed8,#059669)' }}></i></div>
              </div>`
            )}
          </div>
        </div>
        <div class="s-card" style=${{ display: 'grid', gap: '1cqw', alignContent: 'start' }}>
          <h5>대표 의견</h5>
          ${quotes.map((c, i) => html`<div class="s-quote" key=${i}>“${shortQ(c.text, 70)}” <span class="s-muted">— ${GROUP_META[c.group].label}</span></div>`)}
        </div>
      </div>
    <//>`;
  }

  function SlideInsights({ m }) {
    return html`<${S} kicker="09 · 종합 분석" title="핵심 분석 결과">
      <div class="s-body" style=${{ gridTemplateColumns: '1fr 1fr', alignContent: 'start' }}>
        ${m.insights.slice(0, 6).map(
          (x, i) => html`<div class="s-card" key=${i} style=${{ display: 'grid', gridTemplateColumns: '3.4cqw 1fr', gap: '1cqw', padding: '1.2cqw 1.5cqw' }}>
            <div style=${{ fontSize: '2.4cqw' }}>${x.icon}</div>
            <div><div style=${{ fontSize: '1.8cqw', fontWeight: 800, marginBottom: '0.3cqw', lineHeight: 1.3 }}>${x.title}</div><div class="s-text" style=${{ fontSize: '1.45cqw', lineHeight: 1.45 }}>${x.text}</div></div>
          </div>`
        )}
      </div>
    <//>`;
  }

  function SlideActions({ m }) {
    const plan = [
      { q: '1분기', p: '3~5월', t: '개선 계획 수립 및 공유' },
      { q: '2분기', p: '6~8월', t: '과제 실행 및 모니터링' },
      { q: '3분기', p: '9~11월', t: '중간 점검 및 보완' },
      { q: '4분기', p: '12~2월', t: '학교평가 및 환류' },
    ];
    return html`<${S} kicker="10 · 환류 계획" title=${`${Number(m.year) + 1}학년도 개선 과제`}>
      <div class="s-body" style=${{ gridTemplateRows: '1fr auto' }}>
        <div style=${{ display: 'grid', gridTemplateColumns: `repeat(${m.actions.length}, 1fr)`, gap: '1.4cqw' }}>
          ${m.actions.map(
            (a, i) => html`<div class="s-card" key=${i}>
              <div class="s-kicker" style=${{ marginBottom: '0.6cqw' }}>과제 ${i + 1}</div>
              <div style=${{ fontSize: '2.1cqw', fontWeight: 800, marginBottom: '0.8cqw', lineHeight: 1.3 }}>${a.title}</div>
              <div class="s-list">${a.details.map((d, j) => html`<div key=${j} class="s-text" style=${{ fontSize: '1.45cqw', lineHeight: 1.4 }}>• ${d}</div>`)}</div>
            </div>`
          )}
        </div>
        <div style=${{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1cqw' }}>
          ${plan.map(
            (p, i) => html`<div key=${i} class="s-card" style=${{ padding: '1cqw 1.4cqw', borderTop: `0.5cqw solid ${['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'][i]}` }}>
              <div style=${{ fontWeight: 800, fontSize: '1.8cqw' }}>${p.q} <span class="s-muted">${p.p}</span></div>
              <div class="s-text" style=${{ fontSize: '1.55cqw' }}>${p.t}</div>
            </div>`
          )}
        </div>
      </div>
    <//>`;
  }

  function SlideEnd({ m }) {
    return html`<div class="slide-inner" style=${{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      <img src="assets/logo.png" alt=${m.school + ' 로고'} style=${{ height: '15cqw', width: 'auto', marginBottom: '0.6cqw' }} />
      <div style=${{ fontSize: '4.2cqw', fontWeight: 800, color: '#1d4ed8', letterSpacing: '-0.02em', lineHeight: 1.2 }}>${m.school}</div>
      <div style=${{ fontSize: '6cqw', fontWeight: 800, letterSpacing: '-0.04em', color: '#0b1324' }}>감사합니다</div>
      <div class="s-sub">함께 만들어 가는 더 나은 학교</div>
    </div>`;
  }

  const SLIDES = [
    { key: 'cover', C: SlideCover },
    { key: 'participants', C: SlideParticipants },
    { key: 'overall', C: SlideOverall2 },
    { key: 'trend', C: SlideTrend },
    { key: 'heat', C: SlideHeat },
    { key: 'top', C: (p) => html`<${SlideItems} ...${p} kind="top" />` },
    { key: 'bottom', C: (p) => html`<${SlideItems} ...${p} kind="bottom" />` },
    { key: 'movers', C: SlideMovers },
    { key: 'voices', C: SlideVoices },
    { key: 'insights', C: SlideInsights },
    { key: 'actions', C: SlideActions },
    { key: 'end', C: SlideEnd },
  ];

  function Presentation({ m, onExit }) {
    const [i, setI] = useState(0);
    const n = SLIDES.length;
    const go = useCallback((d) => setI((x) => Math.max(0, Math.min(n - 1, x + d))), [n]);
    useEffect(() => {
      const onKey = (e) => {
        if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(1); }
        else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1); }
        else if (e.key === 'Home') setI(0);
        else if (e.key === 'End') setI(n - 1);
        else if (e.key === 'Escape' && !document.fullscreenElement) onExit();
        else if (e.key === 'f' || e.key === 'F') toggleFs();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [go, onExit]);
    const toggleFs = () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    const exit = () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      onExit();
    };
    // 터치 스와이프
    const touch = useRef(null);
    const Cur = SLIDES[i].C;
    return html`<div class="present"
        onTouchStart=${(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd=${(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }}>
      <div class="present-top">
        <span>${m.school} · ${m.year}학년도 ${m.semester} 학교평가</span>
        <div style=${{ display: 'flex', gap: 8 }}>
          <button class="btn" onClick=${toggleFs}>전체 화면 (F)</button>
          <button class="btn" onClick=${exit}>${I.close}<span>닫기</span></button>
        </div>
      </div>
      <div class="stage" onClick=${(e) => { if (e.target.classList.contains('stage')) go(1); }}>
        <div class="slide" key=${i}><${Cur} m=${m} /></div>
      </div>
      <div class="present-bottom">
        <button class="nav-btn" onClick=${() => go(-1)} disabled=${i === 0} aria-label="이전">${I.left}</button>
        <span class="slide-count num">${i + 1} / ${n}</span>
        <div class="progress"><i style=${{ width: ((i + 1) / n) * 100 + '%' }}></i></div>
        <div class="thumbs">${SLIDES.map((s, j) => html`<button key=${s.key} class=${j === i ? 'on' : ''} onClick=${() => setI(j)} aria-label=${`${j + 1}번 슬라이드`}></button>`)}</div>
        <button class="nav-btn" onClick=${() => go(1)} disabled=${i === n - 1} aria-label="다음">${I.right}</button>
      </div>
    </div>`;
  }

  /* =========================================================
     데이터 관리
     ========================================================= */
  function DataModal({ data, isCustom, onApply, onReset, onClose }) {
    const [files, setFiles] = useState([]);
    const [over, setOver] = useState(false);
    const [school, setSchool] = useState(data.schoolName);
    const [status, setStatus] = useState(null);
    const inputRef = useRef(null);
    const pick = (list) => setFiles([...list].filter((f) => /\.xlsx?$/i.test(f.name)));
    const apply = async () => {
      try {
        if (!files.length) {
          onApply({ ...data, schoolName: school });
          return;
        }
        setStatus({ kind: '', text: '엑셀 파일을 분석하는 중…' });
        const d = await parseFiles(files, school);
        const summary = Object.values(d.groups).map((g) => `${g.label} ${g.respondents}명`).join(', ');
        setStatus({ kind: 'ok', text: `${d.academicYear}학년도 데이터를 불러왔습니다 (${summary}).` });
        setTimeout(() => onApply(d), 600);
      } catch (e) {
        console.error(e);
        setStatus({ kind: 'err', text: '분석 실패: ' + e.message });
      }
    };
    const download = () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `학교평가_${data.academicYear}_데이터.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    return html`<div class="overlay" onClick=${(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal">
        <div style=${{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>데이터 관리</h3>
          <button class="nav-btn" style=${{ background: 'var(--surface-2)', color: 'var(--ink)' }} onClick=${onClose} aria-label="닫기">${I.close}</button>
        </div>
        <div class="note">
          현재 데이터: <b>${data.academicYear}학년도 ${data.semester}</b> ${isCustom ? '(업로드한 데이터)' : '(기본 데이터)'}<br />
          ${data.sourceFiles ? '원본: ' + data.sourceFiles.join(', ') : ''}
        </div>
        <label class="field">학교명<input value=${school} onInput=${(e) => setSchool(e.target.value)} /></label>
        <div class=${'drop ' + (over ? 'over' : '')}
          onClick=${() => inputRef.current.click()}
          onDragOver=${(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave=${() => setOver(false)}
          onDrop=${(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files); }}>
          <strong>${files.length ? files.map((f) => f.name).join(', ') : '엑셀 파일을 끌어다 놓거나 클릭해 선택'}</strong>
          「학교평가 결과 통계.xlsx」(필수)와 「학교평가 응답 결과.xlsx」(선택)를 함께 올릴 수 있습니다.
          <input ref=${inputRef} type="file" accept=".xlsx,.xls" multiple hidden onChange=${(e) => pick(e.target.files)} />
        </div>
        <div class="note" style=${{ fontSize: 12 }}>
          통계 파일에는 <b>학생/학부모/교원/직원 결과 분석</b> 시트와 <b>연도별 결과 추이</b> 시트가 필요합니다. 업로드한 데이터는 이 브라우저에만 저장됩니다.
        </div>
        ${status && html`<div class=${'note ' + status.kind}>${status.text}</div>`}
        <div class="modal-actions">
          <div style=${{ display: 'flex', gap: 8 }}>
            <button class="btn btn-ghost" onClick=${download}>JSON 내보내기</button>
            ${isCustom && html`<button class="btn btn-danger" onClick=${onReset}>기본 데이터로 복원</button>`}
          </div>
          <button class="btn btn-primary" onClick=${apply}>${files.length ? '분석하고 적용' : '저장'}</button>
        </div>
      </div>
    </div>`;
  }

  /* =========================================================
     앱
     ========================================================= */
  const TABS = [
    { key: 'overview', label: '개요' },
    { key: 'domains', label: '영역별 분석' },
    { key: 'items', label: '문항별 분석' },
    { key: 'trend', label: '연도별 추이' },
    { key: 'comments', label: '서술형 의견' },
  ];

  function App() {
    const [stored, setStored] = useState(() => loadStored());
    const data = stored || window.DEFAULT_DATA;
    const m = useMemo(() => buildModel(data), [data]);
    const [tab, setTab] = useState(() => (TABS.find((t) => '#' + t.key === location.hash) ? location.hash.slice(1) : 'overview'));
    const [present, setPresent] = useState(location.hash === '#present');
    const [modal, setModal] = useState(false);

    useEffect(() => {
      history.replaceState(null, '', present ? '#present' : '#' + tab);
      document.title = `${m.year} 학교평가 분석 대시보드 - ${m.school}`;
    }, [tab, present, m.year, m.school]);
    useEffect(() => { window.scrollTo({ top: 0 }); }, [tab]);
    useEffect(() => {
      const onHash = () => {
        const h = location.hash.slice(1);
        if (h === 'present') setPresent(true);
        else if (TABS.find((t) => t.key === h)) { setPresent(false); setTab(h); }
      };
      window.addEventListener('hashchange', onHash);
      return () => window.removeEventListener('hashchange', onHash);
    }, []);

    const View = { overview: Overview, domains: Domains, items: Items, trend: Trend, comments: Comments }[tab];

    return html`<${Fragment}>
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand">
            <img class="brand-logo" src="assets/logo.png" alt=${m.school + ' 로고'} />
            <div class="brand-text"><strong>${m.year} 학교평가 분석</strong><span>${m.school} · ${m.semester}</span></div>
          </div>
          <nav class="tabs">
            ${TABS.map((t) => html`<button key=${t.key} class=${'tab ' + (tab === t.key ? 'active' : '')} onClick=${() => setTab(t.key)}>${t.label}</button>`)}
          </nav>
          <div class="top-actions">
            <button class="btn btn-ghost" onClick=${() => setModal(true)} title="엑셀 업로드">${I.upload}<span>데이터</span></button>
            <button class="btn btn-ghost" onClick=${() => window.print()} title="인쇄 / PDF 저장">${I.print}<span>인쇄</span></button>
            <button class="btn btn-primary" onClick=${() => setPresent(true)}>${I.play}<span>발표 모드</span></button>
          </div>
        </div>
      </header>
      <main class="page"><${View} m=${m} onPresent=${() => setPresent(true)} /></main>
      <footer class="footer">${m.school} · ${m.year}학년도 ${m.semester} 학교평가 결과 · 점수는 5점 만점 (매우 그렇다 5 ~ 전혀 그렇지 않다 1)</footer>
      ${present && html`<${Presentation} m=${m} onExit=${() => setPresent(false)} />`}
      ${modal &&
      html`<${DataModal}
        data=${data}
        isCustom=${!!stored}
        onClose=${() => setModal(false)}
        onApply=${(d) => { saveStored(d); setStored(d); setModal(false); }}
        onReset=${() => { saveStored(null); setStored(null); setModal(false); }}
      />`}
    <//>`;
  }

  ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);
})();
