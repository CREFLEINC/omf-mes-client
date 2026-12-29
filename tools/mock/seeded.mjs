
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import { toPng } from './label-canvas.mjs';
import { renderLocationLabel, renderLotLabel } from './label-layout.mjs';
import { renderLocationTspl, renderLotTspl } from './label-tspl.mjs';
import { networkInterfaces } from 'node:os';

import { writeMergedSpec } from '../merge-spec.mjs';
import { resolveSpecPaths } from './resolve-spec.mjs';
import { createSeed, dayOf } from './seed.mjs';

const PORT = Number(process.env.MOCK_PORT ?? 4010);
const HOST = process.env.MOCK_HOST ?? '0.0.0.0';
const FALLBACK_PORT = PORT + 1;

const lanAddresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((entry) => entry !== undefined && entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address);

const state = createSeed();
let nextId = 900001;
const newId = () => (nextId += 1);

const warehouseVersions = new Map(state.warehouses.map((row) => [row.warehouseId, 1]));
const locationVersions = new Map(state.locations.map((row) => [row.locationId, 1]));
const goodsIssueVersions = new Map(state.goodsIssues.map((row) => [row.goodsIssueId, 1]));
const lotVersions = new Map(state.lots.map((row) => [row.lotId, 1]));
const shipmentRequestVersions = new Map(
  state.shipmentRequests.map((row) => [row.shipmentRequestId, 1]),
);
const idempotentResults = new Map();

const resourceEtag = (kind, id, versions) =>
  `\"${kind}-${String(id)}-v${String(versions.get(id) ?? 1)}\"`;

const conflict = () => ({
  status: 409,
  created: {
    conflictCause: 'user',
    message: '다른 변경이 먼저 반영되었습니다. 최신 정보를 다시 불러오세요.',
  },
});

const fieldError = (field, code, message) => ({
  status: 400,
  created: { errors: [{ scope: 'field', field, code, message }] },
});

const matchesEtag = (headers, expected) => headers['if-match'] === expected;
const bumpVersion = (versions, id) => versions.set(id, (versions.get(id) ?? 1) + 1);

const idempotent = (scope, headers, execute) => {
  const key = headers['idempotency-key'];
  if (key === undefined || key.trim() === '') {
    return {
      status: 400,
      created: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Idempotency-Key가 필요합니다.' },
    };
  }

  const scopedKey = `${scope}:${key}`;
  const remembered = idempotentResults.get(scopedKey);
  if (remembered !== undefined) return structuredClone(remembered);

  const result = execute();
  if (result !== null && Number(result.status ?? 200) < 400) {
    idempotentResults.set(scopedKey, structuredClone(result));
  }

  return result;
};

const editableResponse = (resource, field) => ({
  [field]: resource,
  editability: {
    codeEditable: false,
    reason: 'REFERENCED',
    referenceCount: 1,
  },
});

const page = (items, query) => {
  const size = Number(query.get('size') ?? 20);
  const asked = Number(query.get('page') ?? 1);
  const at = Number.isFinite(asked) && asked >= 1 ? asked : 1;
  const from = (at - 1) * size;

  return {
    items: items.slice(from, from + size),
    page: {
      page: at,
      size,
      total: items.length,
      totalElements: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / size)),
    },
  };
};

const num = (query, key) => (query.has(key) ? Number(query.get(key)) : null);
const bool = (query, key) => (query.has(key) ? query.get(key) === 'true' : null);

const keep = (rows, checks) => rows.filter((row) => checks.every((check) => check(row)));

const byNum = (query, key, field) => {
  const value = num(query, key);
  return (row) => value === null || row[field] === value;
};

const byText = (query, key, field) => {
  const value = query.get(key);
  return (row) => value === null || value === '' || row[field] === value;
};

const contains = (query, key, field) => {
  const value = query.get(key);
  const needle = value?.toUpperCase();
  return (row) =>
    needle === undefined ||
    needle === '' ||
    String(row[field] ?? '')
      .toUpperCase()
      .includes(needle);
};

const withProgress = (lot) => ({ ...lot, progress: lot.progress ?? undefined });
const withoutProgress = ({ progress: _progress, ...lot }) => lot;

const routes = [];
const on = (method, pattern, handle) => {
  const keys = [];
  const source = pattern
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{([a-zA-Z]+)\}/g, (_, key) => {
      keys.push(key);
      return key.endsWith('Id') ? '(\\d+)' : '([^/:]+)';
    });
  routes.push({ method, matcher: new RegExp(`^${source}$`), keys, handle });
};

const INTEGRATION_INTERFACES = [
  ['IF-GR-SEND', 'OUTBOUND', 'GR'],
  ['IF-WO-CLOSE-SEND', 'OUTBOUND', 'WO'],
  ['IF-SHIPMENT-PGI-SEND', 'OUTBOUND', 'PGI'],
  ['IF-ERP-ITEM-RECV', 'INBOUND', 'ITEM'],
  ['IF-ERP-PO-RECV', 'INBOUND', 'PO'],
  ['IF-ERP-SO-RECV', 'INBOUND', 'SO'],
  ['IF-ERP-BP-RECV', 'INBOUND', 'BP'],
  ['IF-ERP-PRODORD-RECV', 'INBOUND', 'PRODORD'],
];
const INTEGRATION_ERRORS = [
  '연동 대상 시스템이 30초 동안 응답하지 않았습니다.',
  'ERP 품목 코드 미등록',
  '필수 항목 누락: 창고 코드',
  'ERP 전표 마감 기간',
];

const integrationMessages = (() => {
  const rows = [];
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  for (let index = 0; index < 96; index += 1) {
    const [interfaceCode, directionCode, prefix] =
      INTEGRATION_INTERFACES[index % INTEGRATION_INTERFACES.length];
    const createdMs = now - (index * 3 + 1) * hour - (index % 7) * 11 * 60 * 1000;
    const created = new Date(createdMs);
    const ymd = created.toISOString().slice(0, 10).replaceAll('-', '');
    const docNo = `${prefix}-${ymd}-${String(1000 + index).slice(1)}`;
    const roll = index % 20;
    const statusCode =
      roll < 14 ? 'DONE' : roll < 17 ? 'FAILED' : roll < 19 ? 'PENDING' : 'PROCESSING';
    const iso = (ms) => new Date(ms).toISOString();
    const retryCount =
      statusCode === 'FAILED' ? 1 + (index % 4) : statusCode === 'DONE' && index % 9 === 0 ? 1 : 0;
    rows.push({
      integrationMessageId: 70001 + index,
      messageKey: `${interfaceCode}:${docNo}`,
      interfaceCode,
      directionCode,
      targetTypeCode: prefix,
      targetId: 5000 + index,
      statusCode,
      retryCount,
      lastErrorMessage:
        statusCode === 'FAILED' ? INTEGRATION_ERRORS[index % INTEGRATION_ERRORS.length] : null,
      createdAt: iso(createdMs),
      availableAt:
        statusCode === 'FAILED' && index % 2 === 0
          ? iso(now + ((index % 5) + 1) * 10 * 60 * 1000)
          : iso(createdMs),
      sentAt: statusCode === 'PENDING' ? null : iso(createdMs + 60 * 1000),
      completedAt: statusCode === 'DONE' ? iso(createdMs + 2 * 60 * 1000) : null,
      lockedAt: statusCode === 'PROCESSING' ? iso(now - 5 * 60 * 1000) : null,
      lockedBy: statusCode === 'PROCESSING' ? 'sync-worker-01' : null,
    });
  }

  return rows;
})();

const integrationMatches = (row, query) => {
  const from = query.get('createdFrom');
  const to = query.get('createdTo');
  const at = Date.parse(row.createdAt);
  if (from !== null && at < Date.parse(from)) return false;
  if (to !== null && at > Date.parse(to)) return false;
  for (const key of ['statusCode', 'interfaceCode', 'directionCode', 'targetTypeCode']) {
    const value = query.get(key);
    if (value !== null && value !== '' && row[key] !== value) return false;
  }
  const retryMin = query.get('retryCountMin');
  if (retryMin !== null && retryMin !== '' && row.retryCount < Number(retryMin)) return false;

  return true;
};

on('GET', '/integration/messages', (_params, query) => {
  if (query.get('createdFrom') === null || query.get('createdTo') === null) {
    return fieldError('createdFrom', 'REQUIRED', '조회 기간을 정하세요.');
  }
  const rows = integrationMessages
    .filter((row) => integrationMatches(row, query))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return page(rows, query);
});

on('GET', '/integration/messages/{integrationMessageId}', (params) => {
  const row = integrationMessages.find(
    (entry) => entry.integrationMessageId === Number(params.integrationMessageId),
  );
  if (row === undefined)
    return { status: 404, created: { message: '연동 이력을 찾을 수 없습니다.' } };

  return { ...row, payload: { sample: true } };
});

const retryIntegration = (id) => {
  const row = integrationMessages.find((entry) => entry.integrationMessageId === id);
  if (row === undefined)
    return { status: 404, created: { message: '연동 이력을 찾을 수 없습니다.' } };
  if (row.lockedBy !== null) {
    return {
      status: 409,
      created: {
        conflictCause: 'workerLease',
        lockedAt: row.lockedAt,
        message: '처리 중인 건입니다.',
      },
    };
  }
  if (row.statusCode === 'DONE') {
    return {
      status: 400,
      created: {
        errors: [
          { scope: 'screen', code: 'NOT_RETRYABLE', message: '완료된 건은 다시 보낼 수 없습니다.' },
        ],
      },
    };
  }
  row.statusCode = 'PENDING';
  row.retryCount += 1;
  row.availableAt = new Date().toISOString();

  return row;
};

on('POST', '/integration/messages/{integrationMessageId}:retry', (params) =>
  retryIntegration(Number(params.integrationMessageId)),
);

on('POST', '/integration/messages:retry-batch', (_params, _query, body) => {
  const ids = Array.isArray(body?.integrationMessageIds) ? body.integrationMessageIds : [];
  const failed = [];
  let succeeded = 0;
  ids.forEach((id, index) => {
    const result = retryIntegration(Number(id));
    if (result !== null && typeof result === 'object' && 'status' in result) {
      failed.push({
        index,
        key: String(id),
        errors: result.created.errors ?? [
          { scope: 'screen', code: 'CONFLICT', message: result.created.message },
        ],
      });
    } else {
      succeeded += 1;
    }
  });

  return { succeeded, failed };
});

const erpSyncTables = (() => {
  const now = Date.now();
  const at = (hoursAgo) => new Date(now - hoursAgo * 3600_000).toISOString();
  const table = (interfaceCode, name, laneCode, extra = {}) => ({
    interfaceCode,
    name,
    laneCode,
    laneName: laneCode === 'MASTER' ? '기준정보' : '전표',
    running: false,
    requestedAt: null,
    lastStartedAt: at(1.02),
    lastFinishedAt: at(1),
    lastStatusCode: 'SUCCEEDED',
    lastReadCount: 24,
    lastAppliedCount: 24,
    lastFailedCount: 0,
    lastHeldCount: 0,
    lastErrorMessage: null,
    nextRunAt: at(-1),
    ...extra,
  });
  return [
    table('IF-ERP-ITEM-RECV', '품목', 'MASTER', {
      lastReadCount: 120,
      lastAppliedCount: 118,
      lastHeldCount: 2,
    }),
    table('IF-ERP-BP-RECV', '거래처', 'MASTER', { lastReadCount: 36, lastAppliedCount: 36 }),
    table('IF-ERP-BOM-RECV', 'BOM', 'MASTER', {
      lastStatusCode: 'FAILED',
      lastReadCount: 0,
      lastAppliedCount: 0,
      lastErrorMessage: 'ERP 응답 시간 초과(timeout 30s)',
    }),
    table('IF-ERP-CODE-RECV', '공통코드', 'MASTER', { lastReadCount: 8, lastAppliedCount: 8 }),
    table('IF-ERP-EMP-RECV', '사원', 'MASTER', {
      lastStartedAt: null,
      lastFinishedAt: null,
      lastStatusCode: null,
      lastReadCount: null,
      lastAppliedCount: null,
      lastFailedCount: null,
      lastHeldCount: null,
    }),
    table('IF-ERP-PO-RECV', '구매발주', 'ORDER', {
      lastReadCount: 52,
      lastAppliedCount: 49,
      lastFailedCount: 3,
    }),
    table('IF-ERP-SO-RECV', '수주', 'ORDER', { lastReadCount: 41, lastAppliedCount: 41 }),
    table('IF-ERP-WO-RECV', 'ERP W/O', 'ORDER', { lastReadCount: 17, lastAppliedCount: 17 }),
  ];
})();

on('GET', '/integration/erp-sync/tables', () => {
  const now = Date.now();
  for (const row of erpSyncTables) {
    if (row.requestedAt !== null && now - new Date(row.requestedAt).getTime() > 4000) {
      row.lastStartedAt = row.requestedAt;
      row.lastFinishedAt = new Date(now).toISOString();
      row.requestedAt = null;
      row.lastStatusCode = 'SUCCEEDED';
      row.lastReadCount = row.lastReadCount ?? 10;
      row.lastAppliedCount = row.lastReadCount;
      row.lastFailedCount = 0;
      row.lastHeldCount = 0;
      row.lastErrorMessage = null;
    }
  }
  return { enabled: true, items: erpSyncTables };
});

on('POST', '/integration/erp-sync/tables/{interfaceCode}:run', (params) => {
  const row = erpSyncTables.find((entry) => entry.interfaceCode === params.interfaceCode);
  if (row === undefined)
    return { status: 404, created: { message: '받는 표를 찾을 수 없습니다.' } };
  row.requestedAt = row.requestedAt ?? new Date().toISOString();
  return {
    status: 202,
    created: { interfaceCode: row.interfaceCode, requestedAt: row.requestedAt },
  };
});

const OUTBOUND_ITEM_SETTINGS = [
  [
    'PRODUCTION_RESULT',
    '생산 실적',
    'IF-WO-CLOSE-SEND',
    true,
    true,
    '작업지시 마감 직후 건별 송신',
  ],
  ['GOODS_RECEIPT', '입고', 'IF-GR-SEND', true, false, '수입검사 합격 직후 건별 송신'],
  ['SHIPMENT_PGI', '출하', 'IF-SHIPMENT-PGI-SEND', true, false, '출하 처리 완료 직후 건별 송신'],
  ['RETURN', '반품', null, false, false, null],
  [
    'OTHER_ISSUE',
    '자재 소모·기타출고',
    'IF-OTHER-ISSUE-SEND',
    true,
    false,
    'W/O 출고·백플러시 · 마감 채움 · 폐기 · 재고조정 감소 전기 때 건별 송신',
  ],
  ['STOCK_TRANSFER', '재고이동', 'IF-MAT-MOVE-SEND', true, false, '창고 간 이동 전기 때 건별 송신'],
];

(() => {
  const now = Date.now();
  const prefixOf = {
    'IF-WO-CLOSE-SEND': 'WO',
    'IF-GR-SEND': 'GR',
    'IF-SHIPMENT-PGI-SEND': 'PGI',
    'IF-OTHER-ISSUE-SEND': 'GI',
    'IF-MAT-MOVE-SEND': 'MV',
  };
  let id = 70501;
  for (const [, , interfaceCode] of OUTBOUND_ITEM_SETTINGS) {
    if (interfaceCode === null) continue;
    for (let index = 0; index < 6; index += 1) {
      const createdMs = now - (index * 47 + 5) * 60 * 1000;
      const ymd = new Date(createdMs).toISOString().slice(0, 10).replaceAll('-', '');
      const docNo = `${prefixOf[interfaceCode]}-${ymd}-${String(500 + index)}`;
      integrationMessages.push({
        integrationMessageId: id,
        messageKey: `${interfaceCode}:${docNo}`,
        interfaceCode,
        directionCode: 'OUTBOUND',
        targetTypeCode: prefixOf[interfaceCode],
        targetId: 9000 + id,
        statusCode: 'PENDING',
        retryCount: index % 3 === 0 ? 1 : 0,
        lastErrorMessage:
          index % 3 === 0 ? '연동 대상 시스템이 30초 동안 응답하지 않았습니다.' : null,
        createdAt: new Date(createdMs).toISOString(),
        availableAt: new Date(now + (index + 1) * 5 * 60 * 1000).toISOString(),
        sentAt: null,
        completedAt: null,
        lockedAt: null,
        lockedBy: null,
      });
      id += 1;
    }
  }
})();

on('GET', '/integration/outbound-item-settings', () => {
  const countOf = (interfaceCode, statusCode) =>
    interfaceCode === null
      ? 0
      : integrationMessages.filter(
          (row) => row.interfaceCode === interfaceCode && row.statusCode === statusCode,
        ).length;
  return {
    sendEnabled: true,
    items: OUTBOUND_ITEM_SETTINGS.map(
      (
        [outboundItemCode, outboundItemName, interfaceCode, enabled, locked, sendTimingNote],
        index,
      ) => ({
        outboundItemCode,
        outboundItemName,
        enabled,
        locked,
        lockReason: locked ? '생산 실적 송신은 필수입니다' : null,
        sendTimingNote,
        interfaceDefinitionId: interfaceCode === null ? null : 1001 + index,
        interfaceCode,
        pendingMessageCount: countOf(interfaceCode, 'PENDING'),
        failedMessageCount: countOf(interfaceCode, 'FAILED'),
      }),
    ),
  };
});

const APP_PERMISSIONS = [
  { code: 'M-01-01', name: '입하 등록', groupCode: '01' },
  { code: 'M-01-02', name: '자재LOT 번호 스캔·등록 (발번)', groupCode: '01' },
  { code: 'M-01-04', name: '자재 위치 확인', groupCode: '01' },
  { code: 'M-01-05', name: '적치·입고 완료', groupCode: '01' },
  { code: 'M-01-06', name: '입하 오류 등록', groupCode: '01' },
  { code: 'M-01-07', name: '임시 위치 적재', groupCode: '01' },
  { code: 'M-01-08', name: '자재 출고·피킹', groupCode: '01' },
  { code: 'M-01-09', name: '생산창고 입고·호퍼 잔량 입력', groupCode: '01' },
  { code: 'M-01-10', name: '재고이동·불량 반출', groupCode: '01' },
  { code: 'M-01-11', name: '실물 카운트', groupCode: '01' },
  { code: 'M-01-12', name: '재생재 등록', groupCode: '01' },
  { code: 'P-01-01', name: '자재LOT 등록·라벨 발행', groupCode: '01' },
  { code: 'P-01-02', name: '출고 QR 발행', groupCode: '01' },
  { code: 'W-01-01', name: 'IQC 수입검사·판정', groupCode: '01' },
  { code: 'W-01-03', name: '초과 입하 분리', groupCode: '01' },
  { code: 'W-01-05', name: '공급사 반품 처리', groupCode: '01' },
  { code: 'W-01-06', name: '폐기 요청·기타출고', groupCode: '01' },
  { code: 'W-01-07', name: '재고 현황·상태 조회(위치별 분포 포함)', groupCode: '01' },
  { code: 'W-01-09', name: '입하 예정 조회', groupCode: '01' },
  { code: 'W-01-10', name: '정상품 입하 처리 (입고 확정·Release·G/R 송신)', groupCode: '01' },
  { code: 'W-01-11', name: '신규 ERP W/O 등록', groupCode: '01' },
  { code: 'W-01-12', name: '재고조정', groupCode: '01' },
  { code: 'W-01-13', name: '물류 문서 진행현황·취소', groupCode: '01' },
  { code: 'M-02-01', name: 'WIP 공정 이동 스캔', groupCode: '02' },
  { code: 'M-02-02', name: '수리 왕복 투입·반출 스캔', groupCode: '02' },
  { code: 'P-02-01', name: '작업 시작 (작업지시 선택)', groupCode: '02' },
  { code: 'P-02-02', name: '작업 전 점검 이력 확인·통제', groupCode: '02' },
  { code: 'P-02-03', name: '자재 투입 스캔·오투입 검증', groupCode: '02' },
  { code: 'P-02-04', name: '생산 실적 등록', groupCode: '02' },
  { code: 'P-02-05', name: '인식표 발행·부착', groupCode: '02' },
  { code: 'P-02-06', name: '생산LOT 완료 처리', groupCode: '02' },
  { code: 'P-02-07', name: 'LOT 라벨 출력·부착', groupCode: '02' },
  { code: 'P-02-08', name: '포장 작업 (LOT 스캔·제품 포장)', groupCode: '02' },
  { code: 'P-02-09', name: '포장 라벨·인식표 재출력·부착', groupCode: '02' },
  { code: 'P-02-10', name: '작업 중단(홀드) 등록', groupCode: '02' },
  { code: 'P-02-11', name: '러닝체인지 부품 교체 등록', groupCode: '02' },
  { code: 'P-02-12', name: '긴급 W/O 현장 투입·실적', groupCode: '02' },
  { code: 'P-02-13', name: 'PQC 제품 검사·검사 결과 입력', groupCode: '02' },
  { code: 'P-02-14', name: '자재 불량 등록', groupCode: '02' },
  { code: 'W-02-01', name: '작업지시 목록', groupCode: '02' },
  { code: 'W-02-02', name: 'W/O 전개·편성', groupCode: '02' },
  { code: 'W-02-03', name: '4M 자원배정·유효성 점검', groupCode: '02' },
  { code: 'W-02-04', name: 'W/O 확정·배포·생산LOT 선발행', groupCode: '02' },
  { code: 'W-02-05', name: 'W/O 마감·ERP 실적 송신', groupCode: '02' },
  { code: 'W-02-06', name: 'ERP W/O 변경 관리자 확인', groupCode: '02' },
  { code: 'W-02-07', name: '긴급 W/O 발행', groupCode: '02' },
  { code: 'W-02-08', name: 'W/O 진행현황 조회(생산 실적 집계 포함)', groupCode: '02' },
  { code: 'W-02-10', name: '추가 자재 출고 요청(수동)', groupCode: '02' },
  { code: 'W-03-01', name: 'Lot Status 현황·변경이력 조회', groupCode: '03' },
  { code: 'W-03-02', name: 'Lot Status 판정·전이 처리', groupCode: '03' },
  { code: 'W-03-03', name: '의심자재 등록', groupCode: '03' },
  {
    code: 'W-03-05',
    name: '검사실적·검사결과 조회 (불량률·불량코드 분포 집계 포함)',
    groupCode: '03',
  },
  { code: 'W-03-09', name: '특채·한도승인 승인 처리', groupCode: '03' },
  { code: 'W-03-10', name: '처분 판정 처리(재작업/폐기/정상)', groupCode: '03' },
  { code: 'W-03-11', name: 'PQC 검사 등록·조회', groupCode: '03' },
  { code: 'M-04-01', name: '제품LOT 피킹 스캔', groupCode: '04' },
  { code: 'M-04-04', name: '제품입고·적치', groupCode: '04' },
  { code: 'P-04-03', name: '재작업 실적 등록', groupCode: '04' },
  { code: 'W-04-01', name: '출하작업지시 생성', groupCode: '04' },
  { code: 'W-04-02', name: '출하 예정 목록', groupCode: '04' },
  { code: 'W-04-03', name: 'OQC 출하검사 판정', groupCode: '04' },
  { code: 'W-04-04', name: '출하 처리(상차·실물 출고)', groupCode: '04' },
  { code: 'W-04-05', name: '긴급 직행 출하 처리', groupCode: '04' },
  { code: 'W-04-06', name: '반품·클레임 입고 등록', groupCode: '04' },
  { code: 'W-04-07', name: '재작업/폐기 판정 의뢰', groupCode: '04' },
  { code: 'W-04-08', name: '완제품 재고·Lot Status 조회', groupCode: '04' },
  { code: 'W-04-10', name: '제품 폐기 요청', groupCode: '04' },
  { code: 'W-04-11', name: '재고 재등록', groupCode: '04' },
  { code: 'W-04-12', name: '출하 확정·취소', groupCode: '04' },
  { code: 'M-05-01', name: '설비 점검 입력', groupCode: '05' },
  { code: 'M-05-02', name: '설비 고장 현장 보고', groupCode: '05' },
  { code: 'P-05-01', name: '툴 사용실적 입력 (타발수)', groupCode: '05' },
  { code: 'P-05-02', name: '비가동 실적 입력', groupCode: '05' },
  { code: 'P-05-03', name: '금형 QR 라벨 발행', groupCode: '05' },
  { code: 'W-05-01', name: '타발수 환산 파라미터 설정', groupCode: '05' },
  { code: 'W-05-02', name: '툴 보전오더 생성 (PM 도래 조회)', groupCode: '05' },
  { code: 'W-05-03', name: '툴 PM 실적 등록', groupCode: '05' },
  { code: 'W-05-04', name: '설비 고장 상세·처리', groupCode: '05' },
  { code: 'W-05-05', name: '보전 지시 발행', groupCode: '05' },
  { code: 'W-05-06', name: '보전 실적·예비품 출고 등록', groupCode: '05' },
  { code: 'W-05-07', name: '수집채널 매핑 관리', groupCode: '05' },
  { code: 'W-05-08', name: '비가동 집계·조회', groupCode: '05' },
  { code: 'W-05-09', name: '작업 캘린더(WorkCalendar) 설정', groupCode: '05' },
  { code: 'W-05-10', name: '계측기 검교정 이력 등록', groupCode: '05' },
  { code: 'W-05-11', name: '계측기 마스터 관리', groupCode: '05' },
  { code: 'W-05-12', name: '설비·설비그룹 마스터', groupCode: '05' },
  { code: 'W-05-13', name: '툴/금형/지그 마스터', groupCode: '05' },
  { code: 'W-06-01', name: 'Routing(공정) 등록·관리', groupCode: '06' },
  { code: 'W-06-02', name: '검사기준 등록 (IQC/PQC/OQC)', groupCode: '06' },
  { code: 'W-06-03', name: '불량·원인코드 2계층 마스터', groupCode: '06' },
  { code: 'W-06-04', name: '판정유형 코드 마스터', groupCode: '06' },
  { code: 'W-06-05', name: '수신본 확장속성 편집 (품목·BOM)', groupCode: '06' },
  { code: 'W-06-06', name: '공통코드·조직·작업자 마스터 (다국어)', groupCode: '06' },
  { code: 'W-06-07', name: '창고·Location 마스터', groupCode: '06' },
  { code: 'P-06-01', name: '창고 적재 위치 라벨 발행', groupCode: '06' },
  { code: 'P-06-02', name: '재고 조회', groupCode: '06' },
  { code: 'P-02-17', name: '작업 이력', groupCode: '02' },
  { code: 'P-06-04', name: '라벨 발행 이력', groupCode: '06' },
  { code: 'P-04-09', name: '출하 이력', groupCode: '04' },
  { code: 'P-04-10', name: '검사 이력', groupCode: '04' },
  { code: 'P-04-06', name: 'OQC 출하검사 판정', groupCode: '04' },
  { code: 'W-06-08', name: '예비품 마스터', groupCode: '06' },
  { code: 'W-06-09', name: 'ERP-MES I/F 연계정의 관리', groupCode: '06' },
  { code: 'W-06-10', name: '연계 동기화 현황·실패 재처리', groupCode: '06' },
  { code: 'W-06-11', name: '마스터 변경관리 (신규 Rev 발행)', groupCode: '06' },
  { code: 'W-06-12', name: 'MES', groupCode: '06' },
  { code: 'W-06-15', name: '결재선 정의', groupCode: '06' },
  { code: 'W-06-16', name: '사원정보 조회(ERP)', groupCode: '06' },
  { code: 'W-06-17', name: '품목정보 조회(ERP)', groupCode: '06' },
  { code: 'W-06-18', name: 'BOM 조회(ERP)', groupCode: '06' },
  { code: 'W-06-19', name: '거래처 조회(ERP)', groupCode: '06' },
  { code: 'W-06-20', name: '공통코드 조회(ERP)', groupCode: '06' },
  { code: 'W-06-21', name: '구매발주 조회(ERP)', groupCode: '06' },
  { code: 'W-06-22', name: '수주정보 조회(ERP)', groupCode: '06' },
  { code: 'W-06-23', name: 'ERP W/O 조회(ERP)', groupCode: '06' },
  { code: 'M-CO-01', name: '기기 등록·사번 인증', groupCode: 'CO' },
  { code: 'P-CO-01', name: '사번 경량 인증', groupCode: 'CO' },
  { code: 'W-CO-01', name: '계정 로그인', groupCode: 'CO' },
  { code: 'W-CO-02', name: '사용자·역할·권한 관리', groupCode: 'CO' },
  { code: 'W-CO-03', name: '알림센터', groupCode: 'CO' },
  { code: 'W-CO-04', name: '공지·전달 게시/조회', groupCode: 'CO' },
  { code: 'W-CO-05', name: '통합 대시보드(경영·생산)', groupCode: 'CO' },
  { code: 'W-CO-06', name: '단말기-공정 매핑 설정', groupCode: 'CO' },
  { code: 'W-CO-08', name: '창고 적재 위치 배치도', groupCode: 'CO' },
  { code: 'W-CO-09', name: '결재함(승인 요청 목록)', groupCode: 'CO' },
  { code: 'W-CO-10', name: '비밀번호 변경', groupCode: 'CO' },
  { code: 'W-CO-11', name: '알람 수신자 설정', groupCode: 'CO' },
  { code: 'W-01-14', name: '자재 관리 LOT 발행', groupCode: '01' },
  { code: 'W-01-16', name: '입하/입고 작업 기록', groupCode: '01' },
  { code: 'W-02-11', name: '출고 요청 현황', groupCode: '02' },
  { code: 'W-02-12', name: '생산 창고 보충', groupCode: '02' },
  { code: 'W-02-13', name: '자재 기준 생산 추적', groupCode: '02' },
  { code: 'W-02-14', name: '제품 기준 역추적', groupCode: '02' },
  { code: 'W-03-13', name: '제품 검사표 조회', groupCode: '03' },
  { code: 'W-06-24', name: '검사표 기준', groupCode: '06' },
  { code: 'W-06-25', name: '공급사·품목 기본 정보', groupCode: '06' },
  { code: 'W-06-26', name: '교대 관리', groupCode: '06' },
  { code: 'W-CO-12', name: '알림 연결 설정', groupCode: 'CO' },
  { code: 'W-CO-13', name: '알림 발송 이력', groupCode: 'CO' },
  { code: 'W-CO-14', name: '인계작업 알림 설정', groupCode: 'CO' },
  { code: 'W-CO-15', name: '공장 근무일 설정', groupCode: 'CO' },
  { code: 'W-CO-16', name: '자동 마감 설정', groupCode: 'CO' },
];

