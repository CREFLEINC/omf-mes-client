import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const template = readFileSync(
  path.resolve(import.meta.dirname, '../../deploy/nginx/default.conf.template'),
  'utf8',
);
const layoutDraft = readFileSync(
  path.resolve(import.meta.dirname, '../../apps/web/src/screens/warehouse-layout/layout-draft.ts'),
  'utf8',
);

function parseNginxSize(value) {
  const [, amount, unit = ''] = value?.match(/^(\d+)([kKmM]?)$/) ?? [];

  assert.ok(amount, `nginx 크기 표기가 아니다: ${value}`);

  const multiplier = { k: 1024, m: 1024 * 1024, '': 1 }[unit.toLowerCase()];

  return Number(amount) * multiplier;
}

test('관리웹 nginx 는 화면이 통과시키는 첨부를 API 까지 흘려보낸다', () => {
  const declared = template.match(/client_max_body_size\s+(\S+);/)?.[1];

  assert.ok(declared, 'client_max_body_size 가 없으면 nginx 기본값 1MB 가 걸린다');

  const screenLimit = layoutDraft.match(/DRAWING_MAX_BYTES = (\d+) \* 1024 \* 1024/)?.[1];

  assert.ok(screenLimit, 'W-CO-08(창고 적재 위치 배치도) 의 도면 상한을 읽지 못했다');

  assert.ok(
    parseNginxSize(declared) >= Number(screenLimit) * 1024 * 1024,
    `nginx 상한(${declared}) 이 화면 상한(${screenLimit}MB) 보다 좁다 — 화면을 통과한 첨부가 배포 환경에서만 413 으로 막힌다`,
  );
});

test('관리웹 nginx 상한은 API 앞단과 같은 자리에 선다', () => {
  const declared = template.match(/client_max_body_size\s+(\S+);/)?.[1];

  assert.equal(parseNginxSize(declared), 12 * 1024 * 1024);
});

test('관리웹 nginx 는 압축을 켠 채로 API 의 ETag 를 잃지 않는다', () => {
  assert.match(template, /^\s*gzip on;/m);

  const api = template.match(/location \/api\/ \{[\s\S]*?\n {4}\}/)?.[0] ?? '';

  assert.match(
    template,
    /map \$upstream_http_etag \$api_etag \{[^}]*"\\"\$upstream_http_etag\\"";/,
    '따옴표 없는 ETag 는 nginx 가 압축할 때 지운다 — 화면이 If-Match 를 못 보내 저장이 400 이 된다',
  );
  assert.match(api, /proxy_hide_header ETag;/);
  assert.match(api, /add_header ETag \$api_etag always;/);
});
