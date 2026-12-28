import { readFileSync, readdirSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const firstScreenFiles = (manifest, { entry, alsoLoaded = [] }) => {
  const visited = new Set();
  const files = new Set();
  const visit = (key) => {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    if (chunk === undefined) throw new Error(`빌드 결과에 ${key} 항목이 없습니다.`);
    files.add(chunk.file);
    (chunk.imports ?? []).forEach(visit);
  };

  visit(entry);
  for (const name of alsoLoaded) {
    const key = Object.keys(manifest).find(
      (each) => manifest[each].name === name || manifest[each].src?.endsWith(name),
    );
    if (key === undefined) throw new Error(`빌드 결과에 ${name} 항목이 없습니다.`);
    visit(key);
  }
  return [...files].filter((file) => file.endsWith('.js'));
};

export const overBudget = (rows) => rows.filter((row) => row.bytes > row.limit);

const kb = (bytes) => `${Math.round(bytes / 1000).toLocaleString('ko-KR')}kB`;

export const reportOf = (rows) =>
  [
    '| 항목 | 크기 | gzip | 상한 | 결과 |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      (row) =>
        `| ${row.label} | ${kb(row.bytes)} | ${kb(row.gzip)} | ${kb(row.limit)} | ${row.bytes > row.limit ? '초과' : '통과'} |`,
    ),
  ].join('\n');

const measure = (dist, files) =>
  files.reduce(
    (sum, file) => {
      const content = readFileSync(path.join(dist, file));
      return {
        bytes: sum.bytes + content.length,
        gzip: sum.gzip + gzipSync(content, { level: 5 }).length,
      };
    },
    { bytes: 0, gzip: 0 },
  );

const rowsOf = (budgets) =>
  budgets.flatMap((budget) => {
    const manifest = JSON.parse(
      readFileSync(path.join(budget.dist, '.vite/manifest.json'), 'utf8'),
    );
    const css = readdirSync(path.join(budget.dist, 'assets'))
      .filter((file) => file.endsWith('.css'))
      .map((file) => `assets/${file}`);
    return [
      {
        label: `${budget.label} 첫 화면 JS`,
        limit: budget.firstScreenJsLimit,
        ...measure(budget.dist, firstScreenFiles(manifest, budget)),
      },
      { label: `${budget.label} CSS`, limit: budget.cssLimit, ...measure(budget.dist, css) },
    ];
  });

const main = () => {
  const budgets = JSON.parse(
    readFileSync(new URL('./bundle-budget.json', import.meta.url), 'utf8'),
  );
  const rows = rowsOf(budgets);
  const report = `## 번들 크기\n\n${reportOf(rows)}\n`;
  process.stdout.write(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (overBudget(rows).length > 0) {
    process.stderr.write(
      '번들이 상한을 넘었습니다. 줄일 수 없으면 tools/ci/bundle-budget.json 의 상한을 올리고 이유를 PR 에 적으세요.\n',
    );
    process.exitCode = 1;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