state.rolePermissions = [
  ...state.rolePermissions.filter((row) => row.roleId !== 4),
  ...APP_PERMISSIONS.map((permission, at) => ({
    rolePermissionId: 5001 + at,
    roleId: 4,
    permissionCode: permission.code,
  })),
];

const permissionCodes = new Set(APP_PERMISSIONS.map((permission) => permission.code));

const ADMIN_PERMISSION_CODE = 'W-CO-02';

const roleVersions = new Map(state.roles.map((role) => [role.roleId, 1]));

const findRole = (params) =>
  state.roles.find((role) => role.roleId === Number(params.roleId)) ?? null;

const grantsOf = (roleId) => state.rolePermissions.filter((row) => row.roleId === roleId);

on('GET', '/app/permissions', () => ({ items: APP_PERMISSIONS }));

const shifts = [
  { shiftId: 1, plantId: 1001, shiftCode: 'DAY', shiftName: '주간', startTime: '08:00', endTime: '20:00', crossesMidnight: false, isActive: true },
  { shiftId: 2, plantId: 1001, shiftCode: 'NIGHT', shiftName: '야간', startTime: '20:00', endTime: '08:00', crossesMidnight: true, isActive: true },
];
const shiftVersions = new Map(shifts.map((row) => [row.shiftId, 1]));
const crossesMidnight = (start, end) => String(end) <= String(start);
const shiftDetail = (shift) => ({
  status: 200,
  created: {
    shift,
    editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
  },
  headers: { ETag: resourceEtag('shift', shift.shiftId, shiftVersions) },
});
const shiftInputError = (body) => {
  for (const field of ['shiftCode', 'shiftName', 'startTime', 'endTime']) {
    if (typeof body?.[field] !== 'string' || body[field].trim() === '') {
      return fieldError(field, 'REQUIRED', '필수 입력 항목입니다.');
    }
  }
  return null;
};

on('GET', '/mdm/shifts', (_params, query) => {
  const plantId = query.get('plantId');
  const includeInactive = query.get('includeInactive') === 'true';
  return page(
    shifts.filter(
      (row) =>
        (plantId === null || row.plantId === Number(plantId)) && (includeInactive || row.isActive),
    ),
    query,
  );
});

on('GET', '/mdm/shifts/{shiftId}', (params) => {
  const shift = shifts.find((row) => row.shiftId === Number(params.shiftId));
  return shift === undefined ? null : shiftDetail(shift);
});

on('POST', '/mdm/shifts', (_params, _query, body) => {
  const invalid = shiftInputError(body);
  if (invalid !== null) return invalid;
  if (shifts.some((row) => row.plantId === Number(body.plantId) && row.shiftCode === body.shiftCode.trim())) {
    return fieldError('shiftCode', 'DUPLICATE', '이미 있는 교대 코드입니다.');
  }
  const shift = {
    shiftId: Math.max(0, ...shifts.map((row) => row.shiftId)) + 1,
    plantId: Number(body.plantId),
    shiftCode: body.shiftCode.trim(),
    shiftName: body.shiftName.trim(),
    startTime: body.startTime,
    endTime: body.endTime,
    crossesMidnight: crossesMidnight(body.startTime, body.endTime),
    isActive: true,
  };
  shifts.push(shift);
  shiftVersions.set(shift.shiftId, 1);
  return { ...shiftDetail(shift), status: 201 };
});

on('PUT', '/mdm/shifts/{shiftId}', (params, _query, body, headers) => {
  const shift = shifts.find((row) => row.shiftId === Number(params.shiftId));
  if (shift === undefined) return null;
  const ifMatch = headers?.['if-match'] ?? headers?.['If-Match'];
  if (ifMatch !== undefined && ifMatch !== resourceEtag('shift', shift.shiftId, shiftVersions)) {
    return conflict();
  }
  const invalid = shiftInputError({ shiftCode: shift.shiftCode, ...body });
  if (invalid !== null) return invalid;
  Object.assign(shift, {
    ...(typeof body.shiftCode === 'string' ? { shiftCode: body.shiftCode.trim() } : {}),
    shiftName: body.shiftName.trim(),
    startTime: body.startTime,
    endTime: body.endTime,
    crossesMidnight: crossesMidnight(body.startTime, body.endTime),
  });
  shiftVersions.set(shift.shiftId, (shiftVersions.get(shift.shiftId) ?? 1) + 1);
  return shiftDetail(shift);
});

for (const [action, isActive] of [
  ['deactivate', false],
  ['activate', true],
]) {
  on('POST', `/mdm/shifts/{shiftId}:${action}`, (params, _query, _body, headers) => {
    const shift = shifts.find((row) => row.shiftId === Number(params.shiftId));
    if (shift === undefined) return null;
    const ifMatch = headers?.['if-match'] ?? headers?.['If-Match'];
    if (ifMatch !== undefined && ifMatch !== '' && ifMatch !== resourceEtag('shift', shift.shiftId, shiftVersions)) {
      return conflict();
    }
    shift.isActive = isActive;
    shiftVersions.set(shift.shiftId, (shiftVersions.get(shift.shiftId) ?? 1) + 1);
    return shiftDetail(shift);
  });
}

on('GET', '/app/roles', (_params, query) => {
  const needle = (query.get('q') ?? '').trim().toUpperCase();
  const includeInactive = query.get('includeInactive') === 'true';

  const rows = state.roles.filter(
    (role) =>
      (includeInactive || role.isActive) &&
      (needle === '' ||
        role.roleCode.toUpperCase().includes(needle) ||
        role.roleName.toUpperCase().includes(needle)),
  );

  return page(rows, query);
});

on('GET', '/app/roles/{roleId}', (params) => {
  const role = findRole(params);

  if (role === null) return null;

  const assignedUserCount = new Set(
    state.userRoles.filter((row) => row.roleId === role.roleId).map((row) => row.appUserId),
  ).size;
  const referenceCount = assignedUserCount + grantsOf(role.roleId).length;

  return {
    status: 200,
    created: {
      role,
      editability: {
        codeEditable: referenceCount === 0,
        reason: referenceCount === 0 ? 'EDITABLE' : 'REFERENCED',
        referenceCount,
      },
      assignedUserCount,
    },
    headers: { ETag: resourceEtag('role', role.roleId, roleVersions) },
  };
});

on('GET', '/app/roles/{roleId}/permissions', (params) => {
  const role = findRole(params);

  if (role === null) return null;

  return { items: grantsOf(role.roleId) };
});

on('PUT', '/app/roles/{roleId}/permissions', (params, _query, body, headers) =>
  idempotent(`role-permissions-${params.roleId}`, headers, () => {
    const role = findRole(params);

    if (role === null) return null;

    const codes = body?.permissionCodes;

    if (!Array.isArray(codes)) {
      return fieldError('permissionCodes', 'REQUIRED', '부여할 권한 코드 목록이 필요합니다.');
    }

    const unknownAt = codes.findIndex((code) => !permissionCodes.has(code));

    if (unknownAt !== -1) {
      return fieldError(
        `permissionCodes[${String(unknownAt)}]`,
        'INVALID',
        `${String(codes[unknownAt])} 은(는) 부여할 수 있는 권한이 아닙니다.`,
      );
    }

    const next = [...new Set(codes)];

    const holders = new Set(
      state.userRoles
        .filter((assignment) => {
          const assigned = state.roles.find((row) => row.roleId === assignment.roleId);

          if (assigned === undefined || !assigned.isActive) return false;

          const after =
            assigned.roleId === role.roleId
              ? next
              : grantsOf(assigned.roleId).map((row) => row.permissionCode);

          return after.includes(ADMIN_PERMISSION_CODE);
        })
        .map((assignment) => assignment.appUserId),
    );

    if (holders.size === 0) {
      return {
        status: 400,
        created: {
          errors: [
            {
              scope: 'screen',
              code: 'LAST_ADMIN',
              message:
                '이대로 저장하면 「사용자·역할·권한 관리」 권한을 가진 사람이 없어집니다. 다른 사람에게 먼저 권한을 주세요.',
            },
          ],
        },
      };
    }

    state.rolePermissions = [
      ...state.rolePermissions.filter((row) => row.roleId !== role.roleId),
      ...next.map((permissionCode) => ({
        rolePermissionId: newId(),
        roleId: role.roleId,
        permissionCode,
      })),
    ];

    return { items: grantsOf(role.roleId) };
  }),
);

const MOCK_SESSION = {
  userId: 1001,
  loginId: 'hong.gd',
  userName: '홍길동',
  departmentId: 1001,
  scopes: [{ businessUnitId: 1001, plantId: 1001 }],
};

const POP_FIXED_PERMISSIONS = [
  'P-01-01',
  'P-01-02',
  'P-02-01',
  'P-02-03',
  'P-02-04',
  'P-02-08',
  'P-02-09',
  'P-02-10',
  'P-02-11',
  'P-02-12',
  'P-02-13',
  'P-02-14',
  'P-04-03',
  'P-04-06',
  'P-05-01',
  'P-05-02',
  'P-05-03',
  'P-06-01',
  'P-06-02',
  'P-02-17',
  'P-06-04',
  'P-04-09',
  'P-04-10',
];

const sessionRoles = () => {
  const assigned = new Set(
    state.userRoles.filter((row) => row.appUserId === MOCK_SESSION.userId).map((row) => row.roleId),
  );

  return state.roles.filter((role) => role.isActive && assigned.has(role.roleId));
};

const sessionPermissions = () => {
  const granted = sessionRoles().flatMap((role) =>
    grantsOf(role.roleId).map((row) => row.permissionCode),
  );

  return [...new Set([...POP_FIXED_PERMISSIONS, ...granted])];
};

let signedIn = true;

