/*
 * 학교평가 엑셀 파서 (브라우저·Node 공용)
 *
 *  - 「학교평가 결과 통계.xlsx」 : 학생/학부모/교원/직원 결과 분석 시트 + 연도별 결과 추이 시트
 *  - 「학교평가 응답 결과.xlsx」 (선택) : 문항 원문 보정용 (통계 파일의 문항 셀이 깨진 경우)
 *
 *  사용법: SchoolEvalParser.parseWorkbooks([{ sheetNames, sheets: { name: rows[][] } }, ...])
 *  rows 는 XLSX.utils.sheet_to_json(ws, { header: 1, defval: null }) 결과입니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SchoolEvalParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GROUPS = [
    { key: 'student', label: '학생' },
    { key: 'parent', label: '학부모' },
    { key: 'teacher', label: '교원' },
    { key: 'staff', label: '직원' },
  ];

  const ROMAN = { I: 'Ⅰ', II: 'Ⅱ', III: 'Ⅲ', IV: 'Ⅳ', V: 'Ⅴ' };

  const groupOfSheet = (name) => {
    const n = String(name);
    if (n.includes('학부모')) return 'parent';
    if (n.includes('학생')) return 'student';
    if (n.includes('교원') || n.includes('교사')) return 'teacher';
    if (n.includes('직원')) return 'staff';
    return null;
  };

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const round = (v, d = 2) => (isNum(v) ? Math.round(v * 10 ** d + Number.EPSILON) / 10 ** d : null);
  const mean = (arr) => {
    const a = arr.filter(isNum);
    return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  };
  const clean = (s) => String(s).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();

  // "Ⅰ.\n협력적\n학교 자치문화" -> { code: 'Ⅰ', name: '협력적 학교 자치문화' }
  const splitCode = (raw) => {
    const s = clean(raw);
    const m = s.match(/^([IVXⅠⅡⅢⅣⅤ]+(?:-\d+)?)\.?\s*(.*)$/);
    if (!m) return { code: '', name: s };
    let code = m[1].replace(/^[IVX]+/, (r) => ROMAN[r] || r);
    return { code, name: m[2].trim() };
  };

  // 문항 원문 -> { question, examples }
  const splitQuestion = (raw) => {
    const lines = String(raw).split(/\n/).map((l) => l.trim()).filter(Boolean);
    const first = (lines.shift() || '').replace(/^\d+\.\s*/, '');
    const examples = lines.map((l) => l.replace(/^[-–·•]\s*/, '')).join(' ').trim();
    return { question: first, examples };
  };

  const looksLikeQuestion = (s) => typeof s === 'string' && /[가-힣]{4,}/.test(s) && s.replace(/\s/g, '').length >= 10;

  const parseCountText = (v) => {
    if (isNum(v)) return v;
    const m = String(v || '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  };

  /* ---------------- 결과 분석 시트 ---------------- */
  function parseResultSheet(rows, key) {
    const label = GROUPS.find((g) => g.key === key).label;
    const head = rows[0] || [];
    const out = {
      key,
      label,
      respondents: isNum(head[10]) ? head[10] : null,
      responseRate: isNum(head[14]) ? round(head[14], 1) : null,
      prevRespondents: null,
      average: null,
      prevAverage: null,
      items: [],
      domains: [],
      subdomains: [],
      comments: [],
    };

    let domain = null;
    let sub = null;
    const domainOfficial = {}; // code -> { cur, prev }
    let inComments = false;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const label4 = r[4] == null ? '' : String(r[4]).trim();

      if (inComments) {
        const text = r[3] != null ? String(r[3]).trim() : '';
        if (text && !/^(해당\s*사항\s*없음|없음|없습니다\.?|-|x|X)$/.test(text)) out.comments.push(text);
        continue;
      }
      if (r.some((c) => typeof c === 'string' && c.includes('[자유서술식]'))) {
        inComments = true;
        continue;
      }
      if (label4 === '총 평균') {
        out.average = round(r[10], 3);
        out.prevAverage = round(r[12], 3);
        out.prevRespondents = parseCountText(r[13]);
        if (out.respondents == null) out.respondents = parseCountText(r[11]);
        continue;
      }
      if (label4 !== '응답인원') continue;

      if (r[0]) {
        domain = splitCode(r[0]);
        domainOfficial[domain.code] = {
          cur: isNum(r[11]) ? r[11] : null,
          prev: isNum(r[13]) ? r[13] : null,
        };
      }
      if (r[1]) sub = splitCode(r[1]);
      if (!isNum(r[10])) continue;

      const no = isNum(r[2]) ? r[2] : out.items.length + 1;
      const q = looksLikeQuestion(r[3]) ? splitQuestion(r[3]) : { question: '', examples: '' };
      const dist = [5, 6, 7, 8, 9].map((c) => (isNum(r[c]) ? r[c] : 0));
      out.items.push({
        no,
        domainCode: domain ? domain.code : '',
        domain: domain ? domain.name : '',
        subCode: sub ? sub.code : '',
        sub: sub ? sub.name : '',
        question: q.question,
        examples: q.examples,
        dist, // [매우 그렇다, 그렇다, 보통이다, 그렇지 않다, 전혀 그렇지 않다]
        score: round(r[10], 3),
        prevScore: isNum(r[12]) ? round(r[12], 3) : null,
      });
    }

    // 총 평균이 없으면 문항 평균으로
    if (out.average == null) out.average = round(mean(out.items.map((x) => x.score)), 3);
    if (out.prevAverage == null) out.prevAverage = round(mean(out.items.map((x) => x.prevScore)), 3);

    // 영역 / 세부영역 집계
    const agg = (keyFn, nameFn) => {
      const map = new Map();
      out.items.forEach((it) => {
        const k = keyFn(it);
        if (!map.has(k)) map.set(k, { code: k, name: nameFn(it), domainCode: it.domainCode, items: [] });
        map.get(k).items.push(it);
      });
      return [...map.values()].map((g) => ({
        code: g.code,
        name: g.name,
        domainCode: g.domainCode,
        count: g.items.length,
        score: round(mean(g.items.map((x) => x.score)), 3),
        prevScore: round(mean(g.items.map((x) => x.prevScore)), 3),
      }));
    };
    out.subdomains = agg((x) => x.subCode || x.sub, (x) => x.sub);
    out.domains = agg((x) => x.domainCode || x.domain, (x) => x.domain).map((d) => {
      const off = domainOfficial[d.code] || {};
      return {
        ...d,
        score: off.cur != null ? round(off.cur, 3) : d.score,
        prevScore: off.prev != null ? round(off.prev, 3) : d.prevScore,
      };
    });
    return out;
  }

  /* ---------------- 연도별 결과 추이 ---------------- */
  function parseTrendSheet(rows) {
    let header = null;
    const cols = {};
    const result = [];
    for (const r of rows) {
      if (!r) continue;
      if (!header) {
        const idx = {};
        r.forEach((c, j) => {
          const k = c != null ? groupOfSheet(c) : null;
          if (k) idx[k] = j;
        });
        if (Object.keys(idx).length >= 2) {
          header = r;
          Object.assign(cols, idx);
        }
        continue;
      }
      const m = String(r[0] ?? '').match(/(\d{4})/);
      if (!m) continue;
      const row = { year: m[1] };
      GROUPS.forEach((g) => (row[g.key] = cols[g.key] != null && isNum(r[cols[g.key]]) ? r[cols[g.key]] : null));
      result.push(row);
    }
    return result.sort((a, b) => a.year - b.year);
  }

  /* ---------------- 응답 결과 파일 (문항 원문) ---------------- */
  function parseQuestionHeaders(rows) {
    const map = {};
    (rows[0] || []).forEach((c) => {
      if (typeof c !== 'string') return;
      const m = c.match(/^(\d+)\.\s*/);
      if (!m || c.includes('[자유서술식]')) return;
      map[parseInt(m[1], 10)] = splitQuestion(c);
    });
    return map;
  }

  /* ---------------- 메인 ---------------- */
  function parseWorkbooks(workbooks, opts = {}) {
    const data = {
      schoolName: opts.schoolName || '원묵고등학교',
      academicYear: null,
      prevYear: null,
      semester: '2학기',
      generatedAt: new Date().toISOString(),
      groups: {},
      trend: [],
    };
    const questionFallback = {};

    for (const wb of workbooks) {
      for (const name of wb.sheetNames) {
        const rows = wb.sheets[name] || [];
        const title = String((rows[0] || [])[0] || '');
        if (name.includes('추이')) {
          data.trend = parseTrendSheet(rows);
          continue;
        }
        const key = groupOfSheet(name);
        if (!key) continue;
        if (name.includes('결과 분석') || title.includes('결과 분석')) {
          data.groups[key] = parseResultSheet(rows, key);
          const y = title.match(/(\d{4})학년도\s*(\d학기)?/);
          if (y) {
            data.academicYear = y[1];
            if (y[2]) data.semester = y[2];
          }
          const py = String((rows[1] || [])[12] || '').match(/(\d{4})/);
          if (py) data.prevYear = py[1];
        } else if (name.includes('응답')) {
          questionFallback[key] = parseQuestionHeaders(rows);
        }
      }
    }

    // 깨진 문항 원문 보정: 같은 그룹 응답 파일 -> 다른 그룹의 동일 번호 문항은 사용하지 않음
    Object.values(data.groups).forEach((g) => {
      const fb = questionFallback[g.key] || {};
      g.items.forEach((it) => {
        if (!it.question && fb[it.no]) Object.assign(it, { question: fb[it.no].question, examples: fb[it.no].examples });
        if (!it.question) it.question = `${it.sub} 문항 ${it.no}`;
      });
    });

    if (!data.academicYear) data.academicYear = String(new Date().getFullYear());
    if (!data.prevYear) data.prevYear = String(Number(data.academicYear) - 1);

    // 추이 시트에 올해 값이 없으면 결과 시트로 채움
    if (!data.trend.find((t) => t.year === data.academicYear) && Object.keys(data.groups).length) {
      const row = { year: data.academicYear };
      GROUPS.forEach((g) => (row[g.key] = data.groups[g.key] ? round(data.groups[g.key].average, 2) : null));
      data.trend.push(row);
    }
    if (!Object.keys(data.groups).length) throw new Error('결과 분석 시트(학생/학부모/교원/직원)를 찾지 못했습니다.');
    return data;
  }

  return { GROUPS, parseWorkbooks, parseResultSheet, parseTrendSheet, round, mean };
});
