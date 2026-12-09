// 엑셀 파일 -> assets/data.js (기본 데이터) 생성
//   npm run build:data                      (폴더의 *결과 통계*.xlsx, *응답 결과*.xlsx 자동 탐색)
//   node scripts/build-data.mjs a.xlsx b.xlsx
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as XLSX from 'xlsx';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// parser.js 는 브라우저용 UMD 스크립트이므로 샌드박스에서 실행해 가져옵니다
const sandbox = { self: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets', 'parser.js'), 'utf8'), sandbox);
const Parser = sandbox.self.SchoolEvalParser;

let files = process.argv.slice(2);
if (!files.length) {
  files = fs.readdirSync(root).filter((f) => f.endsWith('.xlsx') && !f.startsWith('~$'));
  files.sort((a, b) => (a.includes('통계') ? -1 : 1) - (b.includes('통계') ? -1 : 1));
}
if (!files.length) {
  console.error('엑셀 파일이 없습니다.');
  process.exit(1);
}

const workbooks = files.map((f) => {
  const wb = XLSX.read(fs.readFileSync(path.resolve(root, f)), { type: 'buffer' });
  const sheets = {};
  wb.SheetNames.forEach((n) => (sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null })));
  return { sheetNames: wb.SheetNames, sheets };
});

const data = Parser.parseWorkbooks(workbooks);
data.sourceFiles = files.map((f) => path.basename(f));
const out = path.join(root, 'assets', 'data.js');
fs.writeFileSync(out, `/* 자동 생성 파일: npm run build:data */\nwindow.DEFAULT_DATA = ${JSON.stringify(data, null, 1)};\n`);

for (const g of Object.values(data.groups)) {
  console.log(`${g.label}: ${g.respondents}명 (${g.responseRate}%) 평균 ${g.average} / 전년 ${g.prevAverage} (${g.prevRespondents}명), 문항 ${g.items.length}, 의견 ${g.comments.length}`);
}
console.log('추이:', data.trend.map((t) => t.year).join(', '), '→', path.relative(root, out));