const unauthenticated = () => ({
  status: 401,
  created: { code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' },
});

const currentSession = () => ({
  ...MOCK_SESSION,
  roles: sessionRoles().map((role) => role.roleName),
  permissions: sessionPermissions(),
});

on('GET', '/app/sessions/current', () => (signedIn ? currentSession() : unauthenticated()));

const SESSION_COOKIE = 'omf_session=mock; Path=/; HttpOnly; SameSite=Lax';
const CLEAR_SESSION_COOKIE = 'omf_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';

on('POST', '/app/sessions', (_params, _query, _body, headers) => {
  const result = idempotent('login', headers, () => {
    signedIn = true;
    return currentSession();
  });
  if (result !== null && typeof result === 'object' && 'status' in result) return result;
  return { status: 200, created: result, headers: { 'Set-Cookie': SESSION_COOKIE } };
});

on('DELETE', '/app/sessions/current', (_params, _query, _body, headers) => {
  const result = idempotent('logout', headers, () => {
    signedIn = false;
    return { status: 204, created: undefined };
  });
  return result?.status === 204
    ? { ...result, headers: { 'Set-Cookie': CLEAR_SESSION_COOKIE } }
    : result;
});

on('GET', '/mdm/workers', (_p, query) =>
  page(
    keep(state.workers, [
      byText(query, 'workerNo', 'workerNo'),
      contains(query, 'q', 'workerNo'),
      byNum(query, 'plantId', 'plantId'),
      byNum(query, 'departmentId', 'departmentId'),
    ]),
    query,
  ),
);

for (const [workerId, departmentId] of [
  [1003, 1003],
  [1004, 1002],
]) {
  const row = state.workers.find((worker) => worker.workerId === workerId);
  if (row !== undefined) row.departmentId = departmentId;
}

{
  const base = state.items[0];
  const extra = [
    [2101, 'FG-2001', '스마트 도어락 본체', 'FINISHED'],
    [2102, 'FG-2002', '차량용 충전기', 'FINISHED'],
    [2103, 'SF-3001', '메인 PCB 조립품', 'SEMI_FINISHED'],
    [2104, 'SF-3002', '하우징 조립품', 'SEMI_FINISHED'],
    [2105, 'RM-4001', 'PCB 기판', 'MATERIAL'],
    [2106, 'RM-4002', '커넥터', 'MATERIAL'],
  ];
  for (const [itemId, itemCode, itemName, itemTypeCode] of extra) {
    if (!state.items.some((row) => row.itemId === itemId)) {
      state.items.push({ ...base, itemId, itemCode, itemName, labelName: itemName, itemTypeCode });
    }
  }
}
const ERP_BOMS = [
  {
    bomId: 5001,
    parentItemId: 2101,
    children: [
      [2103, 1],
      [2104, 1],
      [2106, 2],
    ],
  },
  {
    bomId: 5002,
    parentItemId: 2102,
    children: [
      [2103, 1],
      [2001, 0.2],
    ],
  },
  {
    bomId: 5003,
    parentItemId: 2103,
    children: [
      [2105, 1],
      [2106, 4],
    ],
  },
  {
    bomId: 5004,
    parentItemId: 2104,
    children: [
      [2001, 0.35],
      [2002, 1],
    ],
  },
];
const bomHeader = (bom) => ({
  bomId: bom.bomId,
  parentItemId: bom.parentItemId,
  bomCode: 'STANDARD',
  bomVersion: 1,
  statusCode: 'ACTIVE',
  isDefault: true,
  effectiveFrom: '2026-01-01',
  effectiveTo: '2099-12-31',
  baseQty: 1,
  baseUomId: 1001,
});
on('GET', '/planning/boms', (_p, query) => {
  const parent = Number(query.get('parentItemId'));
  return { items: ERP_BOMS.filter((bom) => bom.parentItemId === parent).map(bomHeader) };
});
on('GET', '/planning/boms/{bomId}/components', (params) => {
  const bom = ERP_BOMS.find((each) => each.bomId === Number(params.bomId));
  return {
    items: (bom?.children ?? []).map(([componentItemId, requiredQty], index) => ({
      bomComponentId: bom.bomId * 10 + index,
      bomId: bom.bomId,
      componentItemId,
      routingOperationId: null,
      actualUseProcessId: null,
      requiredQty,
      uomId: 1001,
      scrapRate: index === 0 ? 0 : 0.015,
      isMandatory: true,
      lotTraceRequired: false,
      backflushAllowed: false,
      sequenceNo: index + 1,
      erpChildItemSeq: (index + 1) * 10,
    })),
  };
});
on('GET', '/mdm/items', (_p, query) => {
  const types = query
    .getAll('itemTypeCode')
    .flatMap((value) => value.split(','))
    .filter(Boolean);
  const hasBom = bool(query, 'hasBom');
  const needle = query.get('q')?.trim().toUpperCase();
  return page(
    keep(state.items, [
      (row) =>
        needle === undefined ||
        needle === '' ||
        row.itemCode.toUpperCase().includes(needle) ||
        row.itemName.toUpperCase().includes(needle),
      (row) => bool(query, 'includeInactive') === true || row.isActive,
      (row) => types.length === 0 || types.includes(row.itemTypeCode),
      (row) => hasBom !== true || ERP_BOMS.some((bom) => bom.parentItemId === row.itemId),
    ]),
    query,
  );
});

on('GET', '/mdm/items', (_p, query) =>
  page(
    keep(state.items, [
      (row) => {
        const needle = query.get('q')?.trim().toUpperCase();
        return (
          needle === undefined ||
          needle === '' ||
          row.itemCode.toUpperCase().includes(needle) ||
          row.itemName.toUpperCase().includes(needle)
        );
      },
      (row) => bool(query, 'includeInactive') === true || row.isActive,
    ]),
    query,
  ),
);
on('GET', '/mdm/items/{itemId}', (params) => {
  const item = state.items.find((each) => each.itemId === Number(params.itemId));
  return item === undefined ? null : { item, editability: { editable: true } };
});

on('GET', '/mdm/uoms', (_p, query) => page(state.uoms, query));
on('GET', '/mdm/plants', (_p, query) => page(state.plants, query));
on('GET', '/mdm/business-units', (_p, query) => page(state.businessUnits, query));

const APPROVAL_ROUTE_TYPES = [
  'GOODS_ISSUE_DISPOSAL',
  'INVENTORY_ADJUSTMENT',
  'PURCHASE_ORDER',
  'INBOUND_RECEIPT_CANCEL',
  'GOODS_RECEIPT_CANCEL',
  'GOODS_ISSUE_CANCEL',
  'SHIPMENT_CANCEL',
  'PRODUCTION_RESULT_CORRECT',
];
const APPROVAL_ROUTE_APPROVERS = [
  { approverUserId: 1002, approverName: '김품질', approverDepartmentId: 1003, approverDepartmentName: '품질팀' },
  { approverUserId: 1003, approverName: '이구매', approverDepartmentId: 1004, approverDepartmentName: '구매팀' },
  { approverUserId: 1001, approverName: '홍길동', approverDepartmentId: 1001, approverDepartmentName: '생산1팀' },
];
const approvalRoutes = [
  ...APPROVAL_ROUTE_TYPES.map((approvalTypeCode, index) => ({
    approvalRouteId: 1001 + index,
    approvalTypeCode,
    businessUnitId: 1001,
    minValue: null,
    maxValue: null,
    isActive: !['GOODS_ISSUE_CANCEL', 'SHIPMENT_CANCEL'].includes(approvalTypeCode),
    stepCount: (index % 3) + 1,
    inProgressCount: index === 0 ? 3 : 0,
  })),
  ...['GOODS_ISSUE_DISPOSAL', 'INVENTORY_ADJUSTMENT'].map((approvalTypeCode, index) => ({
    approvalRouteId: 1101 + index,
    approvalTypeCode,
    businessUnitId: null,
    minValue: null,
    maxValue: null,
    isActive: true,
    stepCount: 1,
    inProgressCount: 0,
  })),
];
const approvalRouteOf = (params) =>
  approvalRoutes.find((row) => row.approvalRouteId === Number(params.approvalRouteId));

on('GET', '/app/approval-routes', (_p, query) => {
  const type = query.get('approvalTypeCode');
  const businessUnitId = query.get('businessUnitId');
  const activeOnly = query.get('activeOnly') !== 'false';
  const q = (query.get('q') ?? '').trim();
  return page(
    approvalRoutes.filter(
      (row) =>
        (type === null || row.approvalTypeCode === type) &&
        (businessUnitId === null || row.businessUnitId === Number(businessUnitId)) &&
        (!activeOnly || row.isActive) &&
        (q === '' || row.approvalTypeCode.includes(q.toUpperCase())),
    ),
    query,
  );
});
on('GET', '/app/approval-routes/{approvalRouteId}', (params) => {
  const route = approvalRouteOf(params);
  if (route === undefined) return null;
  return {
    status: 200,
    created: route,
    headers: { ETag: `"approval-route-${String(route.approvalRouteId)}-v1"` },
  };
});
on('GET', '/app/approval-routes/{approvalRouteId}/steps', (params) => {
  const route = approvalRouteOf(params);
  if (route === undefined) return null;
  return {
    items: APPROVAL_ROUTE_APPROVERS.slice(0, route.stepCount).map((approver, index) => ({
      approvalRouteStepId: route.approvalRouteId * 10 + index,
      stepNo: index + 1,
      approverTypeCode: 'USER',
      approverRoleId: null,
      approverIsActive: true,
      ...approver,
    })),
  };
});

on('GET', '/mdm/warehouses', (_p, query) => {
  const q = query.get('q');
  const needle = q?.trim().toUpperCase();

  return page(
    keep(state.warehouses, [
      (row) =>
        needle === undefined ||
        needle === '' ||
        row.warehouseCode.toUpperCase().includes(needle) ||
        row.warehouseName.toUpperCase().includes(needle),
      byText(query, 'warehouseTypeCode', 'warehouseTypeCode'),
      (row) => bool(query, 'isDefect') === null || row.isDefect === bool(query, 'isDefect'),
      (row) => bool(query, 'includeInactive') === true || row.isActive,
      (row) =>
        bool(query, 'dividedOnly') !== true ||
        state.locations.filter(
          (location) => location.warehouseId === row.warehouseId && location.isActive,
        ).length >= 2,
    ]),
    query,
  );
});
on('GET', '/mdm/warehouses/{warehouseId}', (params) => {
  const warehouse = state.warehouses.find(
    (each) => each.warehouseId === Number(params.warehouseId),
  );
  if (warehouse === undefined) return null;

  return {
    status: 200,
    created: editableResponse(warehouse, 'warehouse'),
    headers: { ETag: resourceEtag('warehouse', warehouse.warehouseId, warehouseVersions) },
  };
});

on('POST', '/mdm/warehouses', (_params, _query, body, headers) =>
  idempotent('mdm.warehouses:create', headers, () => {
    const warehouse = {
      ...body,
      warehouseId: newId(),
      isExternal: body?.isExternal ?? false,
      isDefect: body?.isDefect ?? false,
      isActive: true,
    };
    state.warehouses.push(warehouse);
    warehouseVersions.set(warehouse.warehouseId, 1);
    return { status: 201, created: warehouse };
  }),
);

on('PUT', '/mdm/warehouses/{warehouseId}', (params, _query, body, headers) => {
  return idempotent(`mdm.warehouses:${params.warehouseId}:update`, headers, () => {
    const warehouse = state.warehouses.find(
      (row) => row.warehouseId === Number(params.warehouseId),
    );
    if (warehouse === undefined) return null;

    const currentEtag = resourceEtag('warehouse', warehouse.warehouseId, warehouseVersions);
    if (!matchesEtag(headers, currentEtag)) return conflict();

    Object.assign(warehouse, body);
    bumpVersion(warehouseVersions, warehouse.warehouseId);
    return {
      status: 200,
      created: warehouse,
      headers: { ETag: resourceEtag('warehouse', warehouse.warehouseId, warehouseVersions) },
    };
  });
});

const setWarehouseActive = (params, headers, isActive) => {
  const warehouse = state.warehouses.find((row) => row.warehouseId === Number(params.warehouseId));
  if (warehouse === undefined) return null;
  if (!matchesEtag(headers, resourceEtag('warehouse', warehouse.warehouseId, warehouseVersions))) {
    return conflict();
  }

  warehouse.isActive = isActive;
  bumpVersion(warehouseVersions, warehouse.warehouseId);
  return warehouse;
};

on('POST', '/mdm/warehouses/{warehouseId}:activate', (params, _query, _body, headers) =>
  idempotent(`mdm.warehouses:${params.warehouseId}:activate`, headers, () =>
    setWarehouseActive(params, headers, true),
  ),
);
on('POST', '/mdm/warehouses/{warehouseId}:deactivate', (params, _query, _body, headers) =>
  idempotent(`mdm.warehouses:${params.warehouseId}:deactivate`, headers, () =>
    setWarehouseActive(params, headers, false),
  ),
);

const layoutVersions = new Map();
const layoutsByWarehouse = new Map(state.warehouseLayouts.map((row) => [row.warehouseId, row]));

const layoutOf = (warehouseId) =>
  layoutsByWarehouse.get(warehouseId) ?? {
    warehouseId,
    drawingAttachmentId: undefined,
    markers: [],
  };

on('GET', '/mdm/warehouses/{warehouseId}/layout', (params) => {
  const warehouseId = Number(params.warehouseId);
  const warehouse = state.warehouses.find((row) => row.warehouseId === warehouseId);
  if (warehouse === undefined) return null;

  const layout = layoutOf(warehouseId);
  return {
    status: 200,
    created: {
      warehouseId,
      drawingAttachmentId: layout.drawingAttachmentId,
      markers: layout.markers,
    },
    headers: { ETag: resourceEtag('warehouse-layout', warehouseId, layoutVersions) },
  };
});

on('PUT', '/mdm/warehouses/{warehouseId}/layout', (params, _query, body, headers) => {
  const warehouseId = Number(params.warehouseId);
  const warehouse = state.warehouses.find((row) => row.warehouseId === warehouseId);
  if (warehouse === undefined) return null;

  return idempotent(`mdm.warehouses:${warehouseId}:layout`, headers, () => {
    if (!matchesEtag(headers, resourceEtag('warehouse-layout', warehouseId, layoutVersions))) {
      return conflict();
    }

    const drawingAttachmentId = body?.drawingAttachmentId ?? null;

    if (drawingAttachmentId !== null) {
      const drawing = state.attachments.find((row) => row.attachmentId === drawingAttachmentId);
      const belongsToThisWarehouse =
        drawing !== undefined &&
        drawing.targetTypeCode === 'WAREHOUSE' &&
        drawing.targetId === warehouseId;

      if (!belongsToThisWarehouse) {
        return {
          status: 400,
          created: {
            errors: [
              {
                scope: 'field',
                field: 'drawingAttachmentId',
                code: 'INVALID',
                message: '이 창고에 올린 도면이 아닙니다.',
              },
            ],
          },
        };
      }
    }

    const layout = {
      warehouseId,
      drawingAttachmentId: drawingAttachmentId ?? undefined,
      markers: (body?.markers ?? []).map((marker) => ({
        width: 0.05,
        height: 0.05,
        rotation: 0,
        ...marker,
      })),
    };
    layoutsByWarehouse.set(warehouseId, layout);
    bumpVersion(layoutVersions, warehouseId);

    return {
      status: 200,
      created: layout,
      headers: { ETag: resourceEtag('warehouse-layout', warehouseId, layoutVersions) },
    };
  });
});

const locationView = (location) => ({
  ...location,
  isLeaf: !state.locations.some(
    (row) => row.parentLocationId === location.locationId && row.isActive,
  ),
  hasItemRestriction: state.locationItems.some((row) => row.locationId === location.locationId),
  itemRestricted: location.itemRestricted ?? false,
});

const LOCATION_LEVELS = ['ZONE', 'RACK', 'LEVEL', 'CELL'];
const levelUnder = (parent) => {
  if (parent === undefined) return 'ZONE';
  const at = LOCATION_LEVELS.indexOf(parent.locationLevelCode ?? '');

  return at < 0 ? null : (LOCATION_LEVELS[at + 1] ?? null);
};

const LOCATION_CODE_PART = { ZONE: ['Z', 2], RACK: ['R', 3], LEVEL: ['L', 2], CELL: ['C', 2] };
const issueLocationCode = (warehouseId, parent, level) => {
  const [letter, width] = LOCATION_CODE_PART[level] ?? ['X', 2];
  const prefix = parent === undefined ? letter : `${parent.locationCode}-${letter}`;
  const pattern = new RegExp(`^${prefix.replace(/[-]/g, '\\-')}(\\d+)$`);
  const largest = state.locations
    .filter(
      (row) =>
        row.warehouseId === warehouseId &&
        (row.parentLocationId ?? null) === (parent?.locationId ?? null),
    )
    .map((row) => pattern.exec(row.locationCode)?.[1])
    .filter((digits) => digits !== undefined)
    .reduce((max, digits) => Math.max(max, Number(digits)), 0);

  return `${prefix}${String(largest + 1).padStart(width, '0')}`;
};

on('GET', '/mdm/locations', (_p, query) => {
  const q = query.get('q');
  const needle = q?.trim().toUpperCase();

  return page(
    keep(state.locations, [
      byNum(query, 'warehouseId', 'warehouseId'),
      byText(query, 'locationCode', 'locationCode'),
      byNum(query, 'parentLocationId', 'parentLocationId'),
      byText(query, 'locationLevelCode', 'locationLevelCode'),
      (row) =>
        needle === undefined ||
        needle === '' ||
        row.locationCode.toUpperCase().includes(needle) ||
        row.locationName.toUpperCase().includes(needle) ||
        (row.aliasName ?? '').toUpperCase().includes(needle),
      (row) => bool(query, 'includeInactive') === true || row.isActive,
    ]).map(locationView),
    query,
  );
});
on('GET', '/mdm/locations/{locationId}', (params) => {
  const location = state.locations.find((each) => each.locationId === Number(params.locationId));
  if (location === undefined) return null;

  return {
    status: 200,
    created: editableResponse(locationView(location), 'location'),
    headers: { ETag: resourceEtag('location', location.locationId, locationVersions) },
  };
});

on('POST', '/mdm/locations', (_params, _query, body, headers) =>
  idempotent('mdm.locations:create', headers, () => {
    const warehouseId = body?.warehouseId;
    const parentLocationId = body?.parentLocationId ?? null;
    const parent =
      parentLocationId === null
        ? undefined
        : state.locations.find((row) => row.locationId === parentLocationId);
    if (parentLocationId !== null && (parent === undefined || parent.warehouseId !== warehouseId)) {
      return fieldError('parentLocationId', 'INVALID', '이 창고의 위치가 아닙니다.');
    }

    const level = levelUnder(parent);
    if (level === null) {
      return fieldError('parentLocationId', 'INVALID', '셀 밑에는 위치를 둘 수 없습니다.');
    }
    if (body?.locationLevelCode !== undefined && body.locationLevelCode !== level) {
      return fieldError('locationLevelCode', 'INVALID', '상위로 정해지는 단계와 다릅니다.');
    }

    const location = {
      locationId: newId(),
      warehouseId,
      parentLocationId,
      locationCode: issueLocationCode(warehouseId, parent, level),
      locationName: body?.locationName,
      aliasName: body?.aliasName ?? null,
      locationLevelCode: level,
      systemRoleCode: null,
      isActive: true,
    };
    state.locations.push(location);
    locationVersions.set(location.locationId, 1);
    return {
      status: 201,
      created: locationView(location),
      headers: { ETag: resourceEtag('location', location.locationId, locationVersions) },
    };
  }),
);

on('PUT', '/mdm/locations/{locationId}', (params, _query, body, headers) => {
  return idempotent(`mdm.locations:${params.locationId}:update`, headers, () => {
    const location = state.locations.find((row) => row.locationId === Number(params.locationId));
    if (location === undefined) return null;

    const currentEtag = resourceEtag('location', location.locationId, locationVersions);
    if (!matchesEtag(headers, currentEtag)) return conflict();
    if (
      body?.parentLocationId !== undefined &&
      (body.parentLocationId ?? null) !== (location.parentLocationId ?? null)
    ) {
      return fieldError('parentLocationId', 'INVALID', '상위 위치는 바꿀 수 없습니다.');
    }

    if (body?.itemRestricted === true && location.itemRestricted !== true) {
      const hasItems = state.locationItems.some((row) => row.locationId === location.locationId);
      if (location.systemRoleCode !== null || !hasItems) {
        return {
          status: 400,
          created: {
            errors: [
              {
                scope: 'field',
                field: 'itemRestricted',
                code: 'STATE_LOCKED',
                message:
                  location.systemRoleCode !== null
                    ? '서버가 만든 자리는 「지정 품목만 받기」를 켤 수 없습니다.'
                    : '지정 품목이 없어 켤 수 없습니다.',
              },
            ],
          },
        };
      }
    }

    if (location.systemRoleCode === null) location.locationName = body?.locationName;
    if (body?.aliasName !== undefined) location.aliasName = body.aliasName;
    if (typeof body?.itemRestricted === 'boolean') location.itemRestricted = body.itemRestricted;
    bumpVersion(locationVersions, location.locationId);
    return {
      status: 200,
      created: locationView(location),
      headers: { ETag: resourceEtag('location', location.locationId, locationVersions) },
    };
  });
});

const setLocationActive = (params, headers, isActive) => {
  const location = state.locations.find((row) => row.locationId === Number(params.locationId));
  if (location === undefined) return null;
  if (!matchesEtag(headers, resourceEtag('location', location.locationId, locationVersions))) {
    return conflict();
  }

  location.isActive = isActive;
  bumpVersion(locationVersions, location.locationId);
  return locationView(location);
};

on('POST', '/mdm/locations/{locationId}:activate', (params, _query, _body, headers) =>
  idempotent(`mdm.locations:${params.locationId}:activate`, headers, () =>
    setLocationActive(params, headers, true),
  ),
);
on('POST', '/mdm/locations/{locationId}:deactivate', (params, _query, _body, headers) =>
  idempotent(`mdm.locations:${params.locationId}:deactivate`, headers, () =>
    setLocationActive(params, headers, false),
  ),
);

const locationItemsOf = (locationId) =>
  state.locationItems
    .filter((row) => row.locationId === locationId)
    .map((row) => state.items.find((item) => item.itemId === row.itemId))
    .filter((item) => item !== undefined)
    .map((item) => ({ itemId: item.itemId, itemCode: item.itemCode, itemName: item.itemName }))
    .sort((left, right) => left.itemCode.localeCompare(right.itemCode));

on('GET', '/mdm/locations/{locationId}/items', (params) => {
  const locationId = Number(params.locationId);
  if (!state.locations.some((row) => row.locationId === locationId)) return null;

  return { items: locationItemsOf(locationId) };
});

on('PUT', '/mdm/locations/{locationId}/items', (params, _query, body, headers) =>
  idempotent(`mdm.locations:${params.locationId}:items`, headers, () => {
    const locationId = Number(params.locationId);
    const location = state.locations.find((row) => row.locationId === locationId);
    if (location === undefined) return null;
    if (location.systemRoleCode !== null) {
      return {
        status: 400,
        created: {
          errors: [
            {
              scope: 'screen',
              code: 'STATE_LOCKED',
              message: '서버가 만든 자리에는 보관 품목을 걸 수 없습니다.',
            },
          ],
        },
      };
    }

    const itemIds = [...new Set(Array.isArray(body?.itemIds) ? body.itemIds : [])];
    const unknown = itemIds.some(
      (itemId) => !state.items.some((item) => item.itemId === itemId && item.isActive),
    );
    if (!Array.isArray(body?.itemIds) || unknown) {
      return fieldError('itemIds', 'INVALID', '없거나 쓰지 않는 품목이 있습니다.');
    }

    state.locationItems = [
      ...state.locationItems.filter((row) => row.locationId !== locationId),
      ...itemIds.map((itemId) => ({ locationId, itemId })),
    ];
    return { status: 200, created: { items: locationItemsOf(locationId) } };
  }),
);

const allowedLocationsFor = (warehouseId, itemId) => {
  const inWarehouse = state.locations
    .filter((row) => row.warehouseId === warehouseId && row.isActive)
    .map(locationView);
  const allowedView = (row) => ({
    locationId: row.locationId,
    locationCode: row.locationCode,
    locationName: row.locationName,
    locationLevelCode: row.locationLevelCode ?? null,
  });
  const restricted = inWarehouse
    .filter(
      (row) =>
        row.isLeaf &&
        state.locationItems.some(
          (each) => each.locationId === row.locationId && each.itemId === itemId,
        ),
    )
    .sort((left, right) => left.locationCode.localeCompare(right.locationCode));
  if (restricted.length > 0) return restricted.map(allowedView);

  const humanMade = inWarehouse.filter((row) => row.systemRoleCode === null);
  const whole = inWarehouse.find((row) => row.systemRoleCode === 'WAREHOUSE_WHOLE');

  return humanMade.length === 0 && whole !== undefined ? [allowedView(whole)] : [];
};

{
  const itemErp = {
    'RM-1001': ['PP 수지 1kg', 'IG-RAW'],
    'FG-2001': ['DL-500 / 120x70x30', 'IG-FG'],
    'FG-2002': ['12V 2A USB-C', 'IG-FG'],
    'SF-3001': ['4층 PCB 80x60', 'IG-SEMI'],
    'SF-3002': ['ABS 하우징 조립', 'IG-SEMI'],
    'RM-4001': ['FR-4 1.6t', 'IG-RAW'],
    'RM-4002': ['2.54mm 10P', 'IG-RAW'],
  };
  for (const row of state.items) {
    const erp = itemErp[row.itemCode];
    if (erp === undefined) continue;
    if (row.erpSpec === undefined) row.erpSpec = erp[0];
    if (row.erpItemGroupCode === undefined) row.erpItemGroupCode = erp[1];
  }
  const partnerErp = {
    'SUP-001': ['V10001', 'KR'],
    'CUS-002': ['C20002', 'VN'],
    'CUS-001': ['C20001', 'KR'],
    'DSP-001': ['D30001', 'KR'],
  };
  for (const row of state.partners) {
    const erp = partnerErp[row.partnerCode];
    if (erp === undefined) continue;
    if (row.erpPartnerCode === undefined) row.erpPartnerCode = erp[0];
    if (row.countryCode === undefined) row.countryCode = erp[1];
  }
}
on('GET', '/mdm/partners', (_p, query) =>
  page(keep(state.partners, [byText(query, 'roleTypeCode', 'roleTypeCode')]), query),
);

on('GET', '/mdm/equipments', (_p, query) =>
  page(
    keep(state.equipments, [
      contains(query, 'q', 'equipmentCode'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);
on('GET', '/mdm/molds', (_p, query) =>
  page(
    keep(state.molds, [contains(query, 'q', 'moldCode'), byText(query, 'moldCode', 'moldCode')]),
    query,
  ),
);

on('GET', '/mdm/molds/{moldId}', (params) => {
  const mold = state.molds.find((row) => row.moldId === Number(params.moldId));

  return mold === undefined ? null : { mold };
});

const OPERATION_POLICIES = {
  PRECHECK_CONTROL_LEVEL: {
    operationPolicyId: 1101,
    valueText: 'BLOCK',
    matchedScopeCode: 'PLANT',
  },
  SHOT_CONVERSION_ENABLED: {
    operationPolicyId: 1001,
    valueText: '표준',
    valueNumeric: 0.25,
    valueBoolean: true,
    matchedScopeCode: 'ITEM',
  },
};

on('GET', '/app/operation-policies/effective', (_p, query) => {
  const code = query.get('policyCode');
  const found = OPERATION_POLICIES[code];

  if (found === undefined) return { policyCode: code, resolved: false };

  return { policyCode: code, resolved: true, ...found };
});

on('GET', '/mdm/equipments/{equipmentId}/inspection-items', (params) => {
  const assigned = state.inspectionItems.filter(
    (row) => row.equipmentId === Number(params.equipmentId),
  );

  return {
    assigned,
    effective: assigned,
    resolvedFromLevelCode: assigned.length === 0 ? 'NONE' : 'EQUIPMENT',
  };
});

const ERP_CODE_SEEDS = {
  TRANS_TYPE: [
    ['I11', '정상 입고'],
    ['I44', '생산 입고'],
    ['O11', '정상 출고'],
    ['O44', '생산 출고'],
  ],
  COST_TYPE: [
    ['C10', '재료비'],
    ['C20', '노무비'],
    ['C30', '경비'],
  ],
  SL_TYPE: [
    ['S510', '자재 창고'],
    ['S520', '제품 창고'],
    ['S530', '반제품 창고'],
  ],
  UNIT: [
    ['EA', '개'],
    ['KG', '킬로그램'],
    ['M', '미터'],
    ['BOX', '박스'],
  ],
  SO_TYPE: [
    ['ESOA', '일반 수주'],
    ['ESOB', '수출 수주'],
  ],
  ORDER_TYPE: [
    ['NB', '일반 발주'],
    ['IM', '수입 발주'],
  ],
  SALE_GROUP: [
    ['S21', '국내 영업'],
    ['S22', '해외 영업'],
  ],
  PUR_GROUP: [
    ['P10', '원자재 구매'],
    ['P20', '부자재 구매'],
  ],
  ITEM_TYPE: [
    ['FINISHED', '완제품'],
    ['SEMI_FINISHED', '반제품'],
    ['PRODUCT', '제품'],
    ['MATERIAL', '원자재'],
  ],
  MASTER_VERSION_STATUS: [
    ['DRAFT', '작성 중'],
    ['ACTIVE', '사용 중'],
    ['RETIRED', '사용 종료'],
  ],
};
const ERP_GROUP_NAMES = {
  TRANS_TYPE: '입출고 유형',
  COST_TYPE: '원가 유형',
  SL_TYPE: '창고 유형',
  UNIT: '단위',
  SO_TYPE: '수주 유형',
  ORDER_TYPE: '발주 유형',
  SALE_GROUP: '영업 그룹',
  PUR_GROUP: '구매 그룹',
  ITEM_TYPE: '품목 유형',
  MASTER_VERSION_STATUS: 'BOM 상태',
};
for (const [group, values] of Object.entries(ERP_CODE_SEEDS)) {
  if (state.codeValues[group] === undefined || state.codeValues[group].length === 0) {
    state.codeValues[group] = values;
  }
}

on('GET', '/mdm/code-groups', (_p, query) => {
  const q = (query.get('q') ?? '').toLowerCase();
  const groups = Object.keys(state.codeValues)
    .sort()
    .map((groupCode, index) => ({
      codeGroupId: 3000 + index,
      groupCode,
      groupName: ERP_GROUP_NAMES[groupCode] ?? groupCode,
      description: null,
      isActive: groupCode !== 'SALE_GROUP',
    }))
    .filter(
      (group) =>
        q === '' ||
        group.groupCode.toLowerCase().includes(q) ||
        group.groupName.toLowerCase().includes(q),
    );
  return page(groups, query);
});

for (const [group, values] of Object.entries({
  SALES_ORDER_STATUS: [
    ['OPEN', '진행'],
    ['CLOSED', '완료'],
    ['CANCELLED', '취소'],
  ],
  PRODUCTION_ORDER_STATUS: [
    ['RELEASED', '지시'],
    ['IN_PROGRESS', '생산 중'],
    ['COMPLETED', '완료'],
  ],
  LOGISTICS_DOCUMENT_STATUS: [
    ['OPEN', '진행'],
    ['CLOSED', '완료'],
    ['CANCELLED', '취소'],
  ],
})) {
  if ((state.codeValues[group] ?? []).length === 0) state.codeValues[group] = values;
}
const inRange = (value, from, to) =>
  (from === null || from === '' || value >= from) && (to === null || to === '' || value <= to);
const ERP_SALES_ORDERS = [
  [7001, 'SO-2026-1102-0001', 4002, '2026-11-02', 'CLOSED', 2101, 50, 50],
  [7002, 'SO-2026-1105-0002', 4003, '2026-11-05', 'OPEN', 2102, 200, 80],
  [7003, 'SO-2026-1110-0003', 4002, '2026-11-10', 'OPEN', 2101, 120, 0],
  [7004, 'SO-2026-1114-0004', 4003, '2026-11-14', 'OPEN', 2003, 300, 120],
  [7005, 'SO-2026-1118-0005', 4002, '2026-11-18', 'CANCELLED', 2102, 40, 0],
  [7006, 'SO-2026-1121-0006', 4003, '2026-11-21', 'OPEN', 2101, 80, 0],
].map(
  ([
    salesOrderId,
    salesOrderNo,
    customerId,
    orderDate,
    statusCode,
    itemId,
    orderedQty,
    shippedQty,
  ]) => ({
    salesOrderId,
    salesOrderNo,
    erpSalesOrderNo: salesOrderNo.replace('SO-', 'ERP-SO-'),
    customerId,
    shipToPartnerId: customerId,
    orderDate,
    statusCode,
    lines: [
      {
        salesOrderLineId: salesOrderId * 10 + 1,
        lineNo: 1,
        itemId,
        orderedQty,
        uomId: 1001,
        requestedDeliveryDate: orderDate,
        shippedQty,
        erpStorageLocationCode: 'S520',
        cancelledAt: null,
      },
    ],
    versionNo: 1,
    erpOrderTypeCode: 'ESOA',
    erpMovementTypeCode: 'O11',
    erpSalesGroupCode: 'S21',
  }),
);
const soProgressMatches = (row, progress) => {
  const done =
    row.statusCode === 'CANCELLED' ||
    (row.lines ?? []).every(
      (each) => each.cancelledAt !== null || each.shippedQty >= each.orderedQty,
    );
  return progress === 'OPEN' ? !done : progress === 'COMPLETED' ? done : true;
};
on('GET', '/logistics/sales-orders', (_p, query) => {
  const needle = (query.get('q') ?? '').trim().toUpperCase();
  const customer = Number(query.get('customerId') ?? 0);
  const status = query.get('statusCode') ?? '';
  return page(
    ERP_SALES_ORDERS.filter(
      (row) =>
        soProgressMatches(row, query.get('progress')) &&
        (needle === '' || row.salesOrderNo.toUpperCase().includes(needle)) &&
        (customer === 0 || row.customerId === customer) &&
        (status === '' || row.statusCode === status) &&
        inRange(row.orderDate, query.get('orderDateFrom'), query.get('orderDateTo')),
    ),
    query,
  );
});
on(
  'GET',
  '/logistics/sales-orders/{salesOrderId}',
  (params) =>
    ERP_SALES_ORDERS.find((row) => row.salesOrderId === Number(params.salesOrderId)) ?? null,
);
const WO_BASE = {
  productionOrderId: 1001,
  productionOrderNo: '값',
  erpOrderNo: 'string',
  parentProductionOrderId: 1001,
  bomLevel: 1,
  businessUnitId: 1001,
  plantId: 1001,
  itemId: 1001,
  orderQty: 120,
  uomId: 1001,
  dueDate: '2026-08-11',
  statusCode: 'string',
  acknowledgedAt: '2026-08-11T09:12:00+09:00',
  acknowledgedBy: 1001,
  acknowledgeDecisionCode: 'APPLY',
  remarks: '값',
  versionNo: 1,
  expandedWorkOrderCount: 3,
  plannedWorkOrderCount: 3,
  autoPlan: { status: 'DONE', reasons: ['BOM_MISSING'] },
  worklistState: 'BEFORE_PLAN',
  worklistReasons: [{ code: 'DRAFT_PLAN_PENDING', workOrderCount: 1 }],
  masterDataReasons: ['BOM_DEFAULT_REQUIRED'],
  releasePendingWorkOrderCount: 1,
  liveWorkOrderCount: 2,
  confirmedPlanQty: 60,
  draftPlanQty: 30,
  remainingQty: 10,
  planStatusCode: 'UNPLANNED',
  itemGroupCode: 'ZZ400',
  itemGroupName: 'Resin',
  plannedStartDate: '2026-08-11',
  lastChange: {
    receivedAt: '2026-08-05T09:12:00+09:00',
    changedFields: [
      { field: 'ORDER_QTY', label: '수량', beforeText: '5000', afterText: '4000', beforeQty: 5000 },
    ],
  },
  erpOperationNo: '010',
  erpStorageLocationCode: 'S510',
  erpStorageWarehouse: { id: 1001, code: 'S510', name: '완제품창고' },
  erpReworkFlag: 'N',
};
const ERP_PRODUCTION_ORDERS = [
  [8001, 'WO-2026-1103-001', 2101, 100, '2026-11-03', 'COMPLETED'],
  [8002, 'WO-2026-1108-002', 2103, 200, '2026-11-08', 'COMPLETED'],
  [8003, 'WO-2026-1112-003', 2102, 150, '2026-11-12', 'IN_PROGRESS'],
  [8004, 'WO-2026-1117-004', 2104, 120, '2026-11-17', 'IN_PROGRESS'],
  [8005, 'WO-2026-1120-005', 2101, 80, '2026-11-20', 'RELEASED'],
  [8006, 'WO-2026-1124-006', 2103, 60, '2026-11-24', 'RELEASED'],
].map(([productionOrderId, productionOrderNo, itemId, orderQty, plannedStartDate, statusCode]) => ({
  ...WO_BASE,
  productionOrderId,
  productionOrderNo,
  erpOrderNo: productionOrderNo,
  parentProductionOrderId: null,
  itemId,
  orderQty,
  plannedStartDate,
  dueDate: plannedStartDate,
  statusCode,
  remarks: null,
}));
const woProgressMatches = (row, progress) =>
  progress === 'OPEN'
    ? row.statusCode !== 'COMPLETED'
    : progress === 'COMPLETED'
      ? row.statusCode === 'COMPLETED'
      : true;
on('GET', '/planning/production-orders', (_p, query) => {
  const needle = (query.get('q') ?? '').trim().toUpperCase();
  const item = Number(query.get('itemId') ?? 0);
  const status = query.get('statusCode') ?? '';
  return page(
    ERP_PRODUCTION_ORDERS.filter(
      (row) =>
        woProgressMatches(row, query.get('progress')) &&
        (needle === '' || row.productionOrderNo.toUpperCase().includes(needle)) &&
        (item === 0 || row.itemId === item) &&
        (status === '' || row.statusCode === status) &&
        inRange(
          row.plannedStartDate,
          query.get('plannedStartDateFrom'),
          query.get('plannedStartDateTo'),
        ),
    ),
    query,
  );
});

const DEPT_BASE = {
  departmentId: 1001,
  departmentCode: 'DEPT-P1',
  departmentName: '생산1팀',
  nameKo: '표시명',
  nameVi: 'Ten hien thi',
  parentDepartmentId: 1001,
  businessUnitId: 1001,
  isActive: true,
  sourceSystemCode: 'ERP',
};
const MOCK_DEPARTMENTS = [
  [1001, 'DEPT-P1', '생산1팀'],
  [1002, 'DEPT-P2', '생산2팀'],
  [1003, 'DEPT-QC', '품질팀'],
  [1004, 'DEPT-PU', '구매팀'],
  [1005, 'DEPT-LG', '물류팀'],
].map(([departmentId, departmentCode, departmentName]) => ({
  ...DEPT_BASE,
  departmentId,
  departmentCode,
  departmentName,
  nameKo: departmentName,
  parentDepartmentId: null,
}));
on('GET', '/mdm/departments', (_p, query) => page(MOCK_DEPARTMENTS, query));
const USER_BASE = {
  appUserId: 1001,
  loginId: 'hong.gd',
  userName: '표시명',
  departmentId: 1001,
  email: '문자열',
  phoneNumber: '84912345678',
  statusCode: 'ACTIVE',
  isActive: true,
};
const MOCK_USERS = [
  [1001, 'hong.gd', '홍길동', 1001, 'EMPLOYED'],
  [1002, 'kim.qc', '김품질', 1003, 'EMPLOYED'],
  [1003, 'lee.pu', '이구매', 1004, 'EMPLOYED'],
  [1004, 'park.lg', '박물류', 1005, 'EMPLOYED'],
  [1005, 'choi.p2', '최생산', 1002, 'ON_LEAVE'],
  [1006, 'jung.old', '정퇴사', 1001, 'RESIGNED'],
].map(([appUserId, loginId, userName, departmentId, statusCode]) => ({
  ...USER_BASE,
  appUserId,
  loginId,
  userName,
  departmentId,
  email: `${loginId}@example.com`,
  statusCode,
  isActive: statusCode !== 'RESIGNED',
}));
on('GET', '/app/users', (_p, query) => {
  const needle = (query.get('q') ?? '').trim().toLowerCase();
  const dept = Number(query.get('departmentId') ?? 0);
  const status = query.get('statusCode') ?? '';
  return page(
    MOCK_USERS.filter(
      (row) =>
        (needle === '' ||
          row.loginId.toLowerCase().includes(needle) ||
          row.userName.includes(needle)) &&
        (dept === 0 || row.departmentId === dept) &&
        (status === '' || row.statusCode === status) &&
        (bool(query, 'includeInactive') === true || row.isActive),
    ),
    query,
  );
});

const MOCK_HANDOVER_TYPES = [
  [
    'IQC_INSPECTION_REQUESTED',
    'IQC 수입검사',
    'Kiểm tra IQC',
    '입하 등록으로 IQC 의뢰가 생길 때(입하 1건에 1회)',
    'INBOUND_RECEIPT',
  ],
  [
    'PUTAWAY_REQUESTED',
    '적치',
    'Cất hàng',
    '입고 처리로 적치 지시가 생길 때(입고 1건마다)',
    'GOODS_RECEIPT',
  ],
  [
    'MATERIAL_PICKING_REQUESTED',
    '자재 출고 피킹',
    'Lấy nguyên vật liệu xuất kho',
    '출고 요청으로 피킹 지시가 생길 때(피킹 지시마다)',
    'PICKING_ORDER',
  ],
  [
    'STOCK_TRANSFER_ARRIVAL_PENDING',
    '창고 이동 도착',
    'Xác nhận đến kho chuyển',
    '창고 이동이 등록(반출)될 때',
    'STOCK_TRANSFER',
  ],
  ['WORK_ORDER_RELEASED', '작업 시작', 'Bắt đầu sản xuất', '일반 W/O 가 배포될 때', 'WORK_ORDER'],
  [
    'EMERGENCY_WORK_ORDER_RELEASED',
    '긴급 W/O',
    'W/O khẩn cấp',
    '긴급 W/O 가 배포될 때',
    'WORK_ORDER',
  ],
  [
    'REWORK_WORK_ORDER_CREATED',
    '재작업 실적',
    'Kết quả làm lại',
    '부적합 처분으로 재작업 W/O 가 생길 때',
    'WORK_ORDER',
  ],
  [
    'OQC_INSPECTION_REQUESTED',
    'OQC 출하검사',
    'Kiểm tra OQC',
    '출하지시 등록으로 OQC 의뢰가 생길 때(출하지시 1건에 1회)',
    'SHIPMENT_REQUEST',
  ],
  [
    'SHIPMENT_PICKING_REQUESTED',
    '제품 출하 피킹',
    'Lấy hàng xuất thành phẩm',
    '출하지시가 공장이 정해진 채 등록되거나 공장이 처음 정해질 때',
    'SHIPMENT_REQUEST',
  ],
].map(([alertTypeCode, name, nameVi, description, targetTypeCode]) => ({
  alertTypeCode,
  name,
  nameVi,
  description,
  targetTypeCode,
}));
on('GET', '/app/handover-alert-types', () => ({ items: MOCK_HANDOVER_TYPES }));
let mockZalo = {
  appId: '1234567890',
  secretKeySet: true,
  refreshTokenSet: true,
  status: 'REAUTH_REQUIRED',
  accessTokenExpiresAt: '2026-10-21T07:30:00Z',
  lastRefreshedAt: '2026-10-21T07:30:00Z',
  lastErrorCode: '-124',
  lastErrorMessage: 'Access token is invalid',
  paramMaxLength: 100,
  templates: [{ eventCode: 'string', templateId: '231234' }],
  handoverTemplates: MOCK_HANDOVER_TYPES.map((type) => ({
    alertTypeCode: type.alertTypeCode,
    templateId: null,
  })),
  deliveryEnabled: false,
};
let mockZaloVersion = 1;
const zaloTag = () => ({ ETag: `"zalo-v${String(mockZaloVersion)}"` });
on('GET', '/app/zalo-connection', () => ({ status: 200, created: mockZalo, headers: zaloTag() }));
on('PUT', '/app/zalo-connection', (_p, _q, body) => {
  mockZalo = {
    ...mockZalo,
    appId: body.appId ?? mockZalo.appId,
    secretKeySet: body.secretKey === undefined ? mockZalo.secretKeySet : true,
    refreshTokenSet: body.refreshToken === undefined ? mockZalo.refreshTokenSet : true,
    paramMaxLength: body.paramMaxLength ?? mockZalo.paramMaxLength,
    templates: body.templates ?? mockZalo.templates,
    handoverTemplates: body.handoverTemplates ?? mockZalo.handoverTemplates,
  };
  mockZaloVersion += 1;
  return { status: 200, created: mockZalo, headers: zaloTag() };
});
const NO_PHONE_USER_IDS = new Set([1004]);
const recipientOf = (userId) => {
  const user = MOCK_USERS.find((row) => row.appUserId === userId);
  const department = MOCK_DEPARTMENTS.find((row) => row.departmentId === user?.departmentId);
  return {
    userId,
    loginId: user?.loginId ?? `user${String(userId)}`,
    name: user?.userName ?? `사용자 ${String(userId)}`,
    departmentName: department?.departmentName ?? null,
    active: user?.isActive ?? true,
    hasPhone: !NO_PHONE_USER_IDS.has(userId),
  };
};
on('GET', '/app/notification-settings/recipient-candidates', (_p, query) => {
  const needle = (query.get('q') ?? '').trim().toLowerCase();
  return page(
    MOCK_USERS.filter(
      (row) =>
        row.isActive &&
        (needle === '' || row.loginId.toLowerCase().includes(needle) || row.userName.includes(needle)),
    ).map((row) => {
      const recipient = recipientOf(row.appUserId);
      return {
        appUserId: row.appUserId,
        loginId: row.loginId,
        userName: row.userName,
        departmentName: recipient.departmentName,
        hasPhone: recipient.hasPhone,
      };
    }),
    query,
  );
});
const handoverSettings = new Map([
  ['1001:IQC_INSPECTION_REQUESTED', { enabled: true, zaloEnabled: true, userIds: [1001], version: 1 }],
]);
const handoverDetail = (plantId, code) => {
  const row = handoverSettings.get(`${String(plantId)}:${code}`);
  const body = {
    plantId,
    alertTypeCode: code,
    enabled: row?.enabled ?? false,
    zaloEnabled: row?.zaloEnabled ?? false,
    recipients: (row?.userIds ?? []).map(recipientOf),
  };
  return row === undefined
    ? { status: 200, created: body }
    : { status: 200, created: body, headers: { ETag: `"handover-${String(plantId)}-${code}-v${String(row.version)}"` } };
};
on('GET', '/app/handover-alert-settings', (_p, query) => {
  const plantId = Number(query.get('plantId') ?? 0);
  const plant = state.plants.find((row) => row.plantId === plantId);
  const items = [...handoverSettings.entries()]
    .filter(([key]) => key.startsWith(`${String(plantId)}:`))
    .map(([key, row]) => {
      const recipients = row.userIds.map(recipientOf);
      return {
        alertTypeCode: key.slice(key.indexOf(':') + 1),
        enabled: row.enabled,
        zaloEnabled: row.zaloEnabled,
        recipientCount: recipients.length,
        noPhoneCount: recipients.filter((item) => !item.hasPhone).length,
        inactiveCount: recipients.filter((item) => !item.active).length,
      };
    });
  return { plantId, plantName: plant?.plantName ?? '', zaloStatus: mockZalo.status, items };
});
on('GET', '/app/handover-alert-settings/{plantId}/{alertTypeCode}', ({ plantId, alertTypeCode }) =>
  handoverDetail(Number(plantId), alertTypeCode),
);
on('PUT', '/app/handover-alert-settings/{plantId}/{alertTypeCode}', ({ plantId, alertTypeCode }, _q, body) => {
  const key = `${plantId}:${alertTypeCode}`;
  const previous = handoverSettings.get(key);
  handoverSettings.set(key, {
    enabled: body.enabled === true,
    zaloEnabled: body.enabled === true && body.zaloEnabled === true,
    userIds: body.recipientUserIds ?? [],
    version: (previous?.version ?? 0) + 1,
  });
  return handoverDetail(Number(plantId), alertTypeCode);
});
const notificationSettings = new Map([
  ['1001:string', { enabled: true, zaloEnabled: false, userIds: [1001], version: 1 }],
]);
const notificationDetail = (departmentId, eventCode) => {
  const row = notificationSettings.get(`${String(departmentId)}:${eventCode}`);
  const body = {
    departmentId,
    eventCode,
    enabled: row?.enabled ?? false,
    zaloEnabled: row?.zaloEnabled ?? false,
    recipients: (row?.userIds ?? []).map((userId) => {
      const recipient = recipientOf(userId);
      return {
        appUserId: userId,
        loginId: recipient.loginId,
        userName: recipient.name,
        departmentName: recipient.departmentName,
        active: recipient.active,
        hasPhone: recipient.hasPhone,
      };
    }),
  };
  return row === undefined
    ? { status: 200, created: body }
    : { status: 200, created: body, headers: { ETag: `"notify-${String(departmentId)}-${eventCode}-v${String(row.version)}"` } };
};
on('GET', '/app/notification-settings', (_p, query) => {
  const departmentId = Number(query.get('departmentId') ?? 0);
  const department = MOCK_DEPARTMENTS.find((row) => row.departmentId === departmentId);
  const items = [...notificationSettings.entries()]
    .filter(([key]) => key.startsWith(`${String(departmentId)}:`))
    .map(([key, row]) => {
      const recipients = row.userIds.map(recipientOf);
      return {
        eventCode: key.slice(key.indexOf(':') + 1),
        enabled: row.enabled,
        zaloEnabled: row.zaloEnabled,
        recipientCount: recipients.length,
        noPhoneCount: recipients.filter((item) => !item.hasPhone).length,
      };
    });
  return { departmentId, departmentName: department?.departmentName ?? '', zaloStatus: mockZalo.status, items };
});
on('GET', '/app/notification-settings/{departmentId}/{eventCode}', ({ departmentId, eventCode }) =>
  notificationDetail(Number(departmentId), eventCode),
);
on('PUT', '/app/notification-settings/{departmentId}/{eventCode}', ({ departmentId, eventCode }, _q, body) => {
  const key = `${departmentId}:${eventCode}`;
  const previous = notificationSettings.get(key);
  notificationSettings.set(key, {
    enabled: body.enabled === true,
    zaloEnabled: body.zaloEnabled === true,
    userIds: body.recipientUserIds ?? [],
    version: (previous?.version ?? 0) + 1,
  });
  return notificationDetail(Number(departmentId), eventCode);
});
on('GET', '/mdm/code-values', (_p, query) => {
  const group = query.get('codeGroupCode') ?? '';
  const values = state.codeValues[group] ?? [];

  return page(
    values.map(([code, name, nameVi], index) => ({
      codeValueId: 20000 + index,
      codeGroupId: 2000,
      codeGroupCode: group,
      code,
      codeName: name,
      nameKo: name,
      nameVi: nameVi ?? null,
      displayOrder: index + 1,
      isActive: true,
    })),
    query,
  );
});

const TERMINALS = {
  1001: {
    terminalCode: 'POP-A-01',
    equipmentId: 5001,
    equipmentCode: 'PRS-01',
    equipmentName: '프레스 1호기',
  },
  1002: {
    terminalCode: 'POP-A-02',
    equipmentId: 5002,
    equipmentCode: 'EQ-03',
    equipmentName: '사출기 3호',
  },
};

on('GET', '/mdm/terminals/{terminalId}', (params) => {
  const known = TERMINALS[Number(params.terminalId)];

  if (known === undefined) {
    return {
      status: 401,
      created: { code: 'TERMINAL_NOT_FOUND', message: '등록된 단말이 아닙니다.' },
    };
  }

  return {
    terminalId: Number(params.terminalId),
    ...known,
    terminalTypeCode: 'POP',
    plantId: 1001,
    locationId: 1001,
    statusCode: 'ACTIVE',
    isActive: true,
    tokenIssuedAt: '2026-08-13T09:12:00+09:00',
    tokenVersion: 3,
    versionNo: 1,
  };
});

on('POST', '/mdm/terminals/{terminalId}:confirm-registration', (params) => {
  const terminalId = Number(params.terminalId);

  if (TERMINALS[terminalId] === undefined) {
    return {
      status: 401,
      created: { code: 'TERMINAL_NOT_FOUND', message: '등록된 단말이 아닙니다.' },
    };
  }

  return {
    terminalId,
    tokenVersion: 3,
    registrationStatusCode: 'REGISTERED',
    registrationConfirmedAt: new Date().toISOString(),
  };
});

on('GET', '/mdm/terminals/{terminalId}/accessible-screens', () => ({
  screenCodes: [
    'P-01-01',
    'P-01-02',
    'P-02-01',
    'P-02-03',
    'P-02-04',
    'P-02-08',
    'P-02-09',
    'P-02-10',
    'P-02-11',
    'P-02-12',
    'P-02-13',
    'P-02-14',
    'P-04-03',
    'P-04-06',
    'P-05-01',
    'P-05-02',
    'P-05-03',
    'P-06-01',
    'P-06-02',
    'P-02-17',
    'P-06-04',
    'P-04-09',
    'P-04-10',
  ],
}));

on('GET', '/mdm/terminals/{terminalId}/processes', () => ({
  items: [
    {
      processId: 1001,
      processName: '사출',
      canStartWork: true,
      canCompleteWork: true,
      canInputMaterial: true,
      canInputResult: true,
      canInputInspection: true,
      canPrintLabel: true,
      canCancelInput: true,
      canReturnMaterial: true,
    },
  ],
}));

on('GET', '/trace/lots', (_p, query) => {
  const completed = bool(query, 'completed');
  const heldOnly = bool(query, 'heldOnly');
  const currentOnly = bool(query, 'currentOnly');
  const workOrderId = num(query, 'workOrderId');
  const includeProgress = bool(query, 'withProgress') === true;

  if (currentOnly === true && workOrderId === null) {
    return {
      status: 400,
      created: {
        code: 'WORK_ORDER_REQUIRED',
        message: '현재 생산 LOT 조회에는 작업 지시가 필요합니다.',
        errors: [],
      },
    };
  }

  let lots = keep(state.lots, [
    byText(query, 'lotNo', 'lotNo'),
    contains(query, 'q', 'lotNo'),
    byNum(query, 'itemId', 'itemId'),
    byText(query, 'lotTypeCode', 'lotTypeCode'),
    byText(query, 'statusCode', 'statusCode'),
    (row) =>
      workOrderId === null || (row.sourceTypeCode === 'WORK_ORDER' && row.sourceId === workOrderId),
    (row) => completed === null || (row.completedAt !== null) === completed,
    (row) => heldOnly === null || row.held === heldOnly,
  ]);

  if (currentOnly === true) {
    lots = lots
      .filter(
        (row) =>
          row.lotTypeCode === 'PRODUCTION' &&
          row.completedAt === null &&
          (row.lifecycleStatusCode === 'WAITING' || row.lifecycleStatusCode === 'ACTIVE'),
      )
      .sort(
        (left, right) =>
          (left.workOrderSequenceNo ?? Number.MAX_SAFE_INTEGER) -
          (right.workOrderSequenceNo ?? Number.MAX_SAFE_INTEGER),
      )
      .slice(0, 1);
  }

  return page(lots.map(includeProgress ? withProgress : withoutProgress), query);
});

on('GET', '/trace/lots/{lotId}', (params) => {
  const lot = state.lots.find((each) => each.lotId === Number(params.lotId));

  return lot === undefined
    ? null
    : {
        status: 200,
        created: {
          lot: withProgress(lot),
          externalIdentifiers: [],
          holds: state.holds.filter((hold) => hold.lotId === lot.lotId && hold.releasedAt === null),
        },
        headers: { ETag: resourceEtag('lot', lot.lotId, lotVersions) },
      };
});

on('POST', '/trace/lots/{lotId}:complete', (params, _q, body, headers) => {
  const lot = state.lots.find((each) => each.lotId === Number(params.lotId));
  if (lot === undefined) return null;

  return idempotent(`trace.lots:${params.lotId}:complete`, headers, () => {
    if (body?.businessDate === undefined || body?.occurredAt === undefined) {
      return {
        status: 400,
        created: {
          code: 'BUSINESS_DATE_REQUIRED',
          message: '영업일과 발생 시각이 필요합니다.',
          errors: [],
        },
      };
    }

    if (
      headers['if-match'] !== undefined &&
      !matchesEtag(headers, resourceEtag('lot', lot.lotId, lotVersions))
    ) {
      return conflict();
    }

    if (lot.completedAt !== null) {
      return {
        status: 409,
        created: {
          code: 'LOT_ALREADY_COMPLETED',
          message: '이미 완료된 생산 LOT 입니다.',
          errors: [],
        },
      };
    }

    lot.completedAt = body.occurredAt;
    bumpVersion(lotVersions, lot.lotId);

    return {
      status: 200,
      created: withProgress(lot),
      headers: { ETag: resourceEtag('lot', lot.lotId, lotVersions) },
    };
  });
});

on('GET', '/trace/lots/{lotId}/holds', (params, query) =>
  page(
    state.holds.filter((hold) => hold.lotId === Number(params.lotId) && hold.releasedAt === null),
    query,
  ),
);

const lotQualityStatus = (lot) => {
  const balances = state.balances.filter((balance) => balance.lotId === lot.lotId);
  const openHolds = state.holds.filter(
    (hold) => hold.lotId === lot.lotId && hold.releasedAt === null,
  );
  const onHandQty = balances.reduce((sum, balance) => sum + balance.onHandQty, 0);
  const fullyHeld = openHolds.some((hold) => hold.holdQty === null);
  const heldQty = fullyHeld
    ? onHandQty
    : Math.min(
        onHandQty,
        openHolds.reduce((sum, hold) => sum + (hold.holdQty ?? 0), 0),
      );
  const latestHold = [...openHolds].sort((a, b) => b.heldAt.localeCompare(a.heldAt))[0];

  return {
    lotId: lot.lotId,
    lotNo: lot.lotNo,
    itemId: lot.itemId,
    lotTypeCode: lot.lotTypeCode,
    lotStatusCode: lot.statusCode,
    versionNo: 1,
    warehouseId: balances[0]?.warehouseId ?? null,
    locationId: balances[0]?.locationId ?? null,
    onHandQty,
    heldQty,
    availableQty: onHandQty - heldQty,
    uomId: lot.uomId,
    openHoldCount: openHolds.length,
    fullyHeld: openHolds.length > 0 && heldQty >= onHandQty,
    latestTransitionAt: latestHold?.heldAt ?? lot.manufacturedAt ?? null,
    latestReasonCode: latestHold?.reasonCode ?? null,
  };
};

const lotQualityRows = (query) =>
  keep(state.lots.map(lotQualityStatus), [
    byText(query, 'lotTypeCode', 'lotTypeCode'),
    byText(query, 'lotStatusCode', 'lotStatusCode'),
    byNum(query, 'itemId', 'itemId'),
    byNum(query, 'warehouseId', 'warehouseId'),
    byNum(query, 'locationId', 'locationId'),
    contains(query, 'q', 'lotNo'),
  ]);

const LOT_QUALITY_SORTS = {
  lotNoAsc: (a, b) => a.lotNo.localeCompare(b.lotNo),
  lotNoDesc: (a, b) => b.lotNo.localeCompare(a.lotNo),
  itemAsc: (a, b) => a.itemId - b.itemId,
  itemDesc: (a, b) => b.itemId - a.itemId,
  latestTransitionAsc: (a, b) =>
    (a.latestTransitionAt ?? '').localeCompare(b.latestTransitionAt ?? ''),
  latestTransitionDesc: (a, b) =>
    (b.latestTransitionAt ?? '').localeCompare(a.latestTransitionAt ?? ''),
};

on('GET', '/quality/lot-statuses', (_p, query) => {
  const sort = LOT_QUALITY_SORTS[query.get('sort') ?? ''] ?? LOT_QUALITY_SORTS.latestTransitionDesc;
  const sizeAsked = query.get('size');
  const sized = new URLSearchParams(query);
  if (sizeAsked === null) sized.set('size', '50');

  return page(lotQualityRows(query).sort(sort), sized);
});

on('GET', '/quality/lot-status-summary', (_p, query) => {
  const counts = new Map();
  for (const row of lotQualityRows(query)) {
    const key = `${row.lotStatusCode}|${row.lotTypeCode}`;
    const count = counts.get(key) ?? {
      statusCode: row.lotStatusCode,
      lotTypeCode: row.lotTypeCode,
      lotCount: 0,
    };
    count.lotCount += 1;
    counts.set(key, count);
  }

  for (const [statusCode] of state.codeValues.LOT_STATUS ?? []) {
    if (![...counts.values()].some((count) => count.statusCode === statusCode)) {
      counts.set(statusCode, { statusCode, lotCount: 0 });
    }
  }

  return { counts: [...counts.values()], asOf: new Date().toISOString(), outOfScopeCount: 0 };
});

on('GET', '/trace/serial-numbers', (_p, query) =>
  page(keep(state.serialNumbers, [byNum(query, 'lotId', 'lotId')]), query),
);

on('POST', '/trace/serial-numbers', (_p, _q, body) => {
  const lot = state.lots.find((row) => row.lotId === body?.lotId);
  if (lot === undefined) return null;

  const quantity = Number(body?.quantity ?? 0);
  const made = Array.from({ length: quantity }, () => {
    const serial = {
      serialNumberId: newId(),
      serialNo: `SN-${String(lot.lotNo)}-${String(state.serialNumbers.length + 1).padStart(4, '0')}`,
      itemId: lot.itemId,
      lotId: lot.lotId,
      statusCode: 'ACTIVE',
      producedAt: body?.producedAt ?? new Date().toISOString(),
    };
    state.serialNumbers.push(serial);

    return serial;
  });

  return { created: { items: made, issuedCount: made.length }, status: 201 };
});

const targetIds = (query) =>
  query
    .getAll('targetIds')
    .flatMap((value) => value.split(','))
    .map(Number)
    .filter(Number.isFinite);

on('GET', '/app/document-issues/summary', (_params, query) => {
  const targetTypeCode = query.get('targetTypeCode');
  const documentTypeCode = query.get('documentTypeCode');

  return {
    items: targetIds(query).map((targetId) => {
      const issues = state.documentIssues.filter(
        (issue) =>
          issue.targetId === targetId &&
          issue.targetTypeCode === targetTypeCode &&
          issue.documentTypeCode === documentTypeCode,
      );
      const last = issues.at(-1);

      return {
        targetTypeCode,
        targetId,
        issueCount: issues.length,
        ...(last === undefined
          ? {}
          : {
              lastIssueSeq: last.issueSeq,
              lastIssuedAt: last.issuedAt,
              lastPrintOutcome: last.printOutcome,
            }),
      };
    }),
  };
});

on('GET', '/app/document-issues', (_params, query) => {
  const documentTypeCode = query.get('documentTypeCode');
  const targetTypeCode = query.get('targetTypeCode');
  const targetId = num(query, 'targetId');
  const lotId = num(query, 'lotId');

  const items = state.documentIssues
    .filter(
      (issue) =>
        (documentTypeCode === null || issue.documentTypeCode === documentTypeCode) &&
        (targetTypeCode === null || issue.targetTypeCode === targetTypeCode) &&
        (targetId === null || issue.targetId === targetId) &&
        (lotId === null || issue.lotId === lotId),
    )
    .map((issue) => {
      const lot = state.lots.find((row) => row.lotId === (issue.lotId ?? issue.targetId));

      return {
        ...issue,
        lotNo: lot?.lotNo ?? null,
        target: {
          targetTypeCode: issue.targetTypeCode,
          targetId: issue.targetId,
          displayName: lot?.lotNo ?? String(issue.targetId),
        },
      };
    });

  return page(items, query);
});

on('POST', '/app/document-issues', (_params, _query, body, headers) =>
  idempotent('app.document-issues:create', headers, () => {
    const items = (body?.targets ?? []).map((target) => {
      const lot = state.lots.find((row) => row.lotId === (target.lotId ?? target.targetId));
      const location = state.locations.find((row) => row.locationId === target.targetId);
      const issueSeq =
        state.documentIssues.filter(
          (issue) =>
            issue.targetId === target.targetId &&
            issue.targetTypeCode === target.targetTypeCode &&
            issue.documentTypeCode === body.documentTypeCode,
        ).length + 1;
      const issue = {
        documentIssueLogId: newId(),
        documentTypeCode: body.documentTypeCode,
        targetTypeCode: target.targetTypeCode,
        targetId: target.targetId,
        lotId: target.lotId,
        lotNo: lot?.lotNo ?? null,
        issueSeq,
        reissueReasonCode: issueSeq > 1 ? body.reissueReasonCode : null,
        issuedBy: 1001,
        issuedByName: '샘플 작업자',
        issuedAt: new Date().toISOString(),
        printOutcome: 'PENDING',
      };
      state.documentIssues.push(issue);

      return {
        ...issue,
        target: {
          targetTypeCode: target.targetTypeCode,
          targetId: target.targetId,
          displayName: location?.locationCode ?? lot?.lotNo ?? String(target.targetId),
        },
      };
    });

    return { created: { items, issuedCount: items.length }, status: 201 };
  }),
);

const labelDateTime = (value) => {
  const at = value === undefined ? new Date() : new Date(value);
  const pad = (part) => String(part).padStart(2, '0');

  return (
    `${pad(at.getFullYear() % 100)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ` +
    `${pad(at.getHours())}:${pad(at.getMinutes())}`
  );
};

const ascii = (value, fallback) => {
  const text = String(value ?? '').trim();
  return text !== '' && /^[\x20-\x7e]+$/.test(text) ? text : fallback;
};

const garbled = (value, fallback) => {
  const text = String(value ?? '').trim();

  if (text === '') return fallback;

  return [...text].map((character) => (/[\x20-\x7e]/.test(character) ? character : '?')).join('');
};

const itemOf = (itemId) => state.items.find((row) => row.itemId === itemId);
const uomOf = (uomId) => state.uoms.find((row) => row.uomId === uomId);

const issueQtyOf = (issue) => {
  if (issue?.targetTypeCode !== 'GOODS_ISSUE_LINE') return null;

  const line = state.goodsIssueLines.find((row) => row.goodsIssueLineId === Number(issue.targetId));

  return line?.issueQty ?? null;
};

const lotValues = (issue) => {
  const lot =
    state.lots.find((row) => row.lotId === issue.lotId) ??
    state.lots.find((row) => row.lotId === issue.targetId);
  const item = itemOf(lot?.itemId);

  return {
    type: ascii(lot?.lotTypeCode === 'MATERIAL' ? 'RAW' : 'WIP', 'WIP'),
    status: ascii(lot?.statusCode, 'OK'),
    partNo: ascii(item?.itemCode, 'SAMPLE-INJ-0001'),
    partName: ascii(item?.labelName, ascii(item?.itemCode, 'SAMPLE PART')),
    lotNo: ascii(lot?.lotNo, 'SAMPLE-LOT-0002'),
    qty: `${Number(issueQtyOf(issue) ?? lot?.initialQty ?? 1000).toLocaleString('en-US')} ${ascii(uomOf(lot?.uomId)?.uomCode, 'EA')}`,
    mfgDt: labelDateTime(lot?.manufacturedAt ?? issue.issuedAt),
    seed: issue.documentIssueLogId,
  };
};

const locationValues = (issue) => {
  const location = state.locations.find((row) => row.locationId === issue.targetId);
  const warehouse = state.warehouses.find((row) => row.warehouseId === location?.warehouseId);

  return {
    code: ascii(location?.locationCode, 'SAMPLE-LOCATION'),
    name: garbled(location?.locationName, ascii(location?.locationCode, 'LOCATION')),
    warehouse: ascii(warehouse?.warehouseCode, 'SAMPLE-WAREHOUSE'),
    issueSeq: issue.issueSeq ?? 1,
    issuedAt: labelDateTime(issue.issuedAt),
    seed: issue.documentIssueLogId,
  };
};

on('GET', '/app/printers', () => {
  const name = process.env.POP_MOCK_PRINTER ?? '샘플 라벨 프린터 A';

  return {
    items: [
      {
        printerName: name,
        displayName: name,
        status: 'READY',
        statusMessage: '대기 중',
        isDefault: true,
        supportedDocumentTypeCodes: [
          'MATERIAL_LOT_LABEL',
          'GOODS_ISSUE_QR',
          'PRODUCTION_LOT_LABEL',
          'IDENTIFICATION_TAG',
          'LOCATION_LABEL',
        ],
      },
    ],
  };
});

on('GET', '/app/document-issues/{documentIssueLogId}/rendition', (params, query) => {
  const format = query.get('format') ?? 'png';

  if (format !== 'png' && format !== 'tspl') {
    return {
      status: 415,
      created: { code: 'UNSUPPORTED_FORMAT', message: '씨앗은 png · tspl 만 냅니다.' },
    };
  }

  const issue = state.documentIssues.find(
    (row) => row.documentIssueLogId === Number(params.documentIssueLogId),
  );
  const target = issue ?? {
    documentIssueLogId: Number(params.documentIssueLogId) || 1,
    documentTypeCode: null,
    issuedAt: new Date().toISOString(),
  };

  const isLocation = target.documentTypeCode === 'LOCATION_LABEL';

  if (format === 'tspl') {
    const commands = isLocation
      ? renderLocationTspl(locationValues(target))
      : renderLotTspl(lotValues(target));

    return {
      binary: {
        contentType: 'application/octet-stream',
        bytes: Buffer.from(commands, 'ascii'),
      },
    };
  }

  const canvas = isLocation
    ? renderLocationLabel(locationValues(target))
    : renderLotLabel(lotValues(target));

  return { binary: { contentType: 'image/png', bytes: toPng(canvas) } };
});

on('POST', '/app/document-issues/{documentIssueLogId}:report-print', (params, _query, body) => {
  const issue = state.documentIssues.find(
    (row) => row.documentIssueLogId === Number(params.documentIssueLogId),
  );
  if (issue === undefined) return null;

  issue.printOutcome = body?.outcome ?? 'FAILED';
  return { issue };
});

on('GET', '/inventory/balances', (_p, query) =>
  page(
    keep(state.balances, [
      byNum(query, 'lotId', 'lotId'),
      byNum(query, 'itemId', 'itemId'),
      byNum(query, 'warehouseId', 'warehouseId'),
      byNum(query, 'locationId', 'locationId'),
      (row) => bool(query, 'includeZero') === true || row.onHandQty !== 0,
    ]),
    query,
  ),
);

on('GET', '/logistics/purchase-orders', (_p, query) =>
  page(
    keep(state.purchaseOrders, [
      byText(query, 'statusCode', 'statusCode'),
      contains(query, 'q', 'purchaseOrderNo'),
    ])
      .filter((each) =>
        query.get('progress') === 'OPEN'
          ? each.receiptStatusCode !== 'COMPLETED' && each.receiptStatusCode !== 'CANCELLED'
          : query.get('progress') === 'COMPLETED'
            ? each.receiptStatusCode === 'COMPLETED' || each.receiptStatusCode === 'CANCELLED'
            : true,
      )
      .sort((a, b) => {
        const [key = 'orderDate', direction = 'desc'] = String(query.get('sort') ?? 'orderDate,desc').split(',');
        const x = String(a[key] ?? '');
        const y = String(b[key] ?? '');
        return (x < y ? -1 : x > y ? 1 : 0) * (direction === 'asc' ? 1 : -1);
      })
      .map((each) => ({ ...each, inboundStageCounts: {} })),
    query,
  ),
);

on('GET', '/logistics/purchase-orders/{purchaseOrderId}', (params) => {
  const purchaseOrderId = Number(params.purchaseOrderId);
  const purchaseOrder = state.purchaseOrders.find(
    (each) => each.purchaseOrderId === purchaseOrderId,
  );

  return purchaseOrder === undefined
    ? null
    : {
        purchaseOrder,
        lines: state.purchaseOrderLines.filter((line) => line.purchaseOrderId === purchaseOrderId),
      };
});

on('GET', '/logistics/purchase-orders/{purchaseOrderId}/lines', (params) => ({
  items: state.purchaseOrderLines.filter(
    (line) => line.purchaseOrderId === Number(params.purchaseOrderId),
  ),
}));

on('GET', '/logistics/inbound-receipts', (_p, query) => {
  const supplierLotMissing = bool(query, 'supplierLotMissing');

  return page(
    keep(state.inboundReceipts, [
      byNum(query, 'supplierId', 'supplierId'),
      contains(query, 'q', 'inboundReceiptNo'),
      (row) =>
        supplierLotMissing === null ||
        state.inboundReceiptLines.some(
          (line) =>
            line.inboundReceiptId === row.inboundReceiptId &&
            line.supplierLotMissing === supplierLotMissing,
        ),
    ]),
    query,
  );
});

on('GET', '/logistics/inbound-receipts/{inboundReceiptId}/lines', (params, query) => {
  const supplierLotMissing = bool(query, 'supplierLotMissing');
  const labelIssued = bool(query, 'labelIssued');

  return {
    items: state.inboundReceiptLines.filter(
      (line) =>
        line.inboundReceiptId === Number(params.inboundReceiptId) &&
        (supplierLotMissing === null || line.supplierLotMissing === supplierLotMissing) &&
        (labelIssued === null || line.labelIssued === labelIssued),
    ),
  };
});

const MATERIAL_LOT_SEGMENT = /^[\x20-\x7E]+$/;

const parseMaterialLotNo = (value) => {
  const parts = String(value ?? '').split('|');

  if (parts.length !== 5) return null;

  const [itemCode, qty, date, supplierCode, serial] = parts;
  const ymd = /^(\d{2})(\d{2})(\d{2})$/.exec(date);
  const at = ymd && new Date(Date.UTC(2000 + Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])));
  const realDate =
    at !== null && at.getUTCMonth() === Number(ymd[2]) - 1 && at.getUTCDate() === Number(ymd[3]);

  return MATERIAL_LOT_SEGMENT.test(itemCode) &&
    MATERIAL_LOT_SEGMENT.test(supplierCode) &&
    /^\d+(\.\d+)?$/.test(qty) &&
    realDate &&
    /^\d{4}$/.test(serial) &&
    serial !== '0000'
    ? { itemCode, qty, date, supplierCode }
    : null;
};

const normalizeLotQty = (qty) => Number(qty).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');

const nextMaterialLotNo = (body) => {
  const item = state.items.find((row) => row.itemId === body?.itemId);
  const line = state.inboundReceiptLines.find((row) => row.inboundReceiptLineId === body?.sourceId);
  const receipt = state.inboundReceipts.find(
    (row) => row.inboundReceiptId === line?.inboundReceiptId,
  );
  const supplier = state.partners.find((row) => row.partnerId === receipt?.supplierId);
  const date = String(body?.businessDate ?? state.today)
    .replace(/-/g, '')
    .slice(2);
  const prefix = `${[
    item?.itemCode ?? 'UNKNOWN',
    normalizeLotQty(line?.receivedQty ?? body?.initialQty),
    date,
    supplier?.partnerCode ?? 'UNKNOWN',
  ].join('|')}|`;
  const serial =
    state.lots.reduce((max, lot) => {
      const suffix = String(lot.lotNo).slice(prefix.length);
      return String(lot.lotNo).startsWith(prefix) && /^\d{4}$/.test(suffix)
        ? Math.max(max, Number(suffix))
        : max;
    }, 0) + 1;

  return serial > 9999 ? null : `${prefix}${String(serial).padStart(4, '0')}`;
};

on('POST', '/trace/lots', (_p, _q, body) => {
  const lotNo = body?.numberSourceCode === 'MES' ? nextMaterialLotNo(body) : body?.lotNo;

  if (lotNo === null) {
    return {
      status: 409,
      created: {
        conflictCause: 'user',
        message: '같은 제품코드·수량·날짜·공급사로는 번호를 더 매길 수 없습니다.',
      },
    };
  }

  if (
    body?.numberSourceCode === 'SUPPLIER' &&
    state.lots.some((lot) => lot.lotNo === lotNo && lot.plantId === body?.plantId)
  ) {
    return {
      status: 400,
      created: {
        code: 'DUPLICATE_LOT_NO',
        message: '이미 등록된 LOT 번호입니다.',
        errors: [],
      },
    };
  }

  const lotId = newId();
  const created = {
    lotId,
    lotNo,
    itemId: body?.itemId,
    lotTypeCode: body?.lotTypeCode,
    plantId: body?.plantId,
    initialQty: body?.initialQty,
    currentQty: body?.initialQty,
    uomId: body?.uomId,
    sourceTypeCode: body?.sourceTypeCode,
    sourceId: body?.sourceId,
    lifecycleStatusCode: null,
    workOrderSequenceNo: null,
    workOrderLotCount: null,
    statusCode: 'INSPECTION_PENDING',
    completedAt: null,
  };

  state.lots.push(created);

  const line = state.inboundReceiptLines.find(
    (each) => each.inboundReceiptLineId === body?.sourceId,
  );

  if (line !== undefined) {
    line.lotId = lotId;
    line.supplierLotNo = lotNo;
  }

  return { status: 201, created: { lot: created, externalIdentifiers: [], holds: [] } };
});

const registerInboundReceipt = (body) => {
  const inboundReceiptId = newId();
  const created = {
    inboundReceiptId,
    inboundReceiptNo: `IR-2026-${String(inboundReceiptId).slice(-6)}`,
    supplierId: body?.supplierId ?? 4001,
    plantId: body?.plantId ?? state.plantId,
    receiptDatetime: body?.receiptDatetime ?? new Date().toISOString(),
    deliveryNoteNo: body?.deliveryNoteNo ?? null,
    businessDate: body?.businessDate ?? state.today,
    statusCode: 'RECEIVED',
  };

  state.inboundReceipts.push(created);

  const lines = (body?.lines ?? []).map((line, index) => {
    const inboundReceiptLineId = newId();
    const lineNo = index + 1;

    let lotId = null;

    if (line.supplierLotMissing !== true && line.supplierLotNo) {
      lotId = newId();
      state.lots.push({
        lotId,
        lotNo: line.supplierLotNo,
        itemId: line.itemId,
        lotTypeCode: 'MATERIAL',
        plantId: state.plantId,
        initialQty: line.receivedQty,
        uomId: line.uomId,
        manufacturedAt: line.manufacturedDate ?? null,
        expiryDate: line.expiryDate ?? null,
        sourceTypeCode: 'INBOUND_RECEIPT',
        sourceId: inboundReceiptId,
        statusCode: 'INSPECTION_PENDING',
        lifecycleStatusCode: null,
        parentLotId: null,
        completedAt: null,
        bomSnapshot: null,
        remarks: null,
        held: true,
        receiptDispositionCode: null,
      });
      state.holds.push({
        lotHoldId: newId(),
        lotId,
        reasonCode: 'INSPECTION_PENDING',
        holdQty: null,
        uomId: line.uomId,
        releaseCondition: '수입검사 합격',
        statusCode: 'OPEN',
        heldAt: new Date().toISOString(),
        releasedAt: null,
      });
    }

    const poLine = state.purchaseOrderLines.find(
      (each) => each.purchaseOrderLineId === line.purchaseOrderLineId,
    );

    if (poLine !== undefined) {
      poLine.receivedQty += line.receivedQty;
    }

    const allocatedQty =
      line.purchaseOrderLineId == null ? 0 : line.receivedQty - (line.excessQty ?? 0);
    const allocations =
      allocatedQty > 0
        ? [
            {
              inboundReceiptPoAllocationId: newId(),
              purchaseOrderLineId: line.purchaseOrderLineId,
              allocatedQty,
              allocatedAt: created.receiptDatetime,
            },
          ]
        : [];

    return {
      inboundReceiptLineId,
      inboundReceiptId,
      lineNo,
      ...line,
      lotId,
      labelIssued: false,
      allocations,
      unallocatedQty: line.receivedQty - allocatedQty,
    };
  });

  state.inboundReceiptLines.push(...lines);
  return { inboundReceipt: created, lines };
};

const attachedLotErrors = (prefix, part, lotNos) => {
  const errors = [];
  const supplier = state.partners.find((row) => row.partnerId === part?.supplierId);

  (part?.lines ?? []).forEach((line, index) => {
    const attached = line.supplierLotLabelAttached ?? line.supplierLotMissing !== true;

    if (!attached || !line.supplierLotNo) return;

    const field = `${prefix}lines.${String(index)}.supplierLotNo`;
    const invalid = (message) => errors.push({ scope: 'field', field, code: 'INVALID', message });
    const segments = parseMaterialLotNo(line.supplierLotNo);
    const item = state.items.find((row) => row.itemId === line.itemId);

    if (segments === null) {
      invalid('사전부착 LOT 번호 형식이 올바르지 않습니다.');
    } else if (item !== undefined && supplier !== undefined) {
      if (segments.itemCode !== item.itemCode) {
        invalid('사전부착 LOT 번호의 제품코드가 입하 라인의 품목과 다릅니다.');
      } else if (segments.supplierCode !== supplier.partnerCode) {
        invalid('사전부착 LOT 번호의 공급사코드가 입하 공급사와 다릅니다.');
      }
    }

    const key = `${String(part?.plantId)}\u0000${line.supplierLotNo}`;

    if (lotNos.has(key)) invalid('한 요청 안에서 겹칩니다.');
    lotNos.add(key);
  });

  return errors;
};

const rejectInvalid = (errors) => ({ status: 400, created: { errors } });

on('POST', '/logistics/inbound-receipts', (_p, _q, body) => {
  const errors = attachedLotErrors('', body, new Set());

  return errors.length > 0
    ? rejectInvalid(errors)
    : { created: registerInboundReceipt(body), status: 201 };
});

on('POST', '/logistics/inbound-receipts:per-line', (_p, _q, body) => {
  const lines = Array.isArray(body?.lines) ? body.lines : [];
  const errors = attachedLotErrors('', body, new Set());

  if (lines.length === 0 || lines.some((line) => !(Number(line.receivedQty) > 0))) {
    return rejectInvalid([
      { scope: 'field', field: 'lines', code: 'INVALID', message: '입하 줄을 확인하세요.' },
    ]);
  }
  if (errors.length > 0) return rejectInvalid(errors);

  return {
    status: 201,
    created: { created: lines.map((line) => registerInboundReceipt({ ...body, lines: [line] })) },
  };
});

on('POST', '/logistics/inbound-receipts:split', (_p, _q, body) => {
  const mode = body?.mode;
  const parts =
    mode === 'BOTH'
      ? [body?.normal, body?.excess]
      : mode === 'NORMAL_ONLY'
        ? [body?.normal]
        : mode === 'EXCESS_ONLY'
          ? [body?.excess]
          : [];
  const includesExcess = mode === 'BOTH' || mode === 'EXCESS_ONLY';

  if (
    parts.length === 0 ||
    parts.some(
      (part) =>
        part === undefined ||
        !Array.isArray(part.lines) ||
        part.lines.length === 0 ||
        part.lines.some((line) => !(Number(line.receivedQty) > 0)),
    ) ||
    (includesExcess &&
      (typeof body?.excess?.exceptionTypeCode !== 'string' ||
        body.excess.exceptionTypeCode.trim() === '' ||
        typeof body?.excess?.exceptionReason !== 'string' ||
        body.excess.exceptionReason.trim() === ''))
  ) {
    return {
      status: 400,
      created: {
        code: 'INVALID_SPLIT',
        message: '분리 등록 값을 확인하세요.',
        errors: [],
      },
    };
  }

  const lotNos = new Set();
  const lotErrors = [
    ...(body?.normal === undefined || mode === 'EXCESS_ONLY'
      ? []
      : attachedLotErrors('normal.', body.normal, lotNos)),
    ...(body?.excess === undefined || mode === 'NORMAL_ONLY'
      ? []
      : attachedLotErrors('excess.', body.excess, lotNos)),
  ];

  if (lotErrors.length > 0) {
    return rejectInvalid(lotErrors);
  }

  const created = parts.map(
    (part) =>
      registerInboundReceipt({
        ...part,
        businessDate: body.businessDate,
        occurredAt: body.occurredAt,
      }).inboundReceipt,
  );

  return { status: 201, created: { created } };
});

on('GET', '/logistics/inbound-receipt-lines/{inboundReceiptLineId}/variances', (params) => ({
  items: state.inboundVariances.filter(
    (each) => each.inboundReceiptLineId === Number(params.inboundReceiptLineId),
  ),
}));

on(
  'POST',
  '/logistics/inbound-receipt-lines/{inboundReceiptLineId}/variances',
  (params, _q, body) => {
    const created = {
      inboundVarianceId: newId(),
      inboundReceiptLineId: Number(params.inboundReceiptLineId),
      ...body,
      statusCode: 'OPEN',
    };

    state.inboundVariances.push(created);
    return { created, status: 201 };
  },
);

const PUTAWAY_TEMPORARY = 'COMPLETED_TEMPORARY';

on('GET', '/logistics/putaway-tasks', (_p, query) => {
  const temporaryOnly = bool(query, 'temporaryOnly') === true;
  const asked = query.has('statusCode') || temporaryOnly;

  return page(
    keep(state.putawayTasks, [
      byNum(query, 'assignedWorkerId', 'assignedWorkerId'),
      byNum(query, 'warehouseId', 'warehouseId'),
      byText(query, 'statusCode', 'statusCode'),
      (row) => !temporaryOnly || row.statusCode === PUTAWAY_TEMPORARY,
      (row) => asked || row.completedAt === null,
    ]),
    query,
  );
});

on('GET', '/logistics/putaway-tasks/{putawayTaskId}', (params) => {
  const task = state.putawayTasks.find(
    (each) => each.putawayTaskId === Number(params.putawayTaskId),
  );

  return task === undefined ? null : { ...task };
});

const completePutaway = (params, _q, body, temporary) => {
  const task = state.putawayTasks.find(
    (each) => each.putawayTaskId === Number(params.putawayTaskId),
  );

  if (task === undefined) {
    return null;
  }

  const allowed = task.allowedLocations ?? [];
  if (
    !temporary &&
    allowed.length > 0 &&
    !allowed.some((each) => each.locationId === body?.actualLocationId)
  ) {
    return fieldError('actualLocationId', 'INVALID', '이 지시에 둘 수 있는 위치가 아닙니다.');
  }

  task.actualLocationId = body?.actualLocationId ?? null;
  task.completedAt = new Date().toISOString();
  task.statusCode = temporary ? PUTAWAY_TEMPORARY : 'COMPLETED';

  if (temporary) {
    task.reasonCode = body?.reasonCode ?? null;
    task.remarks = body?.remarks ?? null;
  }

  const balance = state.balances.find((each) => each.lotId === task.lotId);

  if (balance !== undefined && task.actualLocationId !== null) {
    balance.locationId = task.actualLocationId;
  }

  return { ...task };
};

on('POST', '/logistics/putaway-tasks/{putawayTaskId}:complete', (p, q, body) =>
  completePutaway(p, q, body, false),
);
on('POST', '/logistics/putaway-tasks/{putawayTaskId}:complete-temporary', (p, q, body) =>
  completePutaway(p, q, body, true),
);

on('GET', '/inventory/reservations', (_p, query) =>
  page(
    keep(state.reservations, [
      byNum(query, 'lotId', 'lotId'),
      byNum(query, 'itemId', 'itemId'),
      (row) => bool(query, 'openOnly') !== true || row.consumedQty < row.reservedQty,
    ]),
    query,
  ),
);

on('GET', '/logistics/picking-orders', (_p, query) =>
  page(
    keep(state.pickingOrders, [
      byNum(query, 'assignedWorkerId', 'assignedWorkerId'),
      byNum(query, 'warehouseId', 'warehouseId'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);

on('GET', '/logistics/picking-orders/{pickingOrderId}', (params) => {
  const id = Number(params.pickingOrderId);
  const order = state.pickingOrders.find((each) => each.pickingOrderId === id);

  return order === undefined
    ? null
    : {
        pickingOrder: order,
        lines: state.pickingLines.filter((line) => line.pickingOrderId === id),
      };
});

on(
  'POST',
  '/logistics/picking-orders/{pickingOrderId}/lines/{pickingLineId}:pick',
  (params, _q, body) => {
    const line = state.pickingLines.find(
      (each) => each.pickingLineId === Number(params.pickingLineId),
    );

    if (line === undefined) {
      return null;
    }

    if (line.held === true) {
      return {
        status: 400,
        created: { code: 'LOT_ON_HOLD', message: '보류 중인 LOT 입니다.', errors: [] },
      };
    }

    if (body?.lotId !== undefined && body.lotId !== null && body.lotId !== line.lotId) {
      return {
        status: 400,
        created: { code: 'LOT_MISMATCH', message: '계획과 다른 LOT 입니다.', errors: [] },
      };
    }

    line.pickedQty += body?.pickedQty ?? 0;

    const balance = state.balances.find((each) => each.lotId === line.lotId);

    if (balance !== undefined) {
      balance.pickedQty += body?.pickedQty ?? 0;
      balance.availableQty = balance.onHandQty - balance.pickedQty - balance.blockedQty;
    }

    return { ...line };
  },
);

on('GET', '/logistics/goods-issues', (_p, query) =>
  page(
    keep(state.goodsIssues, [
      byNum(query, 'sourceWarehouseId', 'sourceWarehouseId'),
      byText(query, 'statusCode', 'statusCode'),
      byText(query, 'issueTypeCode', 'issueTypeCode'),
      contains(query, 'q', 'goodsIssueNo'),
    ]),
    query,
  ),
);

on('GET', '/logistics/goods-issues/{goodsIssueId}', (params) => {
  const goodsIssue = state.goodsIssues.find(
    (row) => row.goodsIssueId === Number(params.goodsIssueId),
  );

  if (goodsIssue === undefined) return null;

  return {
    status: 200,
    created: {
      goodsIssue,
      lines: state.goodsIssueLines.filter((line) => line.goodsIssueId === goodsIssue.goodsIssueId),
    },
    headers: { ETag: resourceEtag('goods-issue', goodsIssue.goodsIssueId, goodsIssueVersions) },
  };
});

on('GET', '/logistics/goods-issues/{goodsIssueId}/lines', (params, query) =>
  page(
    state.goodsIssueLines.filter((line) => line.goodsIssueId === Number(params.goodsIssueId)),
    query,
  ),
);

on('GET', '/logistics/shopfloor-receipts', (_p, query) =>
  page(
    keep(state.shopfloorReceipts, [
      byNum(query, 'goodsIssueId', 'goodsIssueId'),
      byNum(query, 'workOrderId', 'workOrderId'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);

on('POST', '/logistics/shopfloor-receipts', (_p, _q, body) => {
  const goodsIssueId = body?.goodsIssueId;

  if (state.shopfloorReceipts.some((each) => each.goodsIssueId === goodsIssueId)) {
    return {
      status: 400,
      created: {
        code: 'ALREADY_RECEIVED',
        message: '이미 입고된 출고 전표입니다.',
        errors: [],
      },
    };
  }

  const shopfloorReceiptId = newId();
  const created = {
    shopfloorReceiptId,
    shopfloorReceiptNo: `SR-2026-${String(shopfloorReceiptId).slice(-6)}`,
    goodsIssueId,
    workOrderId: body?.workOrderId,
    destinationLocationId: body?.destinationLocationId,
    receivedAt: body?.receivedAt,
    receivedBy: 1001,
    statusCode: 'POSTED',
  };

  state.shopfloorReceipts.push(created);

  return { status: 201, created };
});

on('GET', '/inventory/counts', (_p, query) => {
  const inProgressOnly = bool(query, 'inProgressOnly');

  return page(
    keep(state.inventoryCounts, [
      byNum(query, 'warehouseId', 'warehouseId'),
      byText(query, 'countTypeCode', 'countTypeCode'),
      byText(query, 'statusCode', 'statusCode'),
      (row) => inProgressOnly !== true || row.statusCode === 'IN_PROGRESS',
    ]),
    query,
  );
});

on('GET', '/inventory/counts/{inventoryCountId}/lines', (params, query) => {
  const inventoryCountId = Number(params.inventoryCountId);
  const count = state.inventoryCounts.find((each) => each.inventoryCountId === inventoryCountId);
  const uncountedOnly = bool(query, 'uncountedOnly');
  const varianceOnly = bool(query, 'varianceOnly');

  const rows = keep(
    state.inventoryCountLines.filter((line) => line.inventoryCountId === inventoryCountId),
    [
      byNum(query, 'locationId', 'locationId'),
      byNum(query, 'itemId', 'itemId'),
      (row) => uncountedOnly !== true || row.counted === false,
      (row) => varianceOnly !== true || row.varianceQty !== 0,
    ],
  ).map((row) => {
    if (count?.blindCount !== true) {
      return { ...row };
    }

    const { systemQty: _systemQty, varianceQty: _varianceQty, ...hidden } = row;
    return hidden;
  });

  return page(rows, query);
});

on('PUT', '/inventory/counts/{inventoryCountId}/lines', (params, query, body) => {
  const inventoryCountId = Number(params.inventoryCountId);
  const count = state.inventoryCounts.find((each) => each.inventoryCountId === inventoryCountId);

  if (count === undefined || count.statusCode !== 'IN_PROGRESS') {
    return {
      status: 400,
      created: {
        code: 'STATE_LOCKED',
        message: '진행 중인 실사가 아닙니다.',
        errors: [],
      },
    };
  }

  const locationId = body?.locationId;
  const sent = new Map((body?.lines ?? []).map((line) => [line.inventoryCountLineId, line]));

  for (const row of state.inventoryCountLines) {
    if (row.inventoryCountId !== inventoryCountId || row.locationId !== locationId) {
      continue;
    }

    const line = sent.get(row.inventoryCountLineId);

    if (line === undefined) {
      row.countedQty = 0;
      row.varianceQty = 0;
      row.counted = false;
      row.countedBy = null;
      continue;
    }

    row.countedQty = line.countedQty;
    row.varianceQty = line.countedQty - row.systemQty;
    row.varianceReasonCode = line.varianceReasonCode ?? null;
    row.countedAt = line.countedAt;
    row.countedBy = 1001;
    row.counted = true;
  }

  return page(
    state.inventoryCountLines.filter(
      (row) => row.inventoryCountId === inventoryCountId && row.locationId === locationId,
    ),
    query,
  );
});

on('POST', '/logistics/goods-issues', (_p, _q, body, headers) =>
  idempotent('logistics.goods-issues:create', headers, () => {
    const goodsIssueId = newId();
    const isPosted = body?.postImmediately === true;
    const { lines: bodyLines, ...header } = body ?? {};
    const goodsIssue = {
      goodsIssueId,
      goodsIssueNo: `GI-2026-${String(goodsIssueId).slice(-6)}`,
      ...header,
      statusCode: isPosted ? 'POSTED' : 'DRAFT',
    };

    state.goodsIssues.push(goodsIssue);
    goodsIssueVersions.set(goodsIssueId, 1);

    const lines = (bodyLines ?? []).map((line, index) => ({
      goodsIssueLineId: goodsIssueId * 100 + index + 1,
      goodsIssueId,
      ...line,
    }));

    state.goodsIssueLines.push(...lines);

    if (isPosted) {
      for (const line of lines) {
        const balance = state.balances.find((each) => each.lotId === line.lotId);

        if (balance !== undefined) {
          balance.onHandQty -= line.issueQty;
          balance.pickedQty = Math.max(0, balance.pickedQty - line.issueQty);
          balance.availableQty = balance.onHandQty - balance.pickedQty - balance.blockedQty;
        }
      }
    }

    return {
      created: { goodsIssue, lines },
      status: 201,
      headers: { ETag: resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions) },
    };
  }),
);

on(
  'POST',
  '/logistics/goods-issues/{goodsIssueId}:request-approval',
  (params, _q, body, headers) => {
    const goodsIssueId = Number(params.goodsIssueId);
    const goodsIssue = state.goodsIssues.find((row) => row.goodsIssueId === goodsIssueId);

    if (goodsIssue === undefined) return null;

    return idempotent(
      `logistics.goods-issues:${String(goodsIssueId)}:request-approval`,
      headers,
      () => {
        const expected = resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions);

        if (!matchesEtag(headers, expected)) return conflict();

        const approvalRequestId = newId();

        state.approvalRequests.push({
          approvalRequestId,
          approvalRequestNo: `AP-2026-${String(approvalRequestId).slice(-6)}`,
          approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
          targetTypeCode: 'GOODS_ISSUE',
          targetId: goodsIssueId,
          target: {
            targetTypeCode: 'GOODS_ISSUE',
            targetId: goodsIssueId,
            displayName: goodsIssue.goodsIssueNo,
            openable: true,
          },
          requestedBy: 1001,
          requestedByName: '홍길동',
          requestedAt: new Date().toISOString(),
          statusCode: 'PENDING',
          reason: body?.reason ?? '',
          currentStepNo: 1,
          totalStepNo: 2,
          isMyTurn: false,
        });

        goodsIssue.approvalRequestId = approvalRequestId;
        bumpVersion(goodsIssueVersions, goodsIssueId);

        return { created: { approvalRequestId }, status: 202 };
      },
    );
  },
);

on('POST', '/logistics/goods-issues/{goodsIssueId}:post', (params, _q, body, headers) => {
  const goodsIssueId = Number(params.goodsIssueId);
  const goodsIssue = state.goodsIssues.find((row) => row.goodsIssueId === goodsIssueId);

  if (goodsIssue === undefined) return null;

  return idempotent(`logistics.goods-issues:${String(goodsIssueId)}:post`, headers, () => {
    const expected = resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions);

    if (!matchesEtag(headers, expected)) return conflict();

    if (goodsIssue.statusCode === 'POSTED') {
      return {
        status: 400,
        created: {
          errors: [{ scope: 'screen', code: 'ALREADY_POSTED', message: '이미 전기된 전표입니다.' }],
        },
      };
    }

    const request = state.approvalRequests.find(
      (row) => row.approvalRequestId === goodsIssue.approvalRequestId,
    );

    if (request !== undefined && request.statusCode === 'PENDING') {
      return {
        status: 400,
        created: {
          errors: [
            {
              scope: 'screen',
              code: 'NOT_APPROVED',
              message: '승인이 끝나야 출고할 수 있습니다. 결재함에서 진행을 확인하세요.',
            },
          ],
        },
      };
    }

    goodsIssue.statusCode = 'POSTED';
    goodsIssue.businessDate = body?.businessDate ?? goodsIssue.businessDate;
    goodsIssue.occurredAt = body?.occurredAt ?? goodsIssue.occurredAt;
    bumpVersion(goodsIssueVersions, goodsIssueId);

    for (const line of state.goodsIssueLines.filter((row) => row.goodsIssueId === goodsIssueId)) {
      const balance = state.balances.find((each) => each.lotId === line.lotId);

      if (balance !== undefined) {
        balance.onHandQty -= line.issueQty;
        balance.availableQty = balance.onHandQty - balance.pickedQty - balance.blockedQty;
      }
    }

    return { created: goodsIssue, status: 200 };
  });
});

on('GET', '/logistics/shipment-requests', (_p, query) => {
  const from = query.get('shipDateFrom');
  const to = query.get('shipDateTo');

  const rows = keep(state.shipmentRequests, [
    (row) => from === null || row.shipDate >= from,
    (row) => to === null || row.shipDate <= to,
    byText(query, 'statusCode', 'statusCode'),
  ]).map((request) => ({
    ...request,
    lines: state.shipmentRequestLines.filter(
      (line) => line.shipmentRequestId === request.shipmentRequestId,
    ),
  }));

  return page(rows, query);
});

const withLines = (request) => ({
  ...request,
  lines: state.shipmentRequestLines.filter(
    (line) => line.shipmentRequestId === request.shipmentRequestId,
  ),
});

on('GET', '/logistics/shipment-requests/{shipmentRequestId}', (params) => {
  const request = state.shipmentRequests.find(
    (row) => row.shipmentRequestId === Number(params.shipmentRequestId),
  );
  if (request === undefined) return null;

  return {
    status: 200,
    created: withLines(request),
    headers: {
      ETag: resourceEtag('shipment-request', request.shipmentRequestId, shipmentRequestVersions),
    },
  };
});

on('PUT', '/logistics/shipment-requests/{shipmentRequestId}', (params, _query, body, headers) =>
  idempotent(`logistics.shipmentRequests:${params.shipmentRequestId}:update`, headers, () => {
    const request = state.shipmentRequests.find(
      (row) => row.shipmentRequestId === Number(params.shipmentRequestId),
    );
    if (request === undefined) return null;

    const currentEtag = resourceEtag(
      'shipment-request',
      request.shipmentRequestId,
      shipmentRequestVersions,
    );
    if (!matchesEtag(headers, currentEtag)) return conflict();

    Object.assign(request, body);
    bumpVersion(shipmentRequestVersions, request.shipmentRequestId);
    return {
      status: 200,
      created: withLines(request),
      headers: {
        ETag: resourceEtag('shipment-request', request.shipmentRequestId, shipmentRequestVersions),
      },
    };
  }),
);

on(
  'POST',
  '/logistics/shipment-requests/{shipmentRequestId}/lines/{shipmentRequestLineId}:pick',
  (params, _q, body) => {
    const line = state.shipmentRequestLines.find(
      (each) => each.shipmentRequestLineId === Number(params.shipmentRequestLineId),
    );

    if (line === undefined) {
      return null;
    }

    line.pickedQty += body?.pickedQty ?? 0;

    const balance = state.balances.find((each) => each.lotId === body?.lotId);

    if (balance !== undefined) {
      balance.pickedQty += body?.pickedQty ?? 0;
      balance.availableQty = balance.onHandQty - balance.pickedQty - balance.blockedQty;
    }

    return { ...line };
  },
);

on('GET', '/logistics/goods-receipts', (_p, query) => page(state.goodsReceipts, query));

on('POST', '/logistics/goods-receipts', (_p, _q, body) => {
  const goodsReceiptId = newId();
  const prefix = body?.receiptTypeCode === 'RETURN' ? 'RT' : 'GR';
  const receiptNo = `${prefix}-2026-${String(goodsReceiptId).slice(-4)}`;
  const goodsReceipt = {
    goodsReceiptId,
    goodsReceiptNo: receiptNo,
    receiptTypeCode: body?.receiptTypeCode,
    plantId: body?.plantId,
    warehouseId: body?.warehouseId,
    receiptDatetime: body?.receiptDatetime,
    statusCode: 'POSTED',
    sourceDocumentTypeCode: body?.sourceDocumentTypeCode ?? null,
    sourceDocumentId: body?.sourceDocumentId ?? null,
    reasonCode: body?.reasonCode ?? null,
    remarks: body?.remarks ?? null,
    erpMessageQueued: true,
  };
  const lines = (body?.lines ?? []).map((line, index) => {
    const goodsReceiptLineId = goodsReceiptId * 10 + index;
    const putawayTaskId = newId();

    state.putawayTasks.push({
      putawayTaskId,
      putawayTaskNo: `PT-2026-${String(putawayTaskId).slice(-6)}`,
      goodsReceiptLineId,
      itemId: line.itemId,
      lotId: line.lotId,
      taskQty: line.receiptQty,
      uomId: line.uomId,
      fromLocationId: line.destinationLocationId,
      allowedLocations: allowedLocationsFor(body?.warehouseId, line.itemId),
      actualLocationId: null,
      warehouseId: body?.warehouseId,
      priorityNo: index + 1,
      statusCode: 'ASSIGNED',
      assignedWorkerId: null,
      completedAt: null,
    });

    return {
      goodsReceiptLineId,
      goodsReceiptId,
      lineNo: index + 1,
      inboundReceiptLineId: line.inboundReceiptLineId ?? null,
      itemId: line.itemId,
      lotId: line.lotId,
      receiptQty: line.receiptQty,
      uomId: line.uomId,
      qualityStatusCode: line.qualityStatusCode,
      inventoryStatusCode: line.inventoryStatusCode,
      destinationLocationId: line.destinationLocationId,
      putawayTaskId,
      originalShipmentLotAllocationId: line.originalShipmentLotAllocationId ?? null,
    };
  });
  state.goodsReceipts.push(goodsReceipt);
  state.goodsReceiptLines.push(...lines);

  if (body?.receiptTypeCode === 'RETURN') {
    const warehouse = state.warehouses.find((row) => row.warehouseId === body.warehouseId);
    const shipment =
      body.sourceDocumentTypeCode === 'SHIPMENT'
        ? state.shipments.find((row) => row.shipmentId === body.sourceDocumentId)
        : undefined;
    const request = state.shipmentRequests.find(
      (row) => row.shipmentRequestId === shipment?.shipmentRequestId,
    );
    const partner = state.partners.find((row) => row.partnerId === request?.customerId);
    for (const line of lines) {
      const lot = state.lots.find((row) => row.lotId === line.lotId);
      const item = state.items.find((row) => row.itemId === line.itemId);
      state.dispositionCandidates.push({
        lotId: line.lotId,
        lotNo: lot?.lotNo ?? String(line.lotId),
        itemId: line.itemId,
        itemCode: item?.itemCode ?? String(line.itemId),
        itemName: item?.itemName ?? '',
        quantity: line.receiptQty,
        uomId: line.uomId,
        warehouseId: body.warehouseId,
        warehouseName: warehouse?.warehouseName ?? '',
        sourceCode: 'RETURN',
        goodsReceiptId,
        receiptNo,
        receivedAt: dayOf(new Date()),
        partnerName: partner?.partnerName ?? null,
        inspectionResultId: null,
        nonconformanceId: null,
        nonconformanceNo: null,
        nonconformanceStatusCode: null,
      });
    }
  }

  return { created: { goodsReceipt, lines }, status: 201 };
});

const shipmentEtag = (shipment) => `W/"${String(shipment.versionNo ?? 1)}"`;

const notFound = (message) => ({
  status: 404,
  created: { errors: [{ scope: 'screen', code: 'NOT_FOUND', message }] },
});

on('GET', '/logistics/shipments', (_p, query) => {
  const shipmentNo = query.get('shipmentNo');
  const shipmentRequestId = num(query, 'shipmentRequestId');
  const customerId = num(query, 'customerId');
  const warehouseId = num(query, 'warehouseId');
  const lotId = num(query, 'lotId');
  const from = query.get('shipDateFrom');
  const to = query.get('shipDateTo');
  const q = query.get('q');
  const unconfirmedOnly = bool(query, 'unconfirmedOnly');
  const requestOf = (shipment) =>
    state.shipmentRequests.find((row) => row.shipmentRequestId === shipment.shipmentRequestId);
  const allocationsOf = (shipment) =>
    (shipment.lines ?? []).flatMap((line) => line.allocations ?? []);

  return page(
    keep(state.shipments, [
      (row) => shipmentNo === null || shipmentNo === '' || row.shipmentNo === shipmentNo,
      (row) => shipmentRequestId === null || row.shipmentRequestId === shipmentRequestId,
      byText(query, 'statusCode', 'statusCode'),
      (row) => customerId === null || requestOf(row)?.customerId === customerId,
      (row) => warehouseId === null || row.warehouseId === warehouseId,
      (row) => unconfirmedOnly !== true || row.statusCode === 'UNCONFIRMED',
      (row) => from === null || (row.shippedAt ?? '').slice(0, 10) >= from,
      (row) => to === null || (row.shippedAt ?? '').slice(0, 10) <= to,
      (row) => lotId === null || allocationsOf(row).some((each) => each.lotId === lotId),
      (row) => q === null || q === '' || row.shipmentNo.toUpperCase().includes(q.toUpperCase()),
    ]),
    query,
  );
});

on('GET', '/logistics/shipments/{shipmentId}', (params) => {
  const shipment = state.shipments.find((row) => row.shipmentId === Number(params.shipmentId));
  return shipment === undefined
    ? null
    : { created: shipment, status: 200, headers: { ETag: shipmentEtag(shipment) } };
});

const workOrderProgress = (workOrder, query) => {
  const { progress, ...rest } = workOrder;

  return bool(query, 'withProgress') === true && progress !== undefined
    ? { ...rest, progress }
    : rest;
};

on('GET', '/production/work-orders', (_p, query) => {
  const successorOf = num(query, 'successorOfWorkOrderId');
  const open = bool(query, 'open');

  return page(
    keep(state.workOrders, [
      (row) => successorOf === null || row.predecessorOfWorkOrderId === successorOf,
      byNum(query, 'productionPlanId', 'productionPlanId'),
      byText(query, 'statusCode', 'statusCode'),
      byText(query, 'workOrderTypeCode', 'workOrderTypeCode'),
      (row) => open !== true || row.completedAt === null,
      contains(query, 'q', 'workOrderNo'),
    ]).map((row) => workOrderProgress(row, query)),
    query,
  );
});

on('GET', '/production/work-orders/{workOrderId}', (params, query) => {
  const workOrder = state.workOrders.find((row) => row.workOrderId === Number(params.workOrderId));

  return workOrder === undefined ? null : workOrderProgress(workOrder, query);
});

on('GET', '/production/material-consumptions', (_p, query) =>
  page(
    keep(state.materialConsumptions, [
      byNum(query, 'workOrderId', 'workOrderId'),
      byNum(query, 'workSessionId', 'workSessionId'),
    ]),
    query,
  ),
);

on('GET', '/production/work-sessions', (_p, query) =>
  page(
    keep(state.workSessions, [
      byNum(query, 'workOrderId', 'workOrderId'),
      (row) => bool(query, 'open') !== true || row.endedAt === null,
    ]),
    query,
  ),
);

on('GET', '/production/work-sessions/{workSessionId}/events', (params) => {
  const sessionId = Number(params.workSessionId);

  return state.workSessions.some((row) => row.workSessionId === sessionId)
    ? state.workSessionEvents.filter((row) => row.workSessionId === sessionId)
    : null;
});

on('POST', '/production/work-sessions/{workSessionId}/events', (params, _q, body, headers) => {
  const session = state.workSessions.find(
    (row) => row.workSessionId === Number(params.workSessionId),
  );

  if (session === undefined) {
    return null;
  }

  const workerNo = headers['x-worker-no'];

  if (workerNo === undefined) {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 사건을 적재하지 않습니다.' },
    };
  }

  const type = body?.eventTypeCode;

  if (type !== 'STOP' && type !== 'RESUME') {
    return {
      status: 400,
      created: { code: 'EVENT_TYPE_NOT_ALLOWED', message: '단말이 적재할 수 없는 유형입니다.' },
    };
  }

  const idempotencyKey = headers['idempotency-key'];
  const seen =
    idempotencyKey === undefined
      ? undefined
      : state.workSessionEvents.find((row) => row.idempotencyKey === idempotencyKey);

  if (seen !== undefined) {
    return { created: seen, status: 200 };
  }

  const running = session.statusCode === 'RUNNING';

  if ((type === 'STOP' && !running) || (type === 'RESUME' && running)) {
    return {
      status: 409,
      created: { code: 'SESSION_STATE_CONFLICT', message: '지금 상태에서 걸 수 없는 사건입니다.' },
    };
  }

  const created = {
    workSessionEventId: newId(),
    workSessionId: session.workSessionId,
    idempotencyKey,
    eventTypeCode: type,
    occurredAt: body?.occurredAt ?? new Date().toISOString(),
    recordedAt: new Date().toISOString(),
    reasonCode: body?.reasonCode,
    reasonName: (state.codeValues.WORK_SESSION_EVENT_REASON ?? []).find(
      ([code]) => code === body?.reasonCode,
    )?.[1],
    performedBy: state.workers.find((row) => row.workerNo === workerNo)?.workerId,
    terminalId: session.terminalId,
  };

  state.workSessionEvents.push(created);
  session.statusCode = type === 'STOP' ? 'STOPPED' : 'RUNNING';

  return { created, status: 201 };
});

const holdWorkOrder = (params, body, headers, next) => {
  const workOrder = state.workOrders.find((row) => row.workOrderId === Number(params.workOrderId));

  if (workOrder === undefined) {
    return null;
  }

  if (headers['x-worker-no'] === undefined) {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 상태를 옮기지 않습니다.' },
    };
  }

  if (body?.occurredAt === undefined) {
    return {
      status: 400,
      created: { code: 'OCCURRED_AT_REQUIRED', message: '발생 시각이 없습니다.' },
    };
  }

  workOrder.statusCode = next;
  workOrder.versionNo = (workOrder.versionNo ?? 1) + 1;

  return { created: workOrder, status: 200 };
};

on('POST', '/production/work-orders/{workOrderId}:hold', (params, _q, body, headers) => {
  if (body?.reasonCode === undefined || body.reasonCode === '') {
    return {
      status: 400,
      created: { code: 'REASON_REQUIRED', message: '중단 사유가 없습니다.' },
    };
  }

  return holdWorkOrder(params, body, headers, 'SUSPENDED');
});

on('POST', '/production/work-orders/{workOrderId}:resume', (params, _q, body, headers) =>
  holdWorkOrder(params, body, headers, 'IN_PROGRESS'),
);

on('POST', '/production/work-sessions/{workSessionId}:end', (params, _q, body, headers) => {
  const session = state.workSessions.find(
    (row) => row.workSessionId === Number(params.workSessionId),
  );

  if (session === undefined) {
    return null;
  }

  const workerNo = headers['x-worker-no'];

  if (workerNo === undefined) {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 세션을 닫지 않습니다.' },
    };
  }

  if (session.endedAt !== null) {
    return {
      status: 409,
      created: { code: 'SESSION_ALREADY_ENDED', message: '이미 종료된 세션입니다.' },
    };
  }

  const endedAt = body?.endedAt ?? new Date().toISOString();

  if (Date.parse(endedAt) < Date.parse(session.startedAt)) {
    return {
      status: 400,
      created: { code: 'ENDED_AT_BEFORE_START', message: '끝 시각이 시작보다 앞섭니다.' },
    };
  }

  session.endedAt = endedAt;
  session.statusCode = 'ENDED';
  session.versionNo = (session.versionNo ?? 1) + 1;

  state.workSessionEvents.push({
    workSessionEventId: newId(),
    workSessionId: session.workSessionId,
    idempotencyKey: headers['idempotency-key'],
    eventTypeCode: 'END',
    occurredAt: endedAt,
    recordedAt: new Date().toISOString(),
    performedBy: state.workers.find((row) => row.workerNo === workerNo)?.workerId,
    terminalId: session.terminalId,
  });

  return { created: session, status: 200 };
});

on('POST', '/production/precheck-decisions', (_p, _q, body, headers) => {
  if ((headers['x-worker-no'] ?? '').trim() === '') {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 판정을 남기지 않습니다.' },
    };
  }

  return idempotent('precheck-decisions', headers, () => {
    const created = {
      precheckDecisionId: newId(),
      workOrderId: body?.workOrderId,
      equipmentId: body?.equipmentId,
      decidedAt: body?.decidedAt ?? new Date().toISOString(),
      controlLevelCode: body?.controlLevelCode,
      decisionCode: body?.decisionCode,
      basisInspectionId: body?.basisInspectionId ?? null,
      overrideReasonCode: body?.overrideReasonCode ?? null,
      workerNo: headers['x-worker-no'],
    };

    state.precheckDecisions.push(created);
    return { created, status: 201 };
  });
});

on('GET', '/production/precheck-decisions', (_p, query) =>
  page(
    keep(state.precheckDecisions, [
      byNum(query, 'workOrderId', 'workOrderId'),
      byNum(query, 'equipmentId', 'equipmentId'),
    ]),
    query,
  ),
);

on('POST', '/production/operation-handovers', (_p, _q, body) => {
  const created = {
    operationHandoverId: newId(),
    handoverNo: `OH-2026-${String(nextId).slice(-6)}`,
    fromWorkOrderId: body?.fromWorkOrderId,
    toWorkOrderId: body?.toWorkOrderId,
    statusCode: 'RECEIVED',
    handedOverAt: body?.handedOverAt ?? new Date().toISOString(),
    receivedAt: body?.handedOverAt ?? new Date().toISOString(),
    lines: (body?.lines ?? []).map((line) => ({ operationHandoverLineId: newId(), ...line })),
  };

  state.operationHandovers.push(created);
  return { created, status: 201 };
});

on('GET', '/production/operation-handovers', (_p, query) =>
  page(
    keep(state.operationHandovers, [
      byNum(query, 'fromWorkOrderId', 'fromWorkOrderId'),
      byNum(query, 'toWorkOrderId', 'toWorkOrderId'),
    ]),
    query,
  ),
);

on('GET', '/production/repair-executions', (_p, query) => {
  const lotId = num(query, 'lotId');
  const onLot = (row) => {
    const defect = state.defectRecords.find((each) => each.defectRecordId === row.defectRecordId);
    return defect?.lotId === lotId;
  };

  return page(
    keep(state.repairExecutions, [
      (row) => lotId === null || onLot(row),
      byNum(query, 'defectRecordId', 'defectRecordId'),
      (row) => bool(query, 'open') === false || row.returnedAt === null,
    ]),
    query,
  );
});

on('POST', '/production/repair-executions', (_p, _q, body) => {
  const created = {
    repairExecutionId: newId(),
    ...body,
    returnedAt: null,
    repairResultCode: null,
  };

  state.repairExecutions.push(created);
  return { created, status: 201 };
});

on('POST', '/production/repair-executions/{repairExecutionId}:return', (params, _q, body) => {
  const execution = state.repairExecutions.find(
    (each) => each.repairExecutionId === Number(params.repairExecutionId),
  );

  if (execution === undefined) {
    return null;
  }

  Object.assign(execution, body);

  return { ...execution };
});

on('POST', '/production/production-results', (_p, _q, body) => {
  const sequence =
    state.productionResults.filter((row) => row.workOrderId === body.workOrderId).length + 1;
  const created = {
    productionResultId: newId(),
    productionResultNo: `PR-2026-${String(900000 + sequence)}`,
    resultSequence: sequence,
    defectQty: 0,
    holdQty: 0,
    scrapQty: 0,
    reworkQty: 0,
    resultSourceCode: 'MANUAL',
    ...body,
  };

  state.productionResults.push(created);

  for (const allocation of body.lotAllocations ?? []) {
    const lot = state.lots.find((row) => row.lotId === allocation.lotId);
    if (lot === undefined) continue;

    lot.progress = {
      goodQty: (lot.progress?.goodQty ?? 0) + allocation.allocatedQty,
      defectQty: lot.progress?.defectQty ?? 0,
      achievementRate:
        lot.initialQty > 0
          ? ((lot.progress?.goodQty ?? 0) + allocation.allocatedQty) / lot.initialQty
          : 0,
      completionJudgmentCode: lot.progress?.completionJudgmentCode ?? null,
    };
  }

  return { created, status: 201 };
});

const PENDING_INSPECTION_STATUSES = ['REQUESTED', 'IN_PROGRESS'];

on('GET', '/quality/inspection-requests/{inspectionRequestId}', (params) => {
  const request = state.inspectionRequests.find(
    (row) => row.inspectionRequestId === Number(params.inspectionRequestId),
  );

  return request === undefined ? null : { ...request };
});

on('GET', '/quality/inspection-plans/{inspectionPlanId}', (params) => {
  const plan = state.inspectionPlans.find(
    (row) => row.inspectionPlanId === Number(params.inspectionPlanId),
  );

  return plan === undefined ? null : { inspectionPlan: { ...plan } };
});

on('GET', '/quality/inspection-plan-versions/{inspectionPlanVersionId}', (params) => {
  const version = state.inspectionPlanVersions.find(
    (row) => row.inspectionPlanVersionId === Number(params.inspectionPlanVersionId),
  );

  return version === undefined ? null : { inspectionPlanVersion: { ...version } };
});

on('GET', '/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', (params, query) =>
  page(
    state.inspectionItemSpecs.filter(
      (row) => row.inspectionPlanVersionId === Number(params.inspectionPlanVersionId),
    ),
    query,
  ),
);

on('GET', '/quality/inspection-requests', (_p, query) => {
  const pendingOnly = bool(query, 'pendingOnly');

  return page(
    keep(state.inspectionRequests, [
      byText(query, 'inspectionTypeCode', 'inspectionTypeCode'),
      byText(query, 'statusCode', 'statusCode'),
      byNum(query, 'itemId', 'itemId'),
      byNum(query, 'lotId', 'lotId'),
      byNum(query, 'workOrderId', 'workOrderId'),
      contains(query, 'q', 'inspectionRequestNo'),
      (row) => pendingOnly !== true || PENDING_INSPECTION_STATUSES.includes(row.statusCode),
    ]),
    query,
  );
});

const inspectionResultEtag = (result) =>
  `"inspection-result-${String(result.inspectionResultId)}-v${String(result.versionNo ?? 1)}"`;

const QTY_MICRO = 1_000_000;
const toQtyMicro = (value) => Math.round(Number(value ?? 0) * QTY_MICRO);
const totalsMatch = (result) =>
  toQtyMicro(result.acceptedQty) + toQtyMicro(result.rejectedQty) + toQtyMicro(result.heldQty) ===
  toQtyMicro(result.inspectedQty);

on('POST', '/quality/inspection-results', (_p, _q, body, headers) =>
  idempotent('quality.inspection-results:create', headers, () => {
    const request = state.inspectionRequests.find(
      (row) => row.inspectionRequestId === Number(body?.inspectionRequestId),
    );

    if (request === undefined) {
      return {
        status: 400,
        created: { code: 'INSPECTION_REQUEST_NOT_FOUND', message: '검사 의뢰가 없습니다.' },
      };
    }

    const previous = state.inspectionResults.find(
      (row) => row.inspectionResultId === Number(body?.previousResultId),
    );
    const inspectionResultId = newId();
    const created = {
      inspectionResultId,
      inspectionResultNo: `IRS-2026-${String(inspectionResultId).slice(-4)}`,
      inspectionRequestId: request.inspectionRequestId,
      inspectionRequestNo: request.inspectionRequestNo,
      inspectionTypeCode: request.inspectionTypeCode,
      itemId: request.itemId,
      lotId: request.lotId,
      inspectionRound: previous === undefined ? 1 : Number(previous.inspectionRound ?? 1) + 1,
      inspectedQty: Number(body?.inspectedQty ?? 0),
      acceptedQty: Number(body?.acceptedQty ?? 0),
      rejectedQty: Number(body?.rejectedQty ?? 0),
      heldQty: Number(body?.heldQty ?? 0),
      uomId: Number(body?.uomId ?? request.uomId),
      overallJudgmentCode: body?.overallJudgmentCode ?? null,
      inspectorId: 100027,
      inspectedAt: body?.inspectedAt ?? new Date().toISOString(),
      statusCode: body?.statusCode ?? 'DRAFT',
      previousResultId: previous?.inspectionResultId ?? null,
      reinspectionReasonCode: body?.reinspectionReasonCode ?? null,
      remarks: body?.remarks ?? null,
      confirmedAt: body?.statusCode === 'CONFIRMED' ? new Date().toISOString() : null,
      versionNo: 1,
    };

    if (created.statusCode === 'CONFIRMED' && !totalsMatch(created)) {
      return {
        status: 400,
        created: {
          code: 'QTY_SUM_MISMATCH',
          message: '합격·불합격·보류의 합이 검사 수량과 같아야 합니다.',
        },
      };
    }

    state.inspectionResults.push(created);

    for (const [index, measurement] of (body?.measurements ?? []).entries()) {
      state.inspectionMeasurements.push({
        inspectionMeasurementId: inspectionResultId * 100 + index,
        inspectionResultId,
        inspectionItemSpecId: Number(measurement?.inspectionItemSpecId),
        sampleNo: Number(measurement?.sampleNo ?? 1),
        numericValue: measurement?.numericValue ?? null,
        textValue: measurement?.textValue ?? null,
        booleanValue: measurement?.booleanValue ?? null,
        judgmentCode: measurement?.judgmentCode,
        measuredAt: measurement?.measuredAt ?? created.inspectedAt,
        inspectionEquipmentId: measurement?.inspectionEquipmentId ?? null,
        calibrationExpiredAtMeasurement: false,
      });
    }

    return { created, status: 201 };
  }),
);

on('GET', '/quality/inspection-results', (_p, query) => {
  const given = (key) => {
    const raw = query.get(key);

    return raw !== null && raw.trim() !== '';
  };

  if (
    !(given('inspectionRequestId') && Number.isFinite(num(query, 'inspectionRequestId'))) &&
    !given('inspectedFrom') &&
    !given('inspectedTo')
  ) {
    return {
      status: 400,
      created: {
        code: 'UNBOUNDED_QUERY',
        message: '검사 의뢰 또는 검사 기간 중 하나로 범위를 정해야 합니다.',
      },
    };
  }

  return page(
    keep(state.inspectionResults, [
      byNum(query, 'inspectionRequestId', 'inspectionRequestId'),
      byText(query, 'inspectionTypeCode', 'inspectionTypeCode'),
      byText(query, 'overallJudgmentCode', 'overallJudgmentCode'),
      byText(query, 'statusCode', 'statusCode'),
      byNum(query, 'itemId', 'itemId'),
    ]),
    query,
  );
});

on('GET', '/quality/inspection-results/{inspectionResultId}', (params) => {
  const result = state.inspectionResults.find(
    (row) => row.inspectionResultId === Number(params.inspectionResultId),
  );

  return result === undefined
    ? null
    : { created: { ...result }, status: 200, headers: { ETag: inspectionResultEtag(result) } };
});

on('GET', '/quality/inspection-results/{inspectionResultId}/measurements', (params, query) =>
  page(
    state.inspectionMeasurements
      .filter((row) => row.inspectionResultId === Number(params.inspectionResultId))
      .map(({ inspectionResultId: _omit, ...row }) => row),
    query,
  ),
);

on(
  'POST',
  '/quality/inspection-results/{inspectionResultId}:confirm',
  (params, _q, body, headers) =>
    idempotent(
      `quality.inspection-results:${String(params.inspectionResultId)}:confirm`,
      headers,
      () => {
        const result = state.inspectionResults.find(
          (row) => row.inspectionResultId === Number(params.inspectionResultId),
        );
        if (result === undefined) return null;

        if (headers['if-match'] === undefined) {
          return {
            status: 400,
            created: { code: 'IF_MATCH_REQUIRED', message: 'If-Match 가 필요합니다.' },
          };
        }

        if (headers['if-match'] !== inspectionResultEtag(result)) {
          return {
            status: 409,
            created: { code: 'VERSION_CONFLICT', message: '다른 곳에서 먼저 바뀌었습니다.' },
          };
        }

        if (result.statusCode === 'CONFIRMED') {
          return {
            status: 409,
            created: { code: 'INVALID_STATE', message: '이미 확정된 회차입니다.' },
          };
        }

        if (!totalsMatch(result)) {
          return {
            status: 400,
            created: {
              code: 'QTY_SUM_MISMATCH',
              message: '합격·불합격·보류의 합이 검사 수량과 같아야 합니다.',
            },
          };
        }

        if (body?.overallJudgmentCode !== undefined) {
          result.overallJudgmentCode = body.overallJudgmentCode;
        }
        if (body?.remarks !== undefined) result.remarks = body.remarks;

        result.statusCode = 'CONFIRMED';
        result.confirmedAt = new Date().toISOString();
        result.versionNo = Number(result.versionNo ?? 1) + 1;

        return {
          created: { ...result },
          status: 200,
          headers: { ETag: inspectionResultEtag(result) },
        };
      },
    ),
);

const nonconformanceEtag = (nonconformance) => `W/"${String(nonconformance.versionNo ?? 1)}"`;

const withCandidateStatus = (candidate) => {
  const nonconformance = state.nonconformances.find(
    (row) => row.lots.length === 1 && row.lots[0].lotId === candidate.lotId,
  );
  return nonconformance === undefined
    ? {
        ...candidate,
        nonconformanceId: null,
        nonconformanceNo: null,
        nonconformanceStatusCode: null,
      }
    : {
        ...candidate,
        nonconformanceId: nonconformance.nonconformanceId,
        nonconformanceNo: nonconformance.nonconformanceNo,
        nonconformanceStatusCode: nonconformance.statusCode,
      };
};

on('GET', '/quality/disposition-candidates', (_p, query) => {
  const q = query.get('q');
  const rows = state.dispositionCandidates.map(withCandidateStatus);

  return page(
    keep(rows, [
      byText(query, 'sourceCode', 'sourceCode'),
      byNum(query, 'warehouseId', 'warehouseId'),
      byNum(query, 'itemId', 'itemId'),
      byNum(query, 'lotId', 'lotId'),
      (row) => bool(query, 'withoutNonconformanceOnly') !== true || row.nonconformanceId === null,
      (row) =>
        q === null ||
        q === '' ||
        [row.lotNo, row.receiptNo, row.itemCode, row.itemName].some((value) =>
          String(value ?? '').includes(q),
        ),
    ]),
    query,
  );
});

on('GET', '/quality/nonconformances', (_p, query) =>
  page(
    keep(state.nonconformances, [
      byText(query, 'statusCode', 'statusCode'),
      byText(query, 'sourceCode', 'sourceCode'),
      byNum(query, 'itemId', 'itemId'),
      (row) =>
        num(query, 'lotId') === null || row.lots.some((lot) => lot.lotId === num(query, 'lotId')),
    ]),
    query,
  ),
);

on('GET', '/quality/concessions', (_p, query) =>
  page(
    keep(state.concessions, [
      byNum(query, 'approvalRequestId', 'approvalRequestId'),
      byNum(query, 'nonconformanceId', 'nonconformanceId'),
      byNum(query, 'lotId', 'lotId'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);

on('POST', '/quality/concessions/{concessionId}:apply', (params) => {
  const concession = state.concessions.find(
    (row) => row.concessionId === Number(params.concessionId),
  );
  if (concession === undefined) return notFound('특채를 찾을 수 없습니다.');
  const approval = state.approvalRequests.find(
    (row) => row.approvalRequestId === concession.approvalRequestId,
  );
  const message =
    concession.statusCode !== 'PENDING'
      ? '이미 적용되었거나 반려된 특채입니다.'
      : approval?.statusCode === 'PENDING'
        ? '결재가 아직 진행 중입니다.'
        : null;
  if (message !== null) {
    return {
      status: 400,
      created: { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] },
    };
  }
  concession.statusCode = approval?.statusCode === 'APPROVED' ? 'APPROVED' : 'REJECTED';
  concession.usable = concession.statusCode === 'APPROVED';
  concession.versionNo = (concession.versionNo ?? 1) + 1;
  return concession;
});

on('GET', '/quality/concessions/{concessionId}', (params) => {
  const concession = state.concessions.find(
    (row) => row.concessionId === Number(params.concessionId),
  );
  return concession ?? notFound('특채를 찾을 수 없습니다.');
});

on('POST', '/quality/nonconformances', (_p, _q, body) => {
  const firstLot = body?.lots?.[0];
  const candidate = state.dispositionCandidates.find((row) => row.lotId === firstLot?.lotId);
  const nonconformanceId = newId();
  const created = {
    nonconformanceId,
    nonconformanceNo: `NC-2026-${String(nonconformanceId).slice(-4)}`,
    itemId: body?.itemId,
    inspectionResultId: body?.inspectionResultId ?? null,
    sourceCode: candidate?.sourceCode ?? 'PRODUCT',
    severityCode: body?.severityCode,
    description: body?.description,
    ...(body?.responsibleDepartmentId
      ? { responsibleDepartmentId: body.responsibleDepartmentId }
      : {}),
    statusCode: 'NOT_REQUESTED',
    openedAt: new Date().toISOString(),
    affectedQtyTotal: (body?.lots ?? []).reduce(
      (sum, lot) => sum + Number(lot.affectedQty ?? 0),
      0,
    ),
    uomId: firstLot?.uomId ?? 1001,
    dispositionProgressCode: 'NOT_STARTED',
    lots: (body?.lots ?? []).map((lot, index) => ({
      nonconformanceLotId: nonconformanceId * 10 + index,
      lotId: lot.lotId,
      lotNo: state.lots.find((each) => each.lotId === lot.lotId)?.lotNo ?? String(lot.lotId),
      affectedQty: lot.affectedQty,
      uomId: lot.uomId,
      qualityStatusBeforeCode: 'NORMAL',
      qualityStatusAfterCode: 'DEFECTIVE',
    })),
    versionNo: 1,
  };
  state.nonconformances.push(created);
  return { created, status: 201 };
});

on('GET', '/quality/nonconformances/{nonconformanceId}', (params) => {
  const nonconformance = state.nonconformances.find(
    (row) => row.nonconformanceId === Number(params.nonconformanceId),
  );
  return nonconformance === undefined
    ? null
    : {
        created: nonconformance,
        status: 200,
        headers: { ETag: nonconformanceEtag(nonconformance) },
      };
});

on(
  'POST',
  '/quality/nonconformances/{nonconformanceId}:request-disposition',
  (params, _q, body, headers) => {
    const nonconformance = state.nonconformances.find(
      (row) => row.nonconformanceId === Number(params.nonconformanceId),
    );
    if (nonconformance === undefined) return null;
    if (headers['if-match'] === undefined) {
      return {
        created: { code: 'IF_MATCH_REQUIRED', message: 'If-Match 가 필요합니다.' },
        status: 400,
      };
    }
    if (headers['if-match'] !== nonconformanceEtag(nonconformance)) {
      return {
        created: { code: 'VERSION_CONFLICT', message: '다른 곳에서 먼저 바뀌었습니다.' },
        status: 409,
      };
    }
    if (nonconformance.statusCode !== 'NOT_REQUESTED') {
      return {
        created: { code: 'INVALID_STATE', message: '의뢰할 수 없는 상태입니다.' },
        status: 409,
      };
    }
    if (Number(body?.requestedQty ?? 0) > nonconformance.affectedQtyTotal) {
      return {
        created: { code: 'REQUESTED_QTY_EXCEEDED', message: '의뢰 수량이 대상 수량을 넘습니다.' },
        status: 409,
      };
    }
    nonconformance.statusCode = 'PENDING_DECISION';
    nonconformance.versionNo = (nonconformance.versionNo ?? 1) + 1;
    return {
      created: nonconformance,
      status: 200,
      headers: { ETag: nonconformanceEtag(nonconformance) },
    };
  },
);

on('GET', '/quality/disposition-decisions', (_p, query) =>
  page(
    keep(state.dispositionDecisions, [
      byNum(query, 'nonconformanceId', 'nonconformanceId'),
      byNum(query, 'lotId', 'lotId'),
      byNum(query, 'itemId', 'itemId'),
      byText(query, 'dispositionTypeCode', 'dispositionTypeCode'),
    ]),
    query,
  ),
);

on('GET', '/quality/defect-records', (_p, query) => {
  const from = query.get('detectedFrom');
  const to = query.get('detectedTo');

  return page(
    keep(state.defectRecords, [
      byNum(query, 'lotId', 'lotId'),
      byNum(query, 'workOrderId', 'workOrderId'),
      byNum(query, 'defectCodeId', 'defectCodeId'),
      byText(query, 'sourceCode', 'sourceCode'),
      (row) => from === null || row.detectedAt >= from,
      (row) => to === null || row.detectedAt <= to,
    ]),
    query,
  );
});

on('GET', '/quality/defect-codes', (_p, query) =>
  page(
    keep(state.defectCodes, [
      contains(query, 'q', 'defectCode'),
      byNum(query, 'parentDefectCodeId', 'parentDefectCodeId'),
      (row) => bool(query, 'includeInactive') === true || row.isActive === true,
    ]),
    query,
  ),
);

on('POST', '/maintenance/inspections', (_p, _q, body) => {
  const created = { inspectionId: newId(), ...body, statusCode: 'DONE' };
  state.inspections.push(created);
  return { created, status: 201 };
});

on('GET', '/maintenance/inspections', (_p, query) => {
  const from = query.get('inspectedFrom');
  const to = query.get('inspectedTo');

  return page(
    keep(state.inspections, [
      byNum(query, 'equipmentId', 'equipmentId'),
      byText(query, 'inspectionTypeCode', 'inspectionTypeCode'),
      byText(query, 'overallResultCode', 'overallResultCode'),
      (row) => from === null || row.inspectedAt >= from,
      (row) => to === null || row.inspectedAt <= to,
    ]),
    query,
  );
});

on('GET', '/maintenance/breakdowns', (_p, query) =>
  page(
    keep(state.breakdowns, [
      byNum(query, 'equipmentId', 'equipmentId'),
      byText(query, 'statusCode', 'statusCode'),
      (row) => bool(query, 'openOnly') !== true || row.statusCode !== 'DONE',
    ]),
    query,
  ),
);

on('POST', '/maintenance/breakdowns', (_p, _q, body) => {
  const created = { breakdownId: newId(), ...body, statusCode: 'RECEIVED', attachments: [] };
  state.breakdowns.push(created);
  return { created, status: 201 };
});

const equipmentOf = (equipmentId) =>
  state.equipments.find((one) => one.equipmentId === equipmentId);

const reasonNameOf = (reasonCode) =>
  (state.codeValues.DOWNTIME_REASON ?? []).find(([code]) => code === reasonCode)?.[1] ?? null;

const downtimeMinutes = (row) =>
  row.endedAt === null || row.endedAt === undefined
    ? null
    : Math.max(0, Math.round((Date.parse(row.endedAt) - Date.parse(row.startedAt)) / 60_000));

const withDowntimeDuration = (row) => ({
  ...row,
  endedAt: row.endedAt ?? null,
  durationMinutes: downtimeMinutes(row),
});

const localDayOf = (isoText) => {
  const at = new Date(isoText);
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const date = String(at.getDate()).padStart(2, '0');
  return `${String(at.getFullYear())}-${month}-${date}`;
};

const overlapsAnother = (row, rows) =>
  rows.some(
    (other) =>
      other !== row &&
      other.equipmentId === row.equipmentId &&
      Date.parse(other.startedAt) < Date.parse(row.endedAt ?? '9999-12-31T00:00:00Z') &&
      Date.parse(row.startedAt) < Date.parse(other.endedAt ?? '9999-12-31T00:00:00Z'),
  );

const downtimesMatching = (query) => {
  const from = query.get('startedFrom');
  const to = query.get('startedTo');

  return keep(state.downtimes, [
    byNum(query, 'equipmentId', 'equipmentId'),
    byText(query, 'reasonCode', 'reasonCode'),
    (row) => bool(query, 'openOnly') !== true || (row.endedAt ?? null) === null,
    (row) => bool(query, 'overlappingOnly') !== true || overlapsAnother(row, state.downtimes),
    (row) => from === null || from === '' || localDayOf(row.startedAt) >= from,
    (row) => to === null || to === '' || localDayOf(row.startedAt) <= to,
  ]);
};

on('GET', '/maintenance/downtimes', (_p, query) =>
  page(downtimesMatching(query).map(withDowntimeDuration), query),
);

const MINOR_STOP_THRESHOLD_MINUTES = 5;

const groupTotals = (rows, keyOf, labelOf) => {
  const buckets = new Map();

  for (const row of rows) {
    const key = keyOf(row);
    const bucket = buckets.get(key) ?? { count: 0, totalMinutes: 0 };
    bucket.count += 1;
    bucket.totalMinutes += downtimeMinutes(row) ?? 0;
    buckets.set(key, bucket);
  }

  const whole = [...buckets.values()].reduce((sum, bucket) => sum + bucket.totalMinutes, 0);

  return [...buckets.entries()].map(([key, bucket]) => ({
    ...labelOf(key),
    count: bucket.count,
    totalMinutes: bucket.totalMinutes,
    sharePercent: whole === 0 ? 0 : Math.round((bucket.totalMinutes / whole) * 1000) / 10,
    averageMinutes:
      bucket.count === 0 ? 0 : Math.round((bucket.totalMinutes / bucket.count) * 10) / 10,
  }));
};

on('GET', '/maintenance/downtimes/summary', (_p, query) => {
  const rows = downtimesMatching(query);
  const closed = rows.filter((row) => (row.endedAt ?? null) !== null);
  const minor = closed.filter((row) => (downtimeMinutes(row) ?? 0) < MINOR_STOP_THRESHOLD_MINUTES);
  const actual = closed.reduce((sum, row) => sum + (downtimeMinutes(row) ?? 0), 0);

  return {
    operatingMinutes: 0,
    plannedDowntimeMinutes: 0,
    actualDowntimeMinutes: actual,
    availabilityPercent: null,
    openIntervalCount: rows.length - closed.length,
    overlappingIntervalCount: rows.filter((row) => overlapsAnother(row, state.downtimes)).length,
    minorStopCount: minor.length,
    minorStopMinutes: minor.reduce((sum, row) => sum + (downtimeMinutes(row) ?? 0), 0),
    minorStopThresholdMinutes: MINOR_STOP_THRESHOLD_MINUTES,
    byReason: groupTotals(
      closed,
      (row) => row.reasonCode,
      (code) => ({
        reasonCode: code,
        reasonName: closed.find((row) => row.reasonCode === code)?.reasonName ?? code,
      }),
    ),
    byEquipment: groupTotals(
      closed,
      (row) => row.equipmentId,
      (equipmentId) => ({
        equipmentId,
        equipmentCode: equipmentOf(equipmentId)?.equipmentCode ?? null,
        equipmentName: equipmentOf(equipmentId)?.equipmentName ?? null,
      }),
    ),
    byPeriod: groupTotals(
      closed,
      (row) => localDayOf(row.startedAt),
      (day) => ({ periodStart: day }),
    ),
    sessionsWithoutEquipmentCount: 0,
    correctiveMaintenanceCount: 0,
    preventiveMaintenanceCount: 0,
    breakdownsClosedWithoutOrderCount: 0,
  };
});

on('POST', '/maintenance/downtimes', (_p, _q, body, headers) =>
  idempotent('downtime-create', headers, () => {
    const created = {
      downtimeId: newId(),
      equipmentId: body?.equipmentId ?? null,
      equipmentCode: equipmentOf(body?.equipmentId)?.equipmentCode ?? null,
      reasonCode: body?.reasonCode ?? null,
      reasonName: reasonNameOf(body?.reasonCode),
      startedAt: body?.startedAt ?? null,
      endedAt: body?.endedAt ?? null,
      breakdownId: body?.breakdownId ?? null,
      workSessionId: null,
      recordedByWorkerNo: headers['x-worker-no'] ?? null,
      remarks: body?.remarks ?? null,
    };

    state.downtimes.push(created);
    return { created: withDowntimeDuration(created), status: 201 };
  }),
);

on('POST', '/maintenance/downtimes/{downtimeId}:close', (params, _q, _body, headers) =>
  idempotent(`downtime-close:${params.downtimeId}`, headers, () => {
    const found = state.downtimes.find((row) => row.downtimeId === Number(params.downtimeId));
    if (found === undefined) return null;

    found.endedAt = new Date().toISOString();
    return withDowntimeDuration(found);
  }),
);

on('POST', '/maintenance/breakdowns/{breakdownId}/attachments', (params, _q, body) => {
  const breakdown = state.breakdowns.find(
    (each) => each.breakdownId === Number(params.breakdownId),
  );

  if (breakdown === undefined) {
    return null;
  }

  const attachment = { attachmentId: newId(), fileName: body?.fileName ?? 'photo.jpg' };
  breakdown.attachments.push(attachment);
  return { created: attachment, status: 201 };
});

const attachmentBytes = new Map(state.attachments.map((row) => [row.attachmentId, row.bytes]));
const attachmentView = ({ bytes: _bytes, ...attachment }) => attachment;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

const sniffImageContentType = (bytes) => {
  if (
    bytes.length >= PNG_SIGNATURE.length &&
    bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= JPEG_SIGNATURE.length &&
    bytes.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)
  ) {
    return 'image/jpeg';
  }
  return null;
};

const MAX_ATTACHMENT_BYTES =
  10 * 1024 * 1024;

const UPLOAD_DELAY_MS = Number(process.env.MOCK_UPLOAD_DELAY_MS ?? 0);
const delay = (ms) =>
  ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

const parseMultipart = async (rawBody, contentType) => {
  if (contentType === undefined || rawBody === undefined) return null;
  try {
    return await new Response(rawBody, { headers: { 'content-type': contentType } }).formData();
  } catch {
    return null;
  }
};

const uploadIdempotency = new Map();
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');

on('POST', '/app/attachments', async (_params, _query, _body, headers, rawBody) => {
  const key = headers['idempotency-key'];
  if (key === undefined || key.trim() === '') {
    return {
      status: 400,
      created: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Idempotency-Key가 필요합니다.' },
    };
  }

  await delay(UPLOAD_DELAY_MS);

  const form = await parseMultipart(rawBody, headers['content-type']);
  if (form === null) {
    return fieldError('file', 'INVALID_BODY', '본문을 해석하지 못했습니다.');
  }

  const targetTypeCode = form.get('targetTypeCode');
  if (targetTypeCode !== 'WAREHOUSE' && targetTypeCode !== 'NOTICE') {
    return fieldError('targetTypeCode', 'INVALID', '알 수 없는 대상 유형입니다.');
  }

  const targetId = Number(form.get('targetId'));
  if (!Number.isFinite(targetId)) {
    return fieldError('targetId', 'REQUIRED', '대상을 확인할 수 없습니다.');
  }

  if (
    targetTypeCode === 'WAREHOUSE' &&
    state.warehouses.find((row) => row.warehouseId === targetId) === undefined
  ) {
    return fieldError('targetId', 'NOT_FOUND', '창고를 찾을 수 없습니다.');
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return fieldError('file', 'REQUIRED', '파일이 없습니다.');
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return {
      status: 413,
      created: {
        errors: [
          {
            scope: 'field',
            field: 'file',
            code: 'TOO_LARGE',
            message: '파일이 너무 큽니다(10MB 초과).',
          },
        ],
      },
    };
  }

  const contentType = sniffImageContentType(bytes);
  if (contentType === null) {
    return fieldError('file', 'UNSUPPORTED_TYPE', 'PNG 또는 JPEG 파일만 올릴 수 있습니다.');
  }

  const hash = hashOf(bytes);
  const remembered = uploadIdempotency.get(key);
  if (remembered !== undefined) {
    if (remembered.hash !== hash) return conflict();
    return structuredClone(remembered.result);
  }

  const attachment = {
    attachmentId: newId(),
    targetTypeCode,
    targetId,
    fileName: typeof file.name === 'string' && file.name !== '' ? file.name : 'attachment',
    contentType,
    byteSize: bytes.length,
    uploadedAt: new Date().toISOString(),
    uploadedBy: MOCK_SESSION.userId,
  };
  state.attachments.push(attachment);
  attachmentBytes.set(attachment.attachmentId, bytes);

  const result = { status: 201, created: attachment };
  uploadIdempotency.set(key, { hash, result: structuredClone(result) });
  return result;
});

on('GET', '/app/attachments/{attachmentId}/content', (params) => {
  const attachmentId = Number(params.attachmentId);
  const attachment = state.attachments.find((row) => row.attachmentId === attachmentId);
  const bytes = attachmentBytes.get(attachmentId);
  if (attachment === undefined || bytes === undefined) return null;

  return { binary: { contentType: attachment.contentType, bytes } };
});

on('GET', '/app/attachments', (_p, query) =>
  page(
    keep(state.attachments, [
      byText(query, 'targetTypeCode', 'targetTypeCode'),
      byNum(query, 'targetId', 'targetId'),
    ]).map(attachmentView),
    query,
  ),
);

const approvalRequestVersions = new Map(
  state.approvalRequests.map((row) => [row.approvalRequestId, 1]),
);

const withoutSteps = ({ steps: _steps, ...request }) => request;

const approvalDetail = (request) => ({
  request: withoutSteps(request),
  steps: request.steps ?? [],
});

const approvalRequestEtag = (request) =>
  resourceEtag('approval-request', request.approvalRequestId, approvalRequestVersions);

on('GET', '/app/approval-requests', (_p, query, _b, headers) => {
  const requestedByMe = bool(query, 'requestedByMe');
  const workerNo = headers['x-worker-no'] ?? null;

  return page(
    keep(state.approvalRequests, [
      byText(query, 'targetTypeCode', 'targetTypeCode'),
      byNum(query, 'targetId', 'targetId'),
      byText(query, 'statusCode', 'statusCode'),
      byText(query, 'approvalTypeCode', 'approvalTypeCode'),
      contains(query, 'q', 'approvalRequestNo'),
      (row) => bool(query, 'pendingOnly') !== true || row.statusCode === 'PENDING',
      (row) => bool(query, 'myTurnOnly') !== true || row.isMyTurn === true,
      (row) => requestedByMe !== true || workerNo === null || row.requestedByWorkerNo === workerNo,
    ]).map(withoutSteps),
    query,
  );
});

on('GET', '/app/approval-requests/{approvalRequestId}', (params) => {
  const request = state.approvalRequests.find(
    (row) => row.approvalRequestId === Number(params.approvalRequestId),
  );

  return request === undefined
    ? null
    : {
        status: 200,
        created: approvalDetail(request),
        headers: { ETag: approvalRequestEtag(request) },
      };
});

const decideApproval = (params, body, headers, decisionCode) => {
  const request = state.approvalRequests.find(
    (row) => row.approvalRequestId === Number(params.approvalRequestId),
  );
  if (request === undefined) return null;

  return idempotent(
    `app.approval-requests:${params.approvalRequestId}:${decisionCode}`,
    headers,
    () => {
      if (headers['if-match'] === undefined) {
        return {
          status: 400,
          created: { code: 'IF_MATCH_REQUIRED', message: 'If-Match 가 필요합니다.', errors: [] },
        };
      }

      if (!matchesEtag(headers, approvalRequestEtag(request))) return conflict();

      if (request.statusCode !== 'PENDING') {
        return {
          status: 400,
          created: {
            code: 'STATE_LOCKED',
            message: '이미 결재가 끝난 요청입니다.',
            errors: [],
          },
        };
      }

      if (decisionCode === 'REJECTED' && (body?.comment ?? '').trim() === '') {
        return {
          status: 400,
          created: { code: 'COMMENT_REQUIRED', message: '반려 사유가 필요합니다.', errors: [] },
        };
      }

      const currentStepNo = request.currentStepNo ?? 1;
      const totalStepNo = request.totalStepNo ?? 1;

      const step = (request.steps ?? []).find((row) => row.stepNo === currentStepNo);
      if (step !== undefined) {
        step.decisionCode = decisionCode;
        step.decisionAt = new Date().toISOString();
        step.decisionComment = body?.comment ?? null;
        step.isCurrent = false;
      }

      if (decisionCode === 'REJECTED' || currentStepNo >= totalStepNo) {
        request.statusCode = decisionCode;
        request.currentStepNo = currentStepNo;
        request.isMyTurn = false;
      } else {
        request.currentStepNo = currentStepNo + 1;
        const next = (request.steps ?? []).find((row) => row.stepNo === request.currentStepNo);
        if (next !== undefined) next.isCurrent = true;
        request.isMyTurn = next?.isMine ?? false;
      }

      bumpVersion(approvalRequestVersions, request.approvalRequestId);

      return {
        status: 200,
        created: approvalDetail(request),
        headers: { ETag: approvalRequestEtag(request) },
      };
    },
  );
};

on('POST', '/app/approval-requests/{approvalRequestId}:approve', (params, _q, body, headers) =>
  decideApproval(params, body, headers, 'APPROVED'),
);

on('POST', '/app/approval-requests/{approvalRequestId}:reject', (params, _q, body, headers) =>
  decideApproval(params, body, headers, 'REJECTED'),
);

const dashboardBaseDate = (query) =>
  query.get('dateTo') ?? query.get('baseDate') ?? new Date().toISOString().slice(0, 10);
const dashboardShiftDate = (baseDate, days) => {
  const date = new Date(`${baseDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
};
const dashboardNextDate = (baseDate) => dashboardShiftDate(baseDate, 1);
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

const DASHBOARD_EQUIPMENT = [
  ['RUNNING', null, null, 0, 1],
  ['RUNNING', null, null, 0, 1],
  ['STOPPED', null, '유압 이상 — 점검 중', 42, 1],
  ['RUNNING', null, null, 0, 1],
  ['CHANGEOVER', 'MOLD_CHANGE', '금형 교체', 18, 2],
  ['WAITING', null, null, 7, 2],
  ['RUNNING', null, null, 0, 2],
  ['IDLE', 'PLANNED_STOP', '계획 정지', 95, null],
].map(([statusCode, statusReasonCode, statusReasonName, sinceMinutes, line], index) => {
  const seq = index + 1;
  const running = statusCode === 'RUNNING';
  const total = running ? 1_200 + seq * 37 : seq * 50;
  const ng = running ? seq * 3 : 0;

  return {
    equipmentId: 9100 + seq,
    equipmentCode: `EQ-${String(seq).padStart(2, '0')}`,
    equipmentName: `사출기 ${String(seq)}호`,
    equipmentTypeCode: seq % 2 === 0 ? 'INJ_200' : 'INJ_100',
    equipmentTypeName: seq === 8 ? null : seq % 2 === 0 ? '200T' : '100T',
    productionLineId: line === null ? null : 9000 + line,
    productionLineName: line === null ? null : `${String(line)}라인`,
    statusCode,
    statusSince: minutesAgo(running ? 120 : sinceMinutes),
    statusReasonCode,
    statusReasonName,
    todayTotalQty: total,
    todayNgQty: ng,
    defectRate: total === 0 ? null : Math.round((ng / total) * 1000) / 10,
    standardCycleTimeSec: seq === 6 ? null : 30 + seq,
    currentWorkOrderNo:
      running || statusCode === 'CHANGEOVER' ? `WO-MOCK-${String(seq).padStart(3, '0')}` : null,
    currentItemCode:
      running || statusCode === 'CHANGEOVER' ? `ITEM-${String(seq).padStart(3, '0')}` : null,
    currentItemName: running || statusCode === 'CHANGEOVER' ? `시험 품목 ${String(seq)}` : null,
  };
});

const dashboardStatusCounts = (items) =>
  items.reduce((counts, item) => ({ ...counts, [item.statusCode]: counts[item.statusCode] + 1 }), {
    RUNNING: 0,
    STOPPED: 0,
    WAITING: 0,
    CHANGEOVER: 0,
    IDLE: 0,
  });

const DASHBOARD_ITEM_GROUPS = [
  { code: 'GRP-A', name: '제품군 A', share: 30 },
  { code: 'GRP-B', name: '제품군 B', share: 60 },
  { code: null, name: null, share: 10 },
];

on('GET', '/app/dashboard-summary', (_params, query) => {
  const baseDate = dashboardBaseDate(query);
  const plantId = query.get('plantId');
  const asOf = new Date().toISOString();

  const dateFrom = query.get('dateFrom');

  return {
    baseDate,
    ...(dateFrom === null ? {} : { dateFrom, dateTo: baseDate }),
    ...(plantId === null ? {} : { plantId: Number(plantId) }),
    asOf,
    cards: [
      {
        cardCode: 'PRODUCTION_QTY',
        label: '금일 총생산',
        value: 9_870,
        unit: 'EA',
        deltaRatio: 0.04,
        valueStatusCode: 'AVAILABLE',
      },
      {
        cardCode: 'YIELD_RATE',
        label: '양품률',
        value: 96.4,
        unit: '%',
        valueStatusCode: 'AVAILABLE',
      },
      {
        cardCode: 'AVAILABILITY_RATE',
        label: '가동률',
        value: 81.2,
        unit: '%',
        valueStatusCode: 'PARTIAL',
        excludedCount: 1,
      },
      {
        cardCode: 'UNHANDLED_ALARM',
        label: '미처리 알람',
        value: 2,
        unit: '건',
        valueStatusCode: 'AVAILABLE',
      },
    ],
    alerts: [],
    trend: {
      seriesName: '생산실적',
      unit: 'EA',
      targetValue: null,
      points: [6, 5, 4, 3, 2, 1, 0].map((daysAgo, index) => ({
        label: `D-${String(daysAgo)}`,
        value: 8_000 + index * 260,
        byItemGroup: DASHBOARD_ITEM_GROUPS.map(({ code, name, share }) => ({
          itemGroupCode: code,
          itemGroupName: name,
          totalQty: ((8_000 + index * 260) * share) / 100,
        })),
      })),
      asOf,
    },
    production: {
      totalQty: 9_870,
      goodQty: 9_792,
      ngQty: 61,
      holdQty: 17,
      defectRate: 0.6,
      byItemGroup: [
        { code: 'GRP-B', name: '제품군 B', totalQty: 5_922, goodQty: 5_880, ngQty: 32 },
        { code: 'GRP-A', name: '제품군 A', totalQty: 2_961, goodQty: 2_935, ngQty: 19 },
        { code: null, name: null, totalQty: 987, goodQty: 977, ngQty: 10 },
      ].map(({ code, name, totalQty, goodQty, ngQty }) => ({
        itemGroupCode: code,
        itemGroupName: name,
        totalQty,
        goodQty,
        ngQty,
        defectRate: Math.round((ngQty / totalQty) * 1000) / 10,
      })),
    },
    equipment: {
      asOf,
      statusCounts: dashboardStatusCounts(DASHBOARD_EQUIPMENT),
      items: DASHBOARD_EQUIPMENT,
    },
    shipment: {
      todayShippedQty: 4_200,
      todayShipmentCount: 3,
      waitingRequestCount: 5,
      oldestWaitingShipDate: dashboardShiftDate(baseDate, -12),
      nextShipment: {
        shipmentRequestId: 9301,
        shipmentRequestNo: 'SR-MOCK-0001',
        customerName: '고객 A',
        requestedShipDate: dashboardNextDate(baseDate),
        requestedQty: 1_500,
      },
      overdueCount: 1,
    },
    quality: dashboardQuality(baseDate),
  };
});

const DASHBOARD_PHENOMENA = [
  { defectCodeId: 9401, defectCode: 'DF-A', defectName: '외관 불량', qty: 40 },
  { defectCodeId: 9402, defectCode: 'DF-B', defectName: '치수 이탈', qty: 25 },
  { defectCodeId: 9403, defectCode: 'DF-C', defectName: '기능 불량', qty: 12 },
];

const dashboardDailyRates = (baseDate) =>
  [8, 7, 6, 5, 4, 3, 2, 1, 0].map((daysAgo, index) => {
    const date = new Date(`${baseDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - daysAgo);

    return {
      date: date.toISOString().slice(0, 10),
      passRate: index === 3 ? null : 95 + (index % 4),
    };
  });

const dashboardQualityBlock = (baseDate, kind) => ({
  monthPassRate: 96.4,
  prevMonthPassRate: 95.8,
  dailyPassRates: dashboardDailyRates(baseDate),
  todayLots: { accepted: 6, rejected: 1, held: 1 },
  monthLots: { accepted: 120, rejected: 5, held: 2 },
  monthDefectQty: 77,
  defectPhenomena: DASHBOARD_PHENOMENA,
  recentLots: [1, 2, 3].map((seq) => ({
    inspectionResultId: 9500 + seq,
    inspectedAt: minutesAgo(seq * 35),
    counterpartName:
      kind === 'IQC'
        ? `공급사 ${'ABC'[seq - 1]}`
        : kind === 'OQC'
          ? `고객 ${'ABC'[seq - 1]}`
          : null,
    equipmentCode: kind === 'PQC' ? `EQ-0${String(seq)}` : null,
    itemCode: `ITEM-${String(seq).padStart(3, '0')}`,
    itemName: `시험 품목 ${String(seq)}`,
    lotNo: kind === 'IQC' ? `LOT-MOCK-${String(seq)}` : null,
    qty: 420 * seq,
    judgmentCode: seq === 2 ? 'REJECTED' : seq === 3 ? 'HELD' : 'ACCEPTED',
  })),
});

const dashboardQuality = (baseDate) => ({
  iqc: {
    ...dashboardQualityBlock(baseDate, 'IQC'),
    vendorDefects: [
      { partnerId: 9601, partnerName: '공급사 A', rejectedQty: 30 },
      { partnerId: 9602, partnerName: '공급사 B', rejectedQty: 12 },
    ],
    itemDefects: [
      { itemId: 9701, itemCode: 'ITEM-001', itemName: '시험 품목 1', qty: 20 },
      { itemId: 9702, itemCode: 'ITEM-002', itemName: '시험 품목 2', qty: 9 },
    ],
    fullReinspect: null,
    receiptHoldLotCount: 2,
  },
  pqc: {
    ...dashboardQualityBlock(baseDate, 'PQC'),
    pendingLotCount: 3,
    reworkRequestCount: 1,
    equipmentDefectRates: DASHBOARD_EQUIPMENT.filter((item) => item.defectRate !== null)
      .map((item) => ({
        equipmentId: item.equipmentId,
        equipmentCode: item.equipmentCode,
        defectRate: item.defectRate,
        ngQty: item.todayNgQty,
      }))
      .sort((a, b) => b.defectRate - a.defectRate)
      .slice(0, 8),
  },
  oqc: { ...dashboardQualityBlock(baseDate, 'OQC'), customerReturnQty: 150 },
  nonconformance: {
    monthQty: 77,
    phenomena: DASHBOARD_PHENOMENA,
    causeGroups: [
      { causeCodeId: 9801, causeName: '원인 구분 A', qty: 45 },
      { causeCodeId: 9802, causeName: '원인 구분 B', qty: 32 },
    ],
    scrapQty: 20,
    reworkReleasedQty: 35,
    openCount: 4,
    overdueCount: null,
  },
});

const readBody = (request) =>
  new Promise((resolve) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks);
      let json = null;

      try {
        json = raw.length === 0 ? null : JSON.parse(raw.toString('utf-8'));
      } catch {
        json = null;
      }

      resolve({ json, raw });
    });
  });

const corsHeaders = (request) => {
  const origin = request?.headers?.origin;

  if (origin === undefined) {
    return {
      'Access-Control-Allow-Origin': '*',
      Vary: 'Origin',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
  }

  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers':
      request.headers['access-control-request-headers'] ??
      'Content-Type, Authorization, If-Match, If-None-Match',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  };
};

const sendBinary = (response, { contentType, bytes }) => {
  response.writeHead(200, {
    'Content-Type': contentType,
    ...corsHeaders(response.req),
    'Content-Length': bytes.length,
  });
  response.end(bytes);
};

const send = (response, status, payload, headers = {}) => {
  if (status === 204) {
    response.writeHead(status, {
      ...headers,
      ...corsHeaders(response.req),
      'Access-Control-Expose-Headers': 'ETag, Location',
    });
    response.end();
    return;
  }

  const body = JSON.stringify(payload);
  response.writeHead(status, {
    ...headers,
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(response.req),
    'Access-Control-Expose-Headers': 'ETag, Location',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
};

const forward = async (request, response, body, rawBody) => {
  const target = `http://127.0.0.1:${String(FALLBACK_PORT)}${request.url}`;
  const headers = { ...request.headers };
  delete headers.host;
  delete headers['content-length'];

  const isNonJsonBody = body === null && rawBody !== undefined && rawBody.length > 0;

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: isNonJsonBody ? rawBody : body === null ? undefined : JSON.stringify(body),
    });
    const text = await upstream.text();

    response.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      ...corsHeaders(response.req),
      'Access-Control-Expose-Headers': 'ETag, Location',
    });
    response.end(text);
  } catch {
    send(response, 502, {
      code: 'MOCK_FALLBACK_UNAVAILABLE',
      message: 'Prism 에 닿지 못했습니다.',
    });
  }
};

