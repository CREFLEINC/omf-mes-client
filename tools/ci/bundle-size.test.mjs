import assert from 'node:assert/strict';
import test from 'node:test';

import { firstScreenFiles, overBudget, reportOf } from './bundle-size.mjs';

const manifest = {
  'index.html': { file: 'a/index.js', imports: ['_shared.js'], dynamicImports: ['_start.js'] },
  '_shared.js': { file: 'a/shared.js', name: 'shared' },
  '_start.js': {
    file: 'a/start.js',
    name: 'start',
    imports: ['_shared.js'],
    dynamicImports: ['s'],
  },
  s: { file: 'a/screen.js', name: 'screen' },
  '../ko/index.ts': { file: 'a/ko.js', name: 'index', src: '../ko/index.ts' },
};

test('첫 화면은 정적으로 이어진 파일과 지정한 파일만 한 번씩 센다', () => {
  assert.deepEqual(
    firstScreenFiles(manifest, {
      entry: 'index.html',
      alsoLoaded: ['start', 'ko/index.ts'],
    }).sort(),
    ['a/index.js', 'a/ko.js', 'a/shared.js', 'a/start.js'],
  );
});

test('지정한 파일이 빌드 결과에 없으면 통과시키지 않는다', () => {
  assert.throws(() => firstScreenFiles(manifest, { entry: 'index.html', alsoLoaded: ['none'] }));
  assert.throws(() => firstScreenFiles(manifest, { entry: 'none.html' }));
});

test('상한을 넘은 항목만 초과로 본다', () => {
  const rows = [
    { label: '같음', bytes: 1000, gzip: 500, limit: 1000 },
    { label: '넘음', bytes: 1001, gzip: 500, limit: 1000 },
  ];
  assert.deepEqual(
    overBudget(rows).map((row) => row.label),
    ['넘음'],
  );
  assert.match(reportOf(rows), /넘음 .* 초과/);
});