const server = createServer((request, response) => {
  void (async () => {
    if (request.method === 'OPTIONS') {
      send(response, 204, {});
      return;
    }

    const url = new URL(request.url ?? '/', `http://127.0.0.1:${String(PORT)}`);
    const { json: body, raw: rawBody } = await readBody(request);

    for (const route of routes) {
      if (route.method !== request.method) {
        continue;
      }

      const matched = route.matcher.exec(decodeURIComponent(url.pathname));

      if (matched === null) {
        continue;
      }

      const params = Object.fromEntries(route.keys.map((key, at) => [key, matched[at + 1]]));
      const result = await route.handle(params, url.searchParams, body, request.headers, rawBody);

      if (result === null) {
        send(response, 404, { code: 'NOT_FOUND', message: '씨앗에 없는 자원입니다.' });
        return;
      }

      if (result !== null && typeof result === 'object' && 'binary' in result) {
        sendBinary(response, result.binary);
        return;
      }

      if (result !== null && typeof result === 'object' && 'status' in result) {
        send(response, result.status, result.created, result.headers ?? {});
        return;
      }

      send(response, 200, result);
      return;
    }

    await forward(request, response, body, rawBody);
  })();
});

const specPaths = resolveSpecPaths();
const mergedSpecPath = writeMergedSpec(specPaths);

const prism = spawn(
  'pnpm',
  ['exec', 'prism', 'mock', mergedSpecPath, '--host', '127.0.0.1', '--port', String(FALLBACK_PORT)],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);

server.listen(PORT, HOST, () => {
  console.log(`상태 기반 목 서버: http://127.0.0.1:${String(PORT)}`);

  for (const address of lanAddresses()) {
    console.log(`  실기에서: http://${address}:${String(PORT)}`);
  }

  console.log(`  씨앗 기준일: ${state.today}`);
  console.log(`  사번: ${state.scannables.workerNos.join(' · ')}`);
  console.log(`  모르는 경로는 Prism(${String(FALLBACK_PORT)})으로 넘깁니다`);
});

const stop = () => {
  prism.kill();
  server.close();
  process.exit(0);
};

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
