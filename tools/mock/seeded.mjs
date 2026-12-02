/**
 * 상태 기반 목 서버.
 *
 * Prism 은 example 을 돌려줄 뿐 상태가 없어, 만든 것이 목록에 나타나지 않고 서로 이어진
 * 데이터도 없다. 그래서 발주가 없어 입하를 못 열고, 지시가 없어 적치를 못 열었다.
 *
 * 여기서는 씨앗 하나로 이어진 데이터를 만들고, 화면이 실제로 거는 필터를 그대로 건다.
 * 쓰기는 상태를 바꾼다 - 적치를 끝내면 지시 목록에서 빠지고, 인계하면 기록이 쌓인다.
 *
 * 모르는 경로는 Prism 으로 넘긴다. 계약 전체를 여기서 다시 구현하지 않는다.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import { toPng } from './label-canvas.mjs';
import { renderLocationLabel, renderLotLabel, renderShippingLabel } from './label-layout.mjs';
import { renderLocationTspl, renderLotTspl, renderShippingTspl } from './label-tspl.mjs';
import { networkInterfaces } from 'node:os';

import { writeMergedSpec } from '../merge-spec.mjs';
import { resolveSpecPaths } from './resolve-spec.mjs';
import { createSeed, dayOf } from './seed.mjs';

const PORT = Number(process.env.MOCK_PORT ?? 4010);
/*
 * 기본으로 모든 인터페이스에 묶는다. 실기(PDA)는 Wi-Fi 로 이 기계의 LAN 주소를 부르는데,
 * 루프백에만 묶으면 단말에서 닿지 않는다 - 화면은 「연결을 확인하세요」만 말하고 이유를
 * 알려 주지 않는다.
 */
const HOST = process.env.MOCK_HOST ?? '0.0.0.0';
/** Prism 은 뒤에 숨겨 두고 모르는 경로만 넘긴다. */
const FALLBACK_PORT = PORT + 1;

/** 실기가 부를 주소. 사람이 찾아 헤매지 않게 띄울 때 함께 적는다. */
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
/* 출고 전표의 판 번호 — 상신·전기가 If-Match 를 «필수»로 받는데 토큰을 낼 곳이 없었다. */
const goodsIssueVersions = new Map(state.goodsIssues.map((row) => [row.goodsIssueId, 1]));
/* LOT 의 판 번호 — 마감이 If-Match 를 싣는데 상세가 토큰을 내지 않아 화면이 스스로 멈췄다. */
const lotVersions = new Map(state.lots.map((row) => [row.lotId, 1]));
/*
 * 출하작업지시의 판 번호 — 공장 지정(PUT)이 If-Match 를 필수로 받는데 상세가 토큰을 내지
 * 않아 화면이 저장 요청을 내보내기 전에 스스로 멈췄다(client#1042).
 */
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

/** 계약의 `ErrorResponse` 모양 그대로. 화면은 `field` 로 어느 칸을 가리킬지 정한다(공유계약 G-1). */
const fieldError = (field, code, message) => ({
  status: 400,
  created: { errors: [{ scope: 'field', field, code, message }] },
});

const matchesEtag = (headers, expected) => headers['if-match'] === expected;
const bumpVersion = (versions, id) => versions.set(id, (versions.get(id) ?? 1) + 1);

/** 같은 쓰기 키는 최초 응답을 그대로 재생한다. 재시도가 행·발행 회차를 늘리면 안 된다. */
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
  /*
   * ⛔ **거부를 기억하지 않는다.** 기억하면 값을 고쳐 다시 보내도 옛 400 이 되돌아와
   * **영영 막힌다** — 쓰기 훅 일부가 「적용될 때까지」 키를 붙들고 있어(`keyLifetime`)
   * 같은 키가 다시 나가기 때문이다(#1157 2회차 리뷰 실측). 재생해야 하는 것은 «성공»이다.
   */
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

/**
 * 쪽 나누기. **계약은 1쪽부터 센다** — 목이 0부터 세면 화면이 규약대로 `page=1` 을 보냈을 때
 * 두 번째 쪽을 받는다.
 *
 * ⛔ **0부터로 되돌리지 않는다.** 그 상태에서는 자료가 한 쪽에 다 들어가는 목록이 전부 빈 채로
 *    떴다 — 재인쇄 사유가 「목록이 아직 준비되지 않았습니다」로 뜬 것이 그것이다(실측).
 *    저장소의 화면 28자리가 모두 `page: 1` 을 보내므로 조용히 전부 걸렸다.
 */
const page = (items, query) => {
  const size = Number(query.get('size') ?? 20);
  const asked = Number(query.get('page') ?? 1);
  /* 0 이나 음수가 와도 첫 쪽을 준다 — 목이 화면보다 먼저 죽을 이유가 없다. */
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

/** 질의로 준 축만 건다. 안 준 축으로 거르면 화면이 이유 없이 빈 목록을 받는다. */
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
/*
 * ⛔ **번호 자리는 «숫자만» 받는다.** `([^/:]+)` 로 받으면 같은 깊이의 «이름» 경로를 먼저
 * 삼킨다 — `/quality/inspection-results/{id}` 가 `…/summary` 와 `…/defect-rate-trend` 를
 * 가로채 404 를 냈다(#1157 리뷰). 목에 없는 경로는 Prism 으로 넘어가야 하는데, 가로채는
 * 순간 그 길이 막히고 **종전에 열려 있던 화면이 조용히 고장 난다.**
 *
 * ⚠ 이름으로 받는 자리(`{kind}`·`{scope}`·`{decisionCode}` 등)는 그대로 둔다 — 거기서
 * 숫자만 받으면 반대로 정상 요청이 막힌다.
 */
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

/* ── ERP 연동 현황·이력(W-06-10 · omf-all-around#358) ───────────────────────────── */

/*
 * 연동 이력 — Prism 예시는 「줄 1개 · 전체 137건」 고정이라 쪽 넘김 · 조건 · 건수가 맞는지 볼 수 없었다(#358).
 * 오늘부터 14일 전까지 송신 · 수신 건을 고르게 깔고, 화면이 거는 조건(기간 · 상태 · 연동 항목 · 방향 · 재시도 횟수)을
 * 그대로 건다. 재처리는 「대기」로 되돌리고 재시도 횟수를 올린다. 워커가 잡고 있는 건(lockedBy)은 409 workerLease.
 */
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
    /* 대략 완료 70% · 실패 15% · 대기 10% · 처리 중 5%. */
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

  /* 전문(payload)은 화면이 그리지 않는다 — 합성값만 싣는다. */
  return { ...row, payload: { sample: true } };
});

/** 한 건 재처리 — 성공이면 그 행, 거절이면 `{ status, created }`. */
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

/*
 * ERP 수신 — 받는 표 여덟(기준정보 다섯 · 전표 셋 · #358). Prism 예시는 「수주」 한 줄뿐이라 목록 · 상태 · 쪽 넘김을
 * 볼 수 없었다. 「지금 읽기」를 누르면 요청 시각이 걸리고, 4초 뒤 다음 조회 때 다 읽은 것으로 접는다.
 */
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

/*
 * ERP 송신 — 송신 항목 다섯(생산 실적 · 입고 · 출하 · 반품 · 실사 조정 · #358). Prism 예시는 「입고」 한 줄뿐이었다.
 * 짝인 송신 인터페이스가 있는 셋은 연동 이력 목의 건수를 그대로 센다. 송신 대기 건이 몇 개 안 돼 항목마다 6건씩 보탠다.
 */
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
  ['STOCK_ADJUSTMENT', '실사 조정', null, false, false, null],
];

(() => {
  const now = Date.now();
  const prefixOf = { 'IF-WO-CLOSE-SEND': 'WO', 'IF-GR-SEND': 'GR', 'IF-SHIPMENT-PGI-SEND': 'PGI' };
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

/* ── 사용자·역할·권한(W-CO-02) ───────────────────────────── */

/**
 * 부여할 수 있는 기능 권한 **후보 전부** — 권한 격자의 «열»이다.
 *
 * ⭐ **값이 화면 코드와 1:1 이다**(사용자 결정 2026-09-01 · 계약 `Permission.code`). 그래서 이
 * 표는 설계 저장소의 화면 문서(`design/wiki/screens/**`) 파일 목록에서 파생했다 — 손으로 적으면
 * 화면이 늘 때 조용히 낡고, 없는 코드를 하나 지어내면 그것을 검사하는 자리가 없어 «아무 효과
 * 없는 권한»이 된다.
 *
 * ⛔ **목이 실행 시점에 설계 저장소를 읽지 않는다.** 목은 설계 클론이 없는 기계에서도 떠야 하고,
 * 고정 참조가 아닌 체크아웃을 읽으면 어느 날 열이 저절로 달라진다. 파생한 결과를 여기 박아 둔다 —
 * 화면이 늘면 이 표도 함께 고친다.
 *
 * ⚠ **폐지된 `W-06-13` 만 뺐다.** 계약이 「2026-09-01 실측 **117** — 폐지된 W-06-13 제외」라고
 * 적어 두었고, 화면 문서 118건에서 그 하나를 빼면 정확히 117건이며 묶음별 건수도 실측과 같다
 * (`01` 26 · `02` 24 · `03` 6 · `04` 18 · `05` 17 · `06` 14 · `CO` 12).
 * ⚠ 그 뒤 적치 규칙 `W-06-14` 를 지웠다(서버 #907 · 적치 규칙 제거) — 116건, `06` 13.
 * ⛔ **통합·폐지된 POP 화면(`P-02-05` · `P-02-06` · `P-02-07` · `P-04-02`)은 빼지 않는다** —
 * 빼면 실측 건수와 어긋난다. 계약이 이름을 집어 뺀 것은 `W-06-13` 하나뿐이다.
 *
 * ⭐ `groupCode` 는 코드의 가운데 마디다 — 격자를 도메인으로 묶는 축이고, 묶지 않으면 관리자가
 * 열 117개를 옆으로 끝없이 넘긴다.
 */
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
  { code: 'W-01-04', name: '재고실사', groupCode: '01' },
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
  /* ⭐ 설계보다 앞서 만든 화면이다 — 화면 코드는 사용자 결정(omf-all-around#108 · 서버 장부 P-52). */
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
  /* ⭐ 설계보다 앞서 만든 화면이다 — 화면 코드는 사용자 결정(omf-all-around#107 · 서버 장부 P-51). */
  { code: 'W-03-11', name: 'PQC 검사 등록·조회', groupCode: '03' },
  { code: 'M-04-01', name: '제품LOT 피킹 스캔', groupCode: '04' },
  { code: 'M-04-03', name: '포장 재구성 스캔', groupCode: '04' },
  { code: 'M-04-04', name: '제품입고·적치', groupCode: '04' },
  { code: 'P-04-01', name: '출하 실적 등록', groupCode: '04' },
  { code: 'P-04-02', name: '납품·포장 라벨 출력', groupCode: '04' },
  { code: 'P-04-03', name: '재작업 실적 등록', groupCode: '04' },
  { code: 'P-04-04', name: '재구성 신규 라벨 발행', groupCode: '04' },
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
  /* ⭐ 설계보다 앞서 만든 화면이다 — 화면 코드도 클라이언트가 부여했다(결정 16 · #1312). */
  { code: 'P-06-01', name: '창고 적재 위치 라벨 발행', groupCode: '06' },
  { code: 'P-06-02', name: '재고 조회', groupCode: '06' },
  /* ⭐ 설계보다 앞서 만든 화면이다 — 화면 코드는 사용자 결정(omf-all-around#109 · 서버 장부 P-80). */
  { code: 'P-04-06', name: 'OQC 출하검사 판정', groupCode: '04' },
  { code: 'W-06-08', name: '예비품 마스터', groupCode: '06' },
  { code: 'W-06-09', name: 'ERP-MES I/F 연계정의 관리', groupCode: '06' },
  { code: 'W-06-10', name: '연계 동기화 현황·실패 재처리', groupCode: '06' },
  { code: 'W-06-11', name: '마스터 변경관리 (신규 Rev 발행)', groupCode: '06' },
  { code: 'W-06-12', name: 'MES', groupCode: '06' },
  { code: 'W-06-15', name: '결재선 정의', groupCode: '06' },
  /* ERP 데이터 탭(W-06-16~23 · 「ERP 연동 현황·이력」 묶음) — 목 권한 목록에 빠져 탭이 안 보였다(#358). */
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
  /* 화면 목록(web-screen-catalog)에 있는데 빠져 있던 관리웹 화면 — 목에서도 메뉴가 서게 넣는다(#358). */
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
];

/*
 * 목에서는 시스템 운영자(역할 4)에게 모든 화면 권한을 준다 — 로컬 확인 때 메뉴가 빠지지 않게(사용자 지시 2026-11-25 · #358).
 * 다른 역할의 부여분은 씨앗 그대로 둔다.
 */
state.rolePermissions = [
  ...state.rolePermissions.filter((row) => row.roleId !== 4),
  ...APP_PERMISSIONS.map((permission, at) => ({
    rolePermissionId: 5001 + at,
    roleId: 4,
    permissionCode: permission.code,
  })),
];

/** 후보에 있는가를 O(1)로 본다 — 격자는 체크박스 117개를 한 번에 보낸다. */
const permissionCodes = new Set(APP_PERMISSIONS.map((permission) => permission.code));

/** 「사용자·역할·권한 관리」 화면 자신. 이 권한의 보유자가 0명이 되면 되돌릴 사람이 없다. */
const ADMIN_PERMISSION_CODE = 'W-CO-02';

/* 역할의 판 번호 — 상세가 If-Match 에 실을 토큰을 내야 한다(계약 GET /app/roles/{roleId}). */
const roleVersions = new Map(state.roles.map((role) => [role.roleId, 1]));

const findRole = (params) =>
  state.roles.find((role) => role.roleId === Number(params.roleId)) ?? null;

const grantsOf = (roleId) => state.rolePermissions.filter((row) => row.roleId === roleId);

/*
 * ⛔ **쪽을 나누지 않는다**(계약 §GET /app/permissions). 목록이 화면 수만큼으로 닫혀 있는데
 *    쪽이 나뉘면, 둘째 쪽을 못 받았을 때 격자에서 열이 조용히 사라진다.
 */
on('GET', '/app/permissions', () => ({ items: APP_PERMISSIONS }));

/*
 * W-06-26 교대 관리 — 조회 · 추가 · 수정(#358 목 보강). 저장 값이 다시 읽히도록 상태를 바꾼다.
 * 공장마다 주간 · 야간 두 줄로 시작한다. 수정은 상세의 ETag 로 잠근다(어긋나면 409).
 */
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

/*
 * ⭐ **`q` 는 부분 일치·대소문자 불문이다**(2026-09-06 게이트 승인). 역할코드와 역할명 두 축을
 *    함께 본다 — 관리자는 `sys` 로도 `운영` 으로도 찾는다.
 */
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

/*
 * 상세. ⭐ **ETag 를 낸다** — 계약이 이 응답의 헤더로 낙관적 잠금 토큰을 주라고 못박았고, 목이
 * 내지 않으면 수정·사용 중지가 If-Match 에 실을 값을 못 구해 화면이 스스로 멈춘다.
 * ⭐ **참조 건수는 서버가 센다**(공유계약 B-4) — 화면이 세면 화면마다 다르게 구현된다.
 */
on('GET', '/app/roles/{roleId}', (params) => {
  const role = findRole(params);

  if (role === null) return null;

  const assignedUserCount = new Set(
    state.userRoles.filter((row) => row.roleId === role.roleId).map((row) => row.appUserId),
  ).size;
  /* 역할코드를 가리키는 것은 배정(user_role)과 부여(role_permission) 둘이다. */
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

/*
 * 전체 치환. ⭐ **개별 부여·회수가 아니라 최종 상태를 통째로 받는다**(계약 · 공유계약 B-6) —
 * 체크박스 화면이 서버와 어긋날 여지를 없앤다.
 *
 * ⭐ **상태를 실제로 바꾼다.** Prism 예시로 답하면 저장 뒤 다시 읽었을 때 옛 값이 돌아와,
 * 화면이 저장에 실패한 것처럼 보인다 — 왕복 확인이 목의 존재 이유다.
 */
on('PUT', '/app/roles/{roleId}/permissions', (params, _query, body, headers) =>
  /*
   * 멱등 범위를 역할별로 가른다 — 두 역할을 잇달아 저장할 때 같은 키가 섞이면 뒤엣것이
   * 앞엣것의 응답으로 재생돼 「저장했는데 안 바뀐다」가 된다.
   */
  idempotent(`role-permissions-${params.roleId}`, headers, () => {
    const role = findRole(params);

    if (role === null) return null;

    const codes = body?.permissionCodes;

    if (!Array.isArray(codes)) {
      return fieldError('permissionCodes', 'REQUIRED', '부여할 권한 코드 목록이 필요합니다.');
    }

    /*
     * ⛔ **몇째 값이 틀렸는지 자리를 적어 준다.** 격자는 체크박스를 한 번에 보내므로 「없는
     *    코드가 있다」만 오면 화면이 어느 칸을 가리켜야 할지 모른다.
     */
    const unknownAt = codes.findIndex((code) => !permissionCodes.has(code));

    if (unknownAt !== -1) {
      return fieldError(
        `permissionCodes[${String(unknownAt)}]`,
        'INVALID',
        `${String(codes[unknownAt])} 은(는) 부여할 수 있는 권한이 아닙니다.`,
      );
    }

    /* 같은 칸이 두 번 와도 부여는 한 건이다 — (역할, 권한)이 유일하다. */
    const next = [...new Set(codes)];

    /*
     * ⛔ **`LAST_ADMIN` 판정 기준은 «역할»이 아니라 «그 권한을 가진 사용자 수»다**(계약 400
     *    설명 · W-CO-02 §8-6 · 사용자 결정 2026-09-01). 고객이 새 역할을 만들어 같은 권한을 준
     *    경우를 역할로 세면 못 센다. 목은 씨앗의 사용자-역할 배정(`state.userRoles`)을 근거로
     *    «사람»을 센다 — 그래서 실제 서버와 같은 기준이다.
     * ⚠ 중지된 역할은 빼고 센다 — 중지된 역할은 권한 판정에서 제외되므로(계약 :deactivate)
     *    그것으로 관리 권한이 지탱된다고 볼 수 없다.
     */
    const holders = new Set(
      state.userRoles
        .filter((assignment) => {
          const assigned = state.roles.find((row) => row.roleId === assignment.roleId);

          if (assigned === undefined || !assigned.isActive) return false;

          /* 이 저장이 반영된 «뒤»의 상태로 센다 — 저장하고 나서 후회할 수는 없다. */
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
              /* 한 칸의 문제가 아니라 저장 전체가 막히는 것이라 배너다(공유계약 G-1). */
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

/* ── 세션 ─────────────────────────────────────────────────── */

/*
 * 로그인 상태를 목에서도 실제로 가른다(#1019).
 *
 * ⚠ **종전에는 이 경로가 없어 Prism 이 계약 예시를 돌려주었다.** 예시에는 `permissions` 가
 * 없어서 POP 의 화면 후보 판정이 늘 「모른다」로 떨어졌고(`patterns/pop-access.ts`), 관리웹에
 * 가드가 서면 그 화면은 부팅부터 막힌다.
 *
 * ⭐ **처음에는 로그인된 채로 시작한다.** 목은 화면을 만드는 동안 쓰는 도구라, 켤 때마다
 * 자격을 치게 하면 없던 관문이 생긴다. 로그아웃을 누르면 실제로 끊기고, 그 뒤 로그인 화면이
 * 제 노릇을 하는지도 목만으로 볼 수 있다.
 *
 * ⛔ **자격을 검사하지 않는다.** 여기서 아이디·비밀번호를 판정하기 시작하면 씨앗에 계정 표를
 * 두어야 하고, 그것은 목이 흉내 낼 값이 아니다 — 잠금·남은 시도 횟수는 서버의 상태다.
 */
const MOCK_SESSION = {
  userId: 1001,
  loginId: 'hong.gd',
  userName: '홍길동',
  departmentId: 1001,
  scopes: [{ businessUnitId: 1001, plantId: 1001 }],
};

/**
 * POP 이 늘 갖고 있어야 하는 화면 코드.
 *
 * ⚠ **POP 화면 코드는 `apps/web/src/patterns/pop-screen-catalog.ts` 와 같은 값이어야 한다.**
 * 목이 계약 서버가 아니라 여기 한 벌을 더 적는다 — 어긋나면 POP 후보 목록이 조용히 줄어드니
 * 화면을 붙일 때 두 곳을 함께 고친다.
 *
 * ⛔ **역할 부여분에서 뽑지 않는다.** 세션 권한의 정본은 이제 「내 역할들이 가진 권한의
 * 합집합」(아래 `sessionPermissions`)이지만, 씨앗의 역할 넷은 개발 서버 실측을 그대로 옮긴
 * 것이라 **`P-` 로 시작하는 POP 화면이 한 건도 부여돼 있지 않다.** 합집합만 내리면 POP 후보
 * 목록이 통째로 비어(`patterns/pop-access.ts` 의 `empty`) 종전까지 열리던 POP 화면이 전부
 * 눌리지 않게 된다 — 목을 고치다 POP 을 껐다는 뜻이다. 그래서 이 고정분을 «바닥»으로 깔고
 * 역할 합집합을 그 위에 얹는다. 관리웹(W-CO-02)이 보는 축은 `W-` 쪽이라 두 축이 섞이지
 * 않는다(W-CO-02 §9-3 「관리웹은 role_permission, POP 은 terminal_process — 축을 섞지
 * 않는다」). 개발 서버가 POP 화면까지 역할에 부여하기 시작하면 이 바닥을 걷는다.
 */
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
  'P-04-01',
  'P-04-03',
  'P-04-04',
  'P-04-06',
  'P-05-01',
  'P-05-02',
  'P-06-01',
  'P-06-02',
];

/**
 * 지금 로그인한 사람에게 배정된 **사용 중인** 역할.
 *
 * ⚠ 중지된 역할은 뺀다 — 계약이 「중지된 역할은 권한 판정에서 제외한다(부여 기록은 지우지
 * 않는다)」고 못박았다(사용자 결정 2026-09-01).
 */
const sessionRoles = () => {
  const assigned = new Set(
    state.userRoles.filter((row) => row.appUserId === MOCK_SESSION.userId).map((row) => row.roleId),
  );

  return state.roles.filter((role) => role.isActive && assigned.has(role.roleId));
};

/** 내 역할들이 가진 권한의 합집합 + POP 고정분. 화면이 역할에서 권한을 다시 계산하지 않는다. */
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

/**
 * 지금 로그인한 사람의 세션.
 *
 * ⭐ **`roles`·`permissions` 를 부여 상태에서 «그때그때» 푼다.** 종전에는 두 값이 글자로 박혀
 * 있어, W-CO-02 에서 권한을 저장해도 세션은 옛 값을 그대로 돌려주었다 — 관리웹에서 권한을 준
 * 뒤 「왜 화면이 안 열리지」를 목으로는 재현조차 못 했다. 계약도 서버가 합집합으로 풀어 내리라고
 * 말한다(`Session.permissions`).
 */
const currentSession = () => ({
  ...MOCK_SESSION,
  roles: sessionRoles().map((role) => role.roleName),
  permissions: sessionPermissions(),
});

on('GET', '/app/sessions/current', () => (signedIn ? currentSession() : unauthenticated()));

/*
 * ⚠ **로그인하면 세션 쿠키를 내려 준다**(#358 · 사용자 지적 2026-11-24 「로그인이 안 된다」). 목에 없는 경로는
 * Prism 으로 넘어가는데 Prism 은 `omf_session` 쿠키가 없으면 401 을 낸다 — 쿠키가 없는 브라우저는 로그인에
 * 성공해도 첫 화면의 요청(알림 이벤트 등)이 401 이 되어 다시 로그인 화면으로 돌아갔다. 실서버도 로그인 응답에서
 * 쿠키를 심으므로 같은 흐름이다.
 */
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

/* ── 기준정보 ─────────────────────────────────────────────── */

/*
 * ⚠ **사번 축을 실제로 건다.** 종전에는 `q` 만 걸어 사번을 무엇으로 쳐도 같은 목록이 왔고,
 * 진입 화면은 그 안에 정확히 일치하는 행이 있을 때만 통과시키므로 **어느 사번이 통하는지가
 * 쪽 크기에 따라 달라졌다**(실측). 씨앗의 사번 넷이 모두 같게 동작해야 한다.
 */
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

/* 사원 탭 부서 거르기 확인용(#358) — 씨앗 작업자가 모두 부서 1001 이라 거르기가 드러나지 않았다. */
for (const [workerId, departmentId] of [
  [1003, 1003],
  [1004, 1002],
]) {
  const row = state.workers.find((worker) => worker.workerId === workerId);
  if (row !== undefined) row.departmentId = departmentId;
}

/*
 * ERP BOM 확인용 자료(#358) — 계약 예시 BOM 은 없는 품목(1001)을 가리켜 구성품이 「알 수 없음」으로만 보였다.
 * 완제품 둘 · 반제품 둘과 그 BOM 을 세우고, 품목 목록이 유형(itemTypeCode) · BOM 있는 품목만(hasBom)을 걸게 한다.
 * 먼저 등록한 처리가 이기므로 아래 기존 `/mdm/items` 보다 앞에 둔다.
 */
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

/*
 * 결재선 정의(W-06-15) — 목이 이 오퍼레이션을 몰라 계약 예시(1줄인데 「총 137건」)로 응답하던 것을 씨앗 자료로 바꾼다
 * (사용자 지시 2026-11-25 「결재선 정의 화면 데이터도 이상하다」 · #358). 읽기 세 오퍼레이션만 — 쓰기는 계약 예시 그대로다.
 * 화면이 다루는 승인 유형 8개(code-options.ts)마다 제조사업부 결재선 하나, 폐기 출고 · 재고조정은 전 사업부 공통도 하나,
 * 출고 취소 · 출하 취소는 미사용.
 */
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

/*
 * ── W-CO-08 창고 배치도 ──────────────────────────────────────
 *
 * ⚠ **판 번호가 창고 자체와 다른 축이다.** 계약 x-internal-note 가 세 갈래(배치도 자체
 *   `versionNo` · `mdm.location.version_no` · 부모 창고 ETag)로 갈려 있다고 밝히고, 이
 *   화면의 저장은 배치도 자체 `WarehouseLayout.versionNo`를 쓴다(§10 코드 수준 설계 —
 *   `layoutPath()`가 잠금 토큰 출처). 그래서 `warehouseVersions`(창고 자체 판)와 별도로
 *   `layoutVersions`를 둔다 — 같은 Map을 같이 쓰면 창고 활성화 토글처럼 배치도와 무관한
 *   쓰기가 배치도의 If-Match를 조용히 낡게 만든다.
 *
 * ⭐ 씨앗에 없는 창고(WH-02 등)도 GET은 200이어야 한다 — 도면 없는 창고도 화면이 열려야
 *   하기 때문이다(계약: 「도면이 없으면 점만 온다」). `resourceEtag`/`bumpVersion`이 이미
 *   `versions.get(id) ?? 1`로 기본값을 주므로 Map을 창고마다 미리 채우지 않아도 된다.
 */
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

    /*
     * ⛔ **통째 교체다.** `drawingAttachmentId`를 빠뜨리면 도면이 지워진다(계획 C-5·데이터
     *   손실 — 검증 수준 「중요」의 근거). 여기서 형식을 막아 주지 않는다 — 그 실수를
     *   재현하는 것은 시험(감지기)의 몫이고, 목은 계약이 준 값을 있는 그대로 저장할 뿐이다.
     */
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
      /* 빠진 크기 · 회전은 서버처럼 기본값(0.05 · 0.05 · 0)으로 채운다(#930). */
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

/*
 * 위치(서버 #890 · #901). `isLeaf`·`hasItemRestriction` 은 저장하지 않고 응답 때 센다 — 하위를 끄거나
 * 보관 품목을 바꾸면 바로 달라져야 한다.
 */
const locationView = (location) => ({
  ...location,
  isLeaf: !state.locations.some(
    (row) => row.parentLocationId === location.locationId && row.isActive,
  ),
  hasItemRestriction: state.locationItems.some((row) => row.locationId === location.locationId),
  /* 「지정 품목만 받기」(피처 009) — 저장한 값, 없으면 끔(배포 때 모든 위치 끔). */
  itemRestricted: location.itemRestricted ?? false,
});

/** 단계는 상위로 정한다 — 상위 없음 → 구역 · 구역 밑 → 랙 · 랙 밑 → 층 · 층 밑 → 셀. */
const LOCATION_LEVELS = ['ZONE', 'RACK', 'LEVEL', 'CELL'];
const levelUnder = (parent) => {
  if (parent === undefined) return 'ZONE';
  const at = LOCATION_LEVELS.indexOf(parent.locationLevelCode ?? '');

  return at < 0 ? null : (LOCATION_LEVELS[at + 1] ?? null);
};

/**
 * 코드는 서버가 발행한다 — 구역 Z01 · 랙 {구역}-R001 · 층 {랙}-L01 · 셀 {층}-C01, 같은 상위 안
 * 가장 큰 번호 + 1.
 */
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

/* 수정은 이름·별칭만. 상위를 다른 값으로 보내면 400 — 코드·창고·상위는 바꾸지 않는다. */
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

    /*
     * 「지정 품목만 받기」(피처 009) — 켜기는 사람이 만든 위치 · 지정 품목 1개 이상일 때만.
     * ⚠ 실서버와 다름: 「지정 밖 품목 재고 있음」 갈래는 두지 않았다(재고를 위치별로 들고 있지 않다).
     */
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

/* ── 위치 보관 품목(서버 #901) ─────────────────────────────── */

/** 지정 품목(품목 코드 순). 빈 목록이면 품목을 가리지 않는 위치다. */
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

/*
 * 통째로 바꾼다 — 빈 배열이면 지정을 모두 지운다(지정은 안내 · 피처 009).
 * ⚠ 실서버와 다름: 「지정 밖 품목의 재고가 이미 있음」(itemIds STATE_LOCKED) 갈래는 두지 않았다.
 */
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

/**
 * 적치 지시의 둬도 되는 위치(서버 #906) — 그 창고에서 품목을 보관 품목으로 걸어 둔 켜진 맨 아래
 * 위치 전부(코드 순). 사람이 만든 켜진 위치가 없는 창고는 「창고 전체」 하나, 그 밖에 비면 어디든.
 *
 * ⚠ 씨앗 지시는 갈래를 남기려고 목록을 박아 두었다(seed.mjs). 이 계산은 목이 새로 만드는 지시
 * (입고 응답)에만 쓴다.
 */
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

/*
 * ERP 품목 · 거래처 확인용 원본 칸(#358) — 서버는 품목에 erpSpec · erpItemGroupCode, 거래처에 erpPartnerCode ·
 * countryCode 를 싣는다. 씨앗에 없어 목록 열이 「—」로만 보였다. 이미 값이 있으면 건드리지 않는다.
 */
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

/* 상태 축을 실제로 건다. 무시하면 폐기한 설비가 고장 보고·점검 목록에 그대로 선다. */
on('GET', '/mdm/equipments', (_p, query) =>
  page(
    keep(state.equipments, [
      contains(query, 'q', 'equipmentCode'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);
/*
 * 설비 하나의 점검 항목 부여.
 *
 * ⛔ **쪽 목록 모양으로 답하지 않는다.** 계약은 `{assigned, effective, resolvedFromLevelCode}`
 *    이고, 작업 전 점검 관문은 그 모양이 아니면 **「부여 없음」으로 읽지 않고 조회 실패로**
 *    막는다(`work-precheck-gate/queries.ts` — 「모양이 다르면 부여 없음으로 읽지 않는다」).
 *    쪽 목록으로 답하던 탓에 작업 시작이 「점검 이력을 확인하지 못해 시작할 수 없습니다」로
 *    멈췄다(실측 2026-09-08 · 실기).
 *
 * ⚠ 부여가 없으면 `NONE` 이다 — 그것이 「점검 대상이 아니다」라는 **판정**이고, 관문은 그때
 *   통과시킨다. 「모른다」와 다르다.
 */
/*
 * 금형 조회. ⛔ **씨앗이 답하지 않으면 계약 예시가 «무엇을 물어도» 금형을 돌려준다** —
 * 자재 투입은 칸이 하나라(자재LOT·금형 같은 자리) 그 답 때문에 자재 스캔이 전부 금형으로
 * 잡혔다(실측 2026-09-08). 모르는 코드에는 **빈 목록**으로 답해야 화면이 「찾을 수 없다」를
 * 말할 수 있다.
 */
on('GET', '/mdm/molds', (_p, query) =>
  page(
    keep(state.molds, [contains(query, 'q', 'moldCode'), byText(query, 'moldCode', 'moldCode')]),
    query,
  ),
);

/* 금형 한 벌 — 러닝체인지 좌단의 「🔧 금형」 줄이 이것을 읽는다. */
on('GET', '/mdm/molds/{moldId}', (params) => {
  const mold = state.molds.find((row) => row.moldId === Number(params.moldId));

  return mold === undefined ? null : { mold };
});

/*
 * 운영 정책 한 건 — **묻는 코드의 값을 답한다**(#1093).
 *
 * ⛔ **한때 이 경로가 목에 없어 Prism 으로 넘어갔다.** Prism 은 계약 예시를 돌려주므로 어떤
 *    `policyCode` 로 물어도 «같은 한 건»(`SHOT_CONVERSION_ENABLED`)이 왔다 — 작업 전 점검
 *    게이트는 통제 수준을 물었는데 샷 환산 정책을 받았고, 값이 통제 수준(BLOCK·WARN·OFF)이
 *    아니라 「적용 정책 없음」으로 읽혔다. 목과 실서버는 데이터만 다르고 동작은 같아야 한다
 *    (사용자 지시 2026-09-12).
 *
 * ⭐ **통제 수준은 `BLOCK` 으로 둔다.** 점검 이력이 없는 설비에서 게이트가 실제로 «막는»
 *    자리를 확인할 수 있어야 한다 — 통제가 없으면 화면이 뜨지 않고 지나간다.
 */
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

  /* ⛔ 모르는 코드를 지어내지 않는다 — 「적용 정책이 없다」가 계약의 답이다. */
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

/*
 * ERP 공통코드 여덟 그룹 + 품목 유형 · BOM 상태 이름(#358 확인용). 씨앗에 없어 「ERP 공통코드」 화면이 비고 BOM 유형이
 * 영문 코드로 보였다. 이름은 ERP 수신본을 흉내 낸 예시다 — 실서버 값은 ERP 가 보낸다.
 */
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

/* 코드 그룹 목록 — 씨앗의 코드값 그룹 전부(종전에는 계약 예시 한 줄뿐이었다). */
on('GET', '/mdm/code-groups', (_p, query) => {
  const q = (query.get('q') ?? '').toLowerCase();
  const groups = Object.keys(state.codeValues)
    .sort()
    .map((groupCode, index) => ({
      codeGroupId: 3000 + index,
      groupCode,
      groupName: ERP_GROUP_NAMES[groupCode] ?? groupCode,
      description: null,
      /* 공통코드 조회 (ERP) 의 「사용 N건 · 미사용 N건」 라벨을 볼 수 있게 한 그룹은 미사용(#358 · 2026-11-24). */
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

/*
 * 수주 · ERP W/O 확인용 자료(#358) — 계약 예시는 한 줄(상태 「string」 · 번호 「값」 · 없는 고객사/품목)이라 화면 모양을
 * 볼 수 없었다. 수주 여섯 · W/O 여섯을 세우고 상태 코드 이름을 넣는다. 조건은 번호 · 고객사/품목 · 기간 · 상태만 건다.
 */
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
/* 진행(미완료 · 완료) — 서버 #851 그대로: 취소가 아니고 출하가 덜 된 라인이 있으면 미완료(화면 확인용 · 2026-11-24). */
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
/* 진행(미완료 · 완료) — 목 자료의 W/O 상태 COMPLETED 를 완료로 본다(화면 확인용 · 2026-11-24). */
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

/*
 * 사용자 · 부서 목록(#358 확인용) — 계약 예시는 한 줄에 「전체 137건」이라 화면이 선택 목록이 잘렸다고 안내했다
 * (「선택 목록이 일부만 표시됩니다」). 실제 건수와 맞는 목록을 세운다.
 */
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

/*
 * 알림 연결 설정 · 인계 작업 종류(#358 확인용) — 계약 예시는 「미설정」인데 설정 셋이 다 있고 오류도 있는 어긋난
 * 조합이고, 인계 작업 종류는 한 줄뿐이라 나머지가 코드로 보였다. 서버 정의(handover-alert-types.ts)와 같은 이름을 쓴다.
 */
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
  [
    'SHIPMENT_PACKING_REQUESTED',
    '출하 포장',
    'Đóng gói xuất hàng',
    '출하 처리로 출하가 생길 때',
    'SHIPMENT',
  ],
].map(([alertTypeCode, name, nameVi, description, targetTypeCode]) => ({
  alertTypeCode,
  name,
  nameVi,
  description,
  targetTypeCode,
}));
on('GET', '/app/handover-alert-types', () => ({ items: MOCK_HANDOVER_TYPES }));
/* 연결 오류(-124) + 발송 꺼짐을 함께 보이는 상태. 저장하면 보낸 값을 그대로 남긴다. */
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
/* 응답에 `status` 칸이 있어 목이 응답 코드 묶음으로 읽는다 — 200 으로 감싸 보낸다. */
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
/*
 * 알림 수신자 설정 · 인계작업 알림 설정(#358 확인용) — Prism 예시는 목록 요약(코드 `string` · 끔)과 상세(켬 · 수신자 1명)가
 * 서로 다른 고정 값이라 목록은 OFF · 0명인데 상세는 켜짐 · 1명으로 보였고, 저장해도 남지 않았다. 행을 상태로 들고
 * 요약 · 상세 · 저장이 같은 값을 쓰게 한다. 행이 없으면 서버 미설정 기본값(끔 · 끔 · 0명)이다.
 */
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
/* 행 열쇠 → { enabled, zaloEnabled, userIds, version } */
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
/* 부서 × 이벤트. 예시 이벤트(코드 `string`)에 생산1팀 행 하나 — 종전 상세 예시와 같은 값(켬 · 끔 · 홍길동). */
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

/*
 * 단말 단건 — POP 등록 검증이 부르는 자리(#999 · 공유계약 F-4).
 *
 * ⭐ **계약 예시 서버는 `terminalTypeCode` 를 `"string"` 으로 답한다.** 화면은 `POP` 일 때만
 *    등록을 적용하므로(다른 유형은 관리자에게 맞는 등록 정보를 요청하도록 안내한다), 예시
 *    값으로는 등록 흐름을 끝까지 볼 수 없다. 여기서 실제 유형 코드를 세운다.
 *
 * ⚠ **토큰을 검증하지 않는다.** 서명·세대·활성 판정은 서버 몫이고 목은 그 자리를 흉내 내지
 *    않는다 — 401·403 갈래는 실서버에서 본다.
 */
/*
 * ⛔ **단말 번호를 무시하지 않는다.** 한때 어떤 번호로 물어도 같은 단말 하나를 답했다 —
 *    실서버는 단말마다 다른 설비를 답하므로 「설비가 다르면 화면이 어떻게 도는가」를 목으로는
 *    볼 수 없었다(사용자 지시 2026-09-12 · 데이터만 다르고 동작은 같아야 한다).
 *
 * ⭐ **두 단말이 서로 다른 설비에 붙어 있다.** 1001 은 오늘 점검에 합격한 설비(5001)라
 *    작업 전 점검 게이트가 통과로 지나가고, 1002 는 점검 이력이 없는 설비(5002)라 게이트가
 *    실제로 «막는» 자리를 보여 준다 — 둘 다 있어야 그 갈래를 갈라 볼 수 있다.
 */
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

/*
 * ⛔ **모르는 단말을 아는 척하지 않는다**(#1137 · 앞선 리뷰 지적). 한때 어떤 번호로 물어도
 *    POP-A-01 을 답했다 — 실서버는 없는 단말·폐기된 세대를 401 로 묶으므로(공유계약 F-4),
 *    등록이 거절되는 갈래를 **목에서는 한 번도 볼 수 없었다.** 목과 실서버는 데이터만 다르고
 *    동작은 같아야 한다(사용자 지시 2026-09-12).
 */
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

/*
 * POP 등록 확인(P-7)과 화면 이동 후보(P-10) — 브라우저로 POP 을 열어 화면을 확인하는 데 필요하다(#1268).
 * 없으면 등록 적용이 405 로 멈추고, [화면 이동] 이 「확인하지 못했습니다」로 잠긴다.
 *
 * ⚠ **화면 후보는 실서버와 다르다.** 실서버는 아직 단말과 무관하게 `P-01-01` 하나로 고정해 두었는데
 *   (서버 규칙 미정 · 서버팀 요청 전달됨), 목은 설치된 POP 화면 전부를 준다 — 화면을 하나씩 열어
 *   확인하는 용도다. 서버 규칙이 정해지면 그에 맞춘다.
 */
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
    'P-04-01',
    'P-04-03',
    'P-04-04',
    'P-04-06',
    'P-05-01',
    'P-05-02',
    'P-06-01',
    'P-06-02',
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

/* ── 추적 ─────────────────────────────────────────────────── */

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

/*
 * ⭐ **ETag 를 낸다.** 생산 LOT 마감이 이 응답의 토큰을 `If-Match` 로 되돌려 보내는데, 토큰이
 *    없으면 화면이 **요청을 아예 내지 않는다**(`flow-mutations` — 「LOT 상태를 확인하지 못해
 *    마감을 보내지 않습니다」). 네트워크에 아무것도 뜨지 않아 서버 오류처럼 보이지 않는다.
 */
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

/*
 * 생산 LOT 완료 — **실적 입력 → 마감 → 포장** 체인의 가운데 토막이다(#1031).
 *
 * ⚠ 이 경로가 없어 계약 예시 서버가 받아 `400 STATE_LOCKED` 를 돌려주었고, 88단계 시험이
 *   46번에서 멈춰 뒤따르는 포장·납품 라벨까지 볼 수 없었다.
 *
 * ⛔ **완료를 `lifecycleStatusCode` 에 적지 않는다** — 계약이 「완료는 `completedAt`(시각)이,
 *    폐번은 `lifecycleStatusCode` 가 담는다」로 두 축을 갈랐다(omf-mes#269). 여기서 바꾸는
 *    것은 시각 하나다.
 */
on('POST', '/trace/lots/{lotId}:complete', (params, _q, body, headers) => {
  const lot = state.lots.find((each) => each.lotId === Number(params.lotId));
  if (lot === undefined) return null;

  return idempotent(`trace.lots:${params.lotId}:complete`, headers, () => {
    /* 공유계약 C-8 — 영업일과 단말 시각을 둘 다 받는다. */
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

    /*
     * ⚠ `If-Match` 는 **선택**이다(계약 · 공유계약 C-9) — 오프라인 큐에 쌓인 요청은 토큰을
     *    싣지 않는다. 실어 보냈으면 맞는지 본다.
     */
    if (
      headers['if-match'] !== undefined &&
      !matchesEtag(headers, resourceEtag('lot', lot.lotId, lotVersions))
    ) {
      return conflict();
    }

    /* 되돌릴 수 없는 전이다 — 두 번째 마감은 «다시 해도 되는 일»이 아니다. */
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

/*
 * LOT 현황(W-03-01) 목록 · 상태별 건수 — 씨앗 LOT 에서 만든다(2026-10-30).
 *
 * ⚠ 이 두 경로가 없어 계약 예시 서버가 답했고, 목록의 LOT(1001)이 씨앗에 없어 상세(`/trace/lots/{lotId}`)가
 *   늘 404 였다. 보류 사유도 예시 코드(`INCOMING_INSPECTION_WAIT`)라 기준값 이름으로 풀리지 않았다.
 *   보유 수량 · 창고 · 위치는 재고 잔액에서, 보류 수량 · 사유는 열린 보류에서 가져온다.
 */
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

/* 요약도 목록과 같은 조건 전체로 센다(계약 · 공유계약 L-1). */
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
  /* 계약 기본 50 — 목의 공용 쪽 나누기 기본(20)과 다르다. */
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

  /* LOT 이 없는 상태도 0건으로 센다 — 빠지면 화면이 「집계 불가」로 읽는다(계약 L-8 은 «판정 불가»만 비운다). */
  for (const [statusCode] of state.codeValues.LOT_STATUS ?? []) {
    if (![...counts.values()].some((count) => count.statusCode === statusCode)) {
      counts.set(statusCode, { statusCode, lotCount: 0 });
    }
  }

  return { counts: [...counts.values()], asOf: new Date().toISOString(), outOfScopeCount: 0 };
});

/* ── 개체(일련번호) ───────────────────────────────────────── */

/*
 * ⭐ **P-02-04 인식표 발행이 여기에 걸려 있었다.** 이 경로가 씨앗에 없어 계약 예시 서버로
 * 넘어갔고, 그쪽은 첫 예시가 오류라 발번이 항상 400 으로 되돌아왔다 — 화면 잘못이 아니라
 * 목이 답을 못 준 것이다(실측).
 *
 * ⛔ 채번 규칙을 지어내지 않는다. 계약이 「전역 유일」만 정하고 자릿수·구성은 열어 두었으므로
 *    목은 겹치지만 않게 만든다.
 */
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

/* ── 문서 발행·인쇄 ───────────────────────────────────────── */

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

/*
 * 발행 이력 목록. **씨앗 상태로 답한다** — 이 경로를 두지 않았더니 계약 예시 서버로 넘어가,
 * 어떤 LOT 을 물어도 「이미 한 건 발행됐고 인쇄는 대기」인 예시가 돌아왔다. 생산 실적 등록
 * 화면이 그것을 「발행된 라벨이 있다」로 읽어, 씨앗을 새로 띄워도 늘 재인쇄 상태로 섰다(실측).
 */
on('GET', '/app/document-issues', (_params, query) => {
  const documentTypeCode = query.get('documentTypeCode');
  const targetTypeCode = query.get('targetTypeCode');
  const targetId = num(query, 'targetId');
  /*
   * 계약이 둔 축이다 — 「소속 LOT 로 찾는다. 개체 단위 출력물을 LOT 단위로 모아 볼 때 쓴다」
   * (`listDocumentIssues`).
   *
   * ⛔ **대상 번호로 대신 맞추지 않는다.** `issue.lotId` 가 비어 있는 줄(소속 LOT 을 기록하지
   *    않은 개체 발행)에 `targetId` 를 끼워 넣으면, 유형이 다른 번호가 우연히 같을 때 엉뚱한
   *    줄이 섞인다. 모르는 것은 맞추지 않는다.
   */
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
    /*
     * 납품 라벨의 대상은 출하 단위다 — 서버 `document-issue-create-rules.ts` DELIVERY_LABEL:
     * 마감(CLOSED)된 단위만 발행하고, 아니면 422 STATE_LOCKED(`targets[i].targetId`).
     */
    const lockedAt = (body?.targets ?? []).findIndex(
      (target) =>
        target.targetTypeCode === 'SHIPPING_UNIT' &&
        state.shippingUnits.find((row) => row.shippingUnitId === target.targetId)?.statusCode !==
          'CLOSED',
    );
    if (lockedAt >= 0) {
      return {
        status: 422,
        created: {
          errors: [
            {
              scope: 'field',
              field: `targets[${String(lockedAt)}].targetId`,
              code: 'STATE_LOCKED',
              message: '마감된 출하 단위만 납품 라벨을 발행할 수 있습니다.',
            },
          ],
        },
      };
    }

    const items = (body?.targets ?? []).map((target) => {
      const shippingUnit =
        target.targetTypeCode === 'SHIPPING_UNIT'
          ? state.shippingUnits.find((row) => row.shippingUnitId === target.targetId)
          : undefined;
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
        /* 출하 단위는 LOT 이 여럿이라 null 이다(서버 U-18). */
        lotId: shippingUnit === undefined ? target.lotId : null,
        /* 계약의 DocumentIssue 가 LOT 번호를 함께 낸다 — 화면의 결과 띠가 이 값을 읽는다. */
        lotNo: shippingUnit === undefined ? (lot?.lotNo ?? null) : null,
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
          displayName:
            shippingUnit?.shippingUnitNo ??
            location?.locationCode ??
            lot?.lotNo ??
            String(target.targetId),
          ...(shippingUnit === undefined ? {} : { screenId: 'P-04-05' }),
        },
      };
    });

    return { created: { items, issuedCount: items.length }, status: 201 };
  }),
);

/**
 * 그려 준 출력물 — **라벨 사양서의 서식대로 그린다.**
 *
 * ⛔ **이것은 서버의 일을 대신하는 것이다.** 실제 라벨은 서버가 그리고(설계 결정 18) 화면과
 *    셸은 받은 바이트를 그대로 넘긴다. 씨앗이 그리는 이유는 그 서버가 아직 없어 **실기 인쇄를
 *    확인할 방법이 없기 때문**이며, 서버가 그리기 시작하면 이 부분은 걷힌다.
 *
 * ⚠ **2D 바코드는 읽히지 않는다.** 자리와 크기만 맞춘 모양이다(`label-canvas` 참조).
 * ⚠ `format=pdf`(성적서·보고서)는 씨앗이 만들지 않는다 — 없는 것을 png 로 대신 주면 셸이
 *   이름과 내용이 어긋난 파일을 만든다.
 */

/** 사양의 날짜 형식 — `YY-MM-DD HH:mm`, 24시간제. */
const labelDateTime = (value) => {
  const at = value === undefined ? new Date() : new Date(value);
  const pad = (part) => String(part).padStart(2, '0');

  return (
    `${pad(at.getFullYear() % 100)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ` +
    `${pad(at.getHours())}:${pad(at.getMinutes())}`
  );
};

/** 라벨은 영문·숫자만 쓴다(사양 §2-2). 한글이 섞이면 대신할 값을 쓴다. */
const ascii = (value, fallback) => {
  const text = String(value ?? '').trim();
  return text !== '' && /^[\x20-\x7e]+$/.test(text) ? text : fallback;
};

/**
 * **ASCII 밖 글자를 지우지 않고 깨진 채로 남긴다** — 위치 라벨의 이름 칸에만 쓴다.
 *
 * ⭐ **사용자 확정 2026-09-16(#1312)**: 위치명에 한글·성조 문자가 있어도 **무시하고 그대로 찍는다.
 *    라벨에서 글자가 깨져 보여도 무방하다.** 그래서 위 `ascii` 처럼 **값을 통째로 바꾸지 않는다** —
 *    바꾸면 사용자가 지정한 이름이 아닌 다른 값이 라벨에 찍혀, 「깨져 보인다」가 아니라 「거짓을
 *    말한다」가 된다.
 *
 * ⛔ **원문 바이트를 그대로 흘리지는 않는다.** 명령문은 `Buffer.from(…, 'ascii')` 로 나가는데 그
 *    변환은 글자마다 하위 7비트만 남긴다 — 한글 한 자가 따옴표나 제어 문자로 바뀌면 **명령문
 *    자체가 깨져** 프린터가 라벨을 못 낸다. 그것은 사용자가 받아들인 「글자가 깨진다」가 아니라
 *    **인쇄가 안 되는 것**이다. 그래서 칸 수는 지키되 못 그리는 자리만 눈에 보이게 남긴다.
 *
 * ⚠ **씨앗의 대역일 뿐이다.** 실제 라벨은 서버가 그린다 — 서버가 이 결정대로 움직이는지는
 *    `.client-dev/requests/2026-09-16-location-label-pop-screen.md` 요청 6의 회신으로 확인한다.
 */
const garbled = (value, fallback) => {
  const text = String(value ?? '').trim();

  if (text === '') return fallback;

  return [...text].map((character) => (/[\x20-\x7e]/.test(character) ? character : '?')).join('');
};

const itemOf = (itemId) => state.items.find((row) => row.itemId === itemId);
const uomOf = (uomId) => state.uoms.find((row) => row.uomId === uomId);

/** 출하용 100×60mm 라벨에 실을 값. 씨앗에 없는 자리는 사양 예시의 자리표시를 쓴다. */
const shippingValues = (issue) => {
  const unit = state.handlingUnits.find((row) => row.handlingUnitId === issue.targetId);
  const contents = state.handlingUnitContents.filter(
    (row) => row.handlingUnitId === issue.targetId,
  );
  const first = contents[0];
  const item = first === undefined ? undefined : itemOf(first.itemId);
  const lot = state.lots.find((row) => row.lotId === first?.lotId);
  const quantity = contents.reduce((total, row) => total + Number(row.qty ?? 0), 0);

  return {
    type: 'SHIP',
    status: ascii(unit?.statusCode, 'RELEASED'),
    /*
     * 납품처는 씨앗에 출하가 없어 채울 자리가 없다.
     * ⛔ **고객사로 읽힐 값을 두지 않는다**(공개 저장소). 자리를 채우는 합성값이다.
     */
    shipTo: 'SAMPLE CUSTOMER CO., LTD.',
    customerPartNo: ascii(item?.customerItemCode, ascii(item?.itemCode, 'SAMPLE-CP-0001')),
    partNo: ascii(item?.itemCode, 'SAMPLE-FG-0001'),
    partName: ascii(item?.labelName, ascii(item?.itemCode, 'SAMPLE PART')),
    lotNo: ascii(lot?.lotNo, 'SAMPLE-LOT-0001'),
    qty: `${quantity > 0 ? quantity.toLocaleString('en-US') : '100'} ${ascii(uomOf(first?.uomId)?.uomCode, 'EA')}`,
    boxNo: ascii(unit?.handlingUnitNo?.slice(-5), '07/40'),
    shipmentNo: ascii(unit?.handlingUnitNo, 'SAMPLE-SH-0001'),
    shipDt: labelDateTime(issue.issuedAt),
    seed: issue.documentIssueLogId,
  };
};

/**
 * 그 발행이 가리키는 «라인»의 수량. 없으면 `null` — 부르는 쪽이 LOT 수량으로 물러선다.
 *
 * 지금은 출고 라인 하나뿐이다. 다른 유형이 라인 축을 갖게 되면 여기에 함께 적는다.
 */
const issueQtyOf = (issue) => {
  if (issue?.targetTypeCode !== 'GOODS_ISSUE_LINE') return null;

  const line = state.goodsIssueLines.find((row) => row.goodsIssueLineId === Number(issue.targetId));

  return line?.issueQty ?? null;
};

/** 표준 80×30mm LOT 라벨에 실을 값. */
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
    /*
     * ⚠ **수량은 「그 라벨의 수량」이다**(사양서 §5.2) — LOT 이 처음 받은 수량이 아니다.
     *   출고 QR 은 출고 «라인»에 붙으므로 그 라인의 출고 수량을 싣는다. LOT 수량을 그대로
     *   실었더니 200 을 출고한 라인에 500 이 찍혔다(실측 2026-09-08).
     */
    qty: `${Number(issueQtyOf(issue) ?? lot?.initialQty ?? 1000).toLocaleString('en-US')} ${ascii(uomOf(lot?.uomId)?.uomCode, 'EA')}`,
    mfgDt: labelDateTime(lot?.manufacturedAt ?? issue.issuedAt),
    seed: issue.documentIssueLogId,
  };
};

/** Location 라벨은 대상 위치의 코드가 가장 크게 보여야 한다. */
const locationValues = (issue) => {
  const location = state.locations.find((row) => row.locationId === issue.targetId);
  const warehouse = state.warehouses.find((row) => row.warehouseId === location?.warehouseId);

  return {
    code: ascii(location?.locationCode, 'SAMPLE-LOCATION'),
    /* 이름은 깨진 채로 남긴다 — 대신할 값을 쓰면 사용자가 지은 이름이 아닌 것이 찍힌다(#1312). */
    name: garbled(location?.locationName, ascii(location?.locationCode, 'LOCATION')),
    warehouse: ascii(warehouse?.warehouseCode, 'SAMPLE-WAREHOUSE'),
    /* 회차는 인쇄면에도 찍힌다 — 데이터에만 있으면 현장에서 몇 번째 라벨인지 못 가른다(계약 rendition). */
    issueSeq: issue.issueSeq ?? 1,
    issuedAt: labelDateTime(issue.issuedAt),
    seed: issue.documentIssueLogId,
  };
};

/**
 * **출하 계열은 `DELIVERY_LABEL` 하나뿐이다.** 나머지는 전부 표준 80×30 이다(사용자 확인 2026-09-08).
 *
 * ⛔ **포장 라벨을 여기 넣지 않는다.** 이름이 「출하 계열」처럼 보인다는 이유로 함께 두었더니
 *    포장 라벨·인식표 재출력이 100×60 으로 나왔다 — 화면에서 실측으로 잡힌 결함이다.
 *
 * ⚠ **100×60 인 라벨이 하나 더 생겼다** — Location 고정 표지다(사용자 확정 2026-09-16 · #1312).
 *   그렇다고 이 목록에 넣지 않는다 — 이 목록은 「크기」가 아니라 **「출하용 서식으로 그린다」** 는
 *   뜻이고, 위치 라벨은 자기 서식이 따로 있다. 위 사고가 난 까닭이 정확히 **크기로 뭉뚱그린 것**이라,
 *   종류를 하나씩 세는 형태를 지킨다.
 */
const SHIPPING_TYPES = ['DELIVERY_LABEL'];

/**
 * 이 단말이 쓸 수 있는 프린터.
 *
 * ⚠ **계약상 이 목록은 «서버»가 가진다**(`/app/printers` — 「이 단말이 쓸 수 있는 프린터」).
 *   화면은 서버가 준 이름을 그대로 보인다. 그래서 씨앗이 답하지 않으면 계약 예시의
 *   「샘플 라벨 프린터 A」가 화면에 뜨고, 실제로 인쇄가 나가는 Windows 프린터와 이름이 다르다.
 *
 * ⚠ **실기 확인에서는 이름이 맞아야 한다** — 어느 프린터로 나가는지 화면과 실물이 어긋나면
 *   「눌렀는데 딴 데서 나온다」를 가릴 수 없다. 그래서 이름을 환경 변수로 받는다.
 *
 *   POP_MOCK_PRINTER="ZDesigner TTP-247" pnpm mock
 *
 * ⛔ 이것은 시험용 대역이다. 서버가 이 경로를 구현하면(지금은 `x-implemented: false`) 그쪽이
 *    정본이 되고 이 핸들러는 걷힌다.
 */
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
          'PACKING_LABEL',
          'DELIVERY_LABEL',
          /* Location 고정 표지(#1312). 빠져 있으면 화면의 프린터 고르는 칸이 빈 목록이 된다. */
          'LOCATION_LABEL',
        ],
      },
    ],
  };
});

on('GET', '/app/document-issues/{documentIssueLogId}/rendition', (params, query) => {
  const format = query.get('format') ?? 'png';

  /*
   * `tspl`은 고정 계약의 명령형 라벨 형식이다. 그림으로 내려주면 단말이 그것을 드라이버에
   * 넘겨 그리므로 프린터 글꼴이 아니라 픽셀이 찍힌다 — 실기 인쇄에는 명령형을 그대로 내린다.
   */
  if (format !== 'png' && format !== 'tspl') {
    return {
      status: 415,
      created: { code: 'UNSUPPORTED_FORMAT', message: '씨앗은 png · tspl 만 냅니다.' },
    };
  }

  const issue = state.documentIssues.find(
    (row) => row.documentIssueLogId === Number(params.documentIssueLogId),
  );
  /*
   * 발행 기록이 없어도 그린다 — 인쇄 경로 확인이 기록 유무에 막히지 않게 한다.
   *
   * ⛔ **모르는 유형을 출하 계열로 «추측하지» 않는다.** 기본값을 `PACKING_LABEL` 로 두었더니
   *    씨앗에 없는 발행 기록이 전부 100×60 출하 라벨로 나왔다 — 재출력 목록은 씨앗이 아니라
   *    계약 예시 서버가 답하므로 그 화면 전부가 여기로 떨어진다(실측 2026-09-08: 인식표
   *    재출력이 출하 라벨로 떴다). 모르면 **표준 80×30** 을 그린다.
   */
  const target = issue ?? {
    documentIssueLogId: Number(params.documentIssueLogId) || 1,
    documentTypeCode: null,
    issuedAt: new Date().toISOString(),
  };

  const isShipping = SHIPPING_TYPES.includes(target.documentTypeCode);
  const isLocation = target.documentTypeCode === 'LOCATION_LABEL';

  if (format === 'tspl') {
    const commands = isLocation
      ? renderLocationTspl(locationValues(target))
      : isShipping
        ? renderShippingTspl(shippingValues(target))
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
    : isShipping
      ? renderShippingLabel(shippingValues(target))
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

/* ── 재고 ─────────────────────────────────────────────────── */

const withLabelIssued = (handlingUnit) => ({
  ...handlingUnit,
  labelIssued: state.documentIssues.some(
    (issue) =>
      issue.targetTypeCode === 'HANDLING_UNIT' && issue.targetId === handlingUnit.handlingUnitId,
  ),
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

on('GET', '/inventory/handling-units', (_p, query) =>
  page(
    keep(state.handlingUnits.map(withLabelIssued), [
      contains(query, 'q', 'handlingUnitNo'),
      byNum(query, 'warehouseId', 'warehouseId'),
      byNum(query, 'locationId', 'locationId'),
      byText(query, 'handlingUnitTypeCode', 'handlingUnitTypeCode'),
      byText(query, 'statusCode', 'statusCode'),
      (row) => {
        const asked = bool(query, 'labelIssued');
        return asked === null || row.labelIssued === asked;
      },
      (row) => {
        const lotId = num(query, 'lotId');
        return (
          lotId === null ||
          state.handlingUnitContents.some(
            (content) => content.handlingUnitId === row.handlingUnitId && content.lotId === lotId,
          )
        );
      },
    ]),
    query,
  ),
);

on('GET', '/inventory/handling-units/{handlingUnitId}', (params) => {
  const id = Number(params.handlingUnitId);
  const handlingUnit = state.handlingUnits.find((each) => each.handlingUnitId === id);

  return handlingUnit === undefined
    ? null
    : {
        handlingUnit: withLabelIssued(handlingUnit),
        contents: state.handlingUnitContents.filter((each) => each.handlingUnitId === id),
      };
});

on('GET', '/inventory/handling-units/{handlingUnitId}/contents', (params) => ({
  items: state.handlingUnitContents.filter(
    (each) => each.handlingUnitId === Number(params.handlingUnitId),
  ),
}));

on('POST', '/inventory/handling-units', (_p, _q, body) => {
  const handlingUnitId = newId();
  const created = {
    handlingUnitId,
    handlingUnitNo: `HU-2026-${String(handlingUnitId).slice(-6)}`,
    handlingUnitTypeCode: body?.handlingUnitTypeCode ?? 'BOX',
    parentHandlingUnitId: body?.parentHandlingUnitId ?? null,
    warehouseId: body?.warehouseId ?? null,
    locationId: body?.locationId ?? null,
    statusCode: 'ACTIVE',
  };

  state.handlingUnits.push(created);

  const contents = (body?.contents ?? []).map((content) => ({
    handlingUnitContentId: newId(),
    handlingUnitId,
    ...content,
  }));

  state.handlingUnitContents.push(...contents);

  /* 계약의 201 은 HandlingUnitDetailResponse 다 — 취급 단위만 내리면 화면이 번호를 못 읽는다. */
  return { created: { handlingUnit: withLabelIssued(created), contents }, status: 201 };
});

on('DELETE', '/inventory/handling-units/{handlingUnitId}', (params) => {
  const id = Number(params.handlingUnitId);
  const index = state.handlingUnits.findIndex((each) => each.handlingUnitId === id);

  if (index < 0) return null;

  const handlingUnit = state.handlingUnits[index];
  const hasContents = state.handlingUnitContents.some((each) => each.handlingUnitId === id);

  if (hasContents || handlingUnit.statusCode === 'PACKED') {
    return {
      status: 409,
      created: {
        code: 'HANDLING_UNIT_DELETE_CONFLICT',
        message: '내용물이 있거나 이미 확정된 포장 단위는 취소할 수 없습니다.',
        errors: [],
      },
    };
  }

  state.handlingUnits.splice(index, 1);
  return { status: 204, created: undefined };
});

/*
 * 포장 확정 — 내용물 N 행이 한 트랜잭션으로 실린다(P-02-08 · 계약 :pack).
 *
 * 씨앗에 두지 않으면 Prism 이 받아 계약의 «첫» 응답인 400 을 돌려준다 — 화면을 손으로
 * 확인하는 사람은 자기 입력이 틀린 줄 안다.
 *
 * 치환이라 요청에서 빠진 줄은 지워진다. 빈 내용물은 계약대로 400 이다.
 */
on('POST', '/inventory/handling-units/{handlingUnitId}:pack', (params, _q, body) => {
  const id = Number(params.handlingUnitId);
  const handlingUnit = state.handlingUnits.find((each) => each.handlingUnitId === id);

  if (handlingUnit === undefined) return null;

  const items = body?.contents ?? [];

  if (items.length === 0) {
    return {
      status: 400,
      created: {
        errors: [{ scope: 'request', code: 'EMPTY_CONTENTS', message: '담은 것이 없습니다.' }],
      },
    };
  }

  if (handlingUnit.statusCode === 'PACKED') {
    return {
      status: 409,
      created: {
        errors: [{ scope: 'request', code: 'ALREADY_PACKED', message: '이미 확정된 포장입니다.' }],
      },
    };
  }

  state.handlingUnitContents = state.handlingUnitContents.filter(
    (each) => each.handlingUnitId !== id,
  );

  const contents = items.map((content) => ({
    handlingUnitContentId: newId(),
    handlingUnitId: id,
    ...content,
  }));

  state.handlingUnitContents.push(...contents);
  handlingUnit.statusCode = 'PACKED';

  return { handlingUnit: withLabelIssued(handlingUnit), contents };
});

/* 치환이라 요청에서 빠진 줄은 지워진다. 실서버와 같은 성격이어야 화면이 그것을 시험할 수 있다. */
/*
 * 구성 치환. 계약이 이 치환에 재구성 이력을 함께 남기게 했다 - 남기지 않으면 되돌리기가
 * 없는 화면에서 수량이 왜 달라졌는지를 되짚을 자리가 없다.
 */
on('PUT', '/inventory/handling-units/{handlingUnitId}/contents', (params, _q, body) => {
  const id = Number(params.handlingUnitId);
  const before = state.handlingUnitContents.filter((each) => each.handlingUnitId === id);

  state.handlingUnitContents = state.handlingUnitContents.filter(
    (each) => each.handlingUnitId !== id,
  );

  const items = (body?.items ?? []).map((content) => ({
    handlingUnitContentId: newId(),
    handlingUnitId: id,
    ...content,
  }));

  state.handlingUnitContents.push(...items);

  const keyOf = (row) => `${String(row.itemId)}/${String(row.lotId)}`;
  const after = new Map(items.map((row) => [keyOf(row), row.qty]));
  const seen = new Map(before.map((row) => [keyOf(row), row]));

  for (const row of items) {
    if (!seen.has(keyOf(row))) {
      seen.set(keyOf(row), { ...row, qty: 0 });
    }
  }

  state.repackEvents.push({
    repackEventId: newId(),
    handlingUnitId: id,
    /* 유형을 실을 칸이 치환 본문에 없다. 서버가 정하는 자리라 재구성으로 둔다. */
    repackTypeCode: 'RECONFIGURE',
    performedBy: 1001,
    occurredAt: new Date().toISOString(),
    lines: [...seen.values()].map((row) => ({
      handlingUnitId: id,
      roleCode: 'SOURCE',
      itemId: row.itemId,
      lotId: row.lotId,
      qtyBefore: row.qty,
      qtyAfter: after.get(keyOf(row)) ?? 0,
    })),
  });

  return { items };
});

on('GET', '/inventory/handling-units/{handlingUnitId}/repack-events', (params) => {
  const id = Number(params.handlingUnitId);

  /*
   * ⚠ **줄까지 본다.** 사건이 들고 있는 `handlingUnitId` 만 보면 분할로 «새로 생긴» 쪽으로
   *   물었을 때 아무것도 답하지 않는다 — 그 포장은 사건의 줄에만 나온다. 라벨을 기다리는
   *   것이 바로 그 새 포장이라, 화면이 자기를 만든 사건을 영영 못 찾는다.
   */
  return {
    items: state.repackEvents.filter(
      (each) => each.handlingUnitId === id || each.lines.some((line) => line.handlingUnitId === id),
    ),
  };
});

/* ── 물류 ─────────────────────────────────────────────────── */

/* 목록 행(`PurchaseOrderListItem`)의 단계별 LOT 수는 계약 필수다 — 시드에 LOT 진행이 없어 빈 묶음으로 싣는다. */
on('GET', '/logistics/purchase-orders', (_p, query) =>
  page(
    keep(state.purchaseOrders, [
      byText(query, 'statusCode', 'statusCode'),
      contains(query, 'q', 'purchaseOrderNo'),
    ])
      /* 진행(미완료 · 완료)과 일자 정렬 — 계약 그대로(화면 확인용 · 2026-11-24). */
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

/*
 * 헤더 목록인데 판정은 라인 단위다 - 건 안에 사전부착과 미부착이 섞여 있을 수 있어, 그런
 * 라인을 하나라도 가진 건을 남긴다. 헤더에 없는 축이라 화면이 흉내 낼 수 없다.
 */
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

/*
 * 자재 LOT 번호 — `제품코드|수량|날짜|공급사|번호`(설계 통보 277). 서버 규칙을 흉내 낸다.
 *
 * 칸 값은 출력 가능한 ASCII 한 글자 이상, 날짜는 실재하는 YYMMDD, 번호는 0001~9999 다.
 * 대소문자는 바꾸지 않는다 - 서버가 글자 그대로 견준다.
 */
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

/** 수량 칸 정규형 — 소수 6자리에서 뒤 0 을 떼고, 정수면 소수점을 남기지 않는다. */
const normalizeLotQty = (qty) => Number(qty).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');

/**
 * MES 발번. 앞 4칸(제품코드·수량·날짜·공급사)이 같은 LOT 의 번호 최댓값 + 1 이다.
 *
 * 수량 칸은 입하 라인 수량, 공급사 칸은 입하의 공급사 거래처코드다. 9999 를 넘으면 `null`
 * 번호로 돌려 부르는 쪽이 409 를 낸다 - 다시 불러도 풀리지 않는다.
 */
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

/*
 * 자재 LOT 등록. 같은 공장에 같은 번호가 있으면 400 이다 - 409 가 아니다. 스캔값이 곧 번호라
 * 다시 불러도 풀리지 않고 사람이 다른 라벨을 스캔해야 한다.
 *
 * 공급사 채번(`SUPPLIER`)은 서버가 형식·제품코드·공급사를 보지 않는다. 목도 보지 않는다 - 그
 * 대조는 화면(M-01-02)이 해야 하는 일이라, 목이 대신 막으면 화면의 결함을 가린다.
 */
on('POST', '/trace/lots', (_p, _q, body) => {
  /*
   * ⛔ **MES 발번은 서버가 번호를 «만든다».** 계약이 「`MES` 인데 `lotNo` 를 보내면 400」이라
   *    적었으니, 보내지 않은 번호를 여기서 만들지 않으면 **번호 없는 LOT** 이 선다 —
   *    라벨의 `LOT NO.` 가 빈 채로 찍힌다(실측 2026-09-08 · 자재LOT 등록 화면).
   */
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
    /* 등록 즉시 검사 대기로 선다. 입하는 합격 전에 쓸 수 없다. */
    statusCode: 'INSPECTION_PENDING',
    completedAt: null,
  };

  state.lots.push(created);

  /* 라인이 그 LOT 을 가리키게 한다. 안 이으면 같은 라인을 다시 채울 수 있는 것으로 보인다. */
  const line = state.inboundReceiptLines.find(
    (each) => each.inboundReceiptLineId === body?.sourceId,
  );

  if (line !== undefined) {
    line.lotId = lotId;
    line.supplierLotNo = lotNo;
  }

  /*
   * ⛔ **계약 모양(`LotDetailResponse`)으로 돌려준다.** LOT 을 낱개로 돌려주던 탓에 화면이
   *    `data.lot.lotId` 에서 없는 것을 읽어 **발행이 그 자리에서 멈췄다**(실측 2026-09-08).
   *    같은 경로의 조회는 이미 이 모양이었다 — 쓰기만 갈라져 있었다.
   */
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
    /* 줄 번호는 서버가 붙인다. 없으면 화면이 「undefined번 줄」을 보인다. */
    const lineNo = index + 1;

    /* 사전부착 라인은 자재 LOT 이 함께 생기고 검사 대기로 보류된다. */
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

    /* 누적 입하가 늘어야 다음 회차의 남은 예정이 줄어든다. */
    const poLine = state.purchaseOrderLines.find(
      (each) => each.purchaseOrderLineId === line.purchaseOrderLineId,
    );

    if (poLine !== undefined) {
      poLine.receivedQty += line.receivedQty;
    }

    /*
     * P/O 배정 몫(장부 P-115) — 계약의 필수 칸이다. P/O 라인이 있는 줄은 초과분(`excessQty`)을 뺀 몫이 그 라인에
     * 들어가고, 나머지가 미배정이다. P/O 없는 줄은 전부 미배정이다.
     */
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

/**
 * 사전부착 라벨 번호 검사 — 서버의 입하 등록·분리 등록과 같은 네 가지 400 을 같은 칸 경로로 낸다.
 *
 * 형식이 틀리면 코드 대조를 하지 않고, 제품코드가 틀리면 공급사를 겹쳐 싣지 않는다. 한 요청 안의
 * 겹침은 따로 판정해 같은 칸에 함께 올 수 있다. 외부 LOT 직접 입력(부착 아님)은 보지 않는다.
 */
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

/*
 * 줄마다 입하 한 건(서버 장부 P-117) — 본문은 입하 등록과 같고, 줄 하나를 한 입하로 세운다. 웹 입고 관리의 라인 표
 * 입하와 PDA 라벨 미부착 일괄 입하가 쓴다. 한 줄이라도 틀리면 아무것도 세우지 않는다(서버와 같이 한 트랜잭션).
 */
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

  /* 어느 한쪽이라도 틀리면 상태를 바꾸기 전에 전부 거부한다 — 부분 성공은 허용하지 않는다. */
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

  /* 두 파트를 한 요청으로 본다 - 같은 번호가 양쪽에 실리면 뒤쪽 칸에 「겹칩니다」가 선다. */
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

/* 임시 적치의 상태값. 정상 적치와 갈려야 정위치 이동 대상을 찾을 수 있다. */
const PUTAWAY_TEMPORARY = 'COMPLETED_TEMPORARY';

/*
 * 끝난 지시를 무조건 빼면 임시 적치를 찾을 길이 없다 - 정위치 이동 대상은 완료된 임시 건이라,
 * 그 축으로 물을 때는 끝난 것을 함께 내린다.
 */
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

/*
 * 지시 상세. 잇지 않으면 계약 예시값이 내려가 모든 지시가 이미 적치된 것으로 보이고, 임시
 * 위치 적재 화면이 통째로 막힌다.
 */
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

  /* 둬도 되는 위치가 있으면 그 중 하나여야 한다. 임시 적재는 목록을 보지 않는다(서버 #906). */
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

  /* 사유는 임시 적치의 기록 항목이다. 담지 않으면 왜 임시로 두었는지가 남지 않는다. */
  if (temporary) {
    task.reasonCode = body?.reasonCode ?? null;
    task.remarks = body?.remarks ?? null;
  }

  /* 적치가 끝나면 재고가 그 위치로 간다 - 위치 확인 화면이 그 결과를 보인다. */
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

/* 집은 양은 서버가 더한다. 화면이 그 셈을 따로 하지 않는다. */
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

    /* 보류 중인 LOT 은 서버가 막는다. 화면이 비활성으로 두더라도 정본은 여기다. */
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

/*
 * 출고 전표 하나. **씨앗이 답하지 않으면 계약 예시가 답한다** — 그러면 머리에는 예시 전표
 * 번호가, 아래 줄에는 씨앗 라인이 서서 한 화면이 두 전표를 말한다(실측 2026-09-08 ·
 * 출고 QR 발행 화면).
 */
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

/*
 * 수령 전표는 출고 전표 하나에 하나다. 화면이 재수령을 사전에 막으려면 이 축으로 물어야
 * 하는데, 계약 예시로 답하면 늘 있는 것으로 보여 모든 전표가 막힌다.
 */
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

  /* 둘째 수령을 서버가 막는다. 화면이 통과시키더라도 정본은 여기다. */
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

/*
 * 실사 목록 · 라인 · 한 위치 치환 — M-01-11.
 *
 * `inProgressOnly` 의 정의는 여기서 지킨다(공유계약 G-6). 마감된 실사를 목록에 섞어 주면
 * 화면이 그것을 골라 쓰고 쓰기가 서버에서 되돌아온다.
 */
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

/*
 * 장부를 감춘 실사는 systemQty 를 빼고 내린다. 그대로 내리면 화면이 감췄다고 말하면서
 * 값은 그려, 감춘 실사가 실제로 감춰지는지 여기서 잴 수 없다.
 */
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

  /* 마감된 실사는 바꿀 수 없다. 화면이 통과시키더라도 정본은 여기다. */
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

  /*
   * 본문에 없는 이 위치의 기존 라인은 미실사로 되돌린다 — 계약이 치환이라고 못 박았다.
   * 덮어쓰기만 하면 안 센 줄을 보내지 않는 화면의 판단을 목이 재현하지 못한다.
   */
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

/*
 * ⛔ **멱등 재생을 붙인다.** 없으면 같은 키로 재전송한 것이 목에서 **전표를 한 벌 더** 만든다 —
 * 되돌릴 수 없는 폐기 전표가 둘이 되고, 브라우저 확인으로는 재시도 안전성이 드러나지 않는다.
 * 상신(`:request-approval`)에는 붙였는데 이 자리에 없어 짝이 맞지 않았다.
 */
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

    /*
     * 줄을 상태에 남긴다 — 남기지 않으면 상세 조회가 줄 0개를 내려, 방금 만든 전표가 «빈» 것으로
     * 보인다. 화면은 그것을 「줄이 없다」로 읽는다.
     */
    const lines = (bodyLines ?? []).map((line, index) => ({
      goodsIssueLineId: goodsIssueId * 100 + index + 1,
      goodsIssueId,
      ...line,
    }));

    state.goodsIssueLines.push(...lines);

    /*
     * ⛔ **전기했을 때만 재고가 빠진다.** 전에는 조건 없이 뺐다 — 승인을 기다리는 «초안»을 만든
     * 것만으로 재고가 줄어, 폐기 요청 화면이 아직 빠지지 않은 물건을 없는 것으로 보였다.
     * 계약이 「승인 ≠ 전기」를 못박은 자리(공유계약 J-8)와 정면으로 어긋났다.
     */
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

    /* 계약의 201 은 `GoodsIssueDetailResponse` 다 — 전표 하나가 아니라 «전표와 줄»이다. */
    return {
      created: { goodsIssue, lines },
      status: 201,
      headers: { ETag: resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions) },
    };
  }),
);

/**
 * 기타 출고 품의 상신.
 *
 * 핸들러가 없어 계약 예시의 400 이 그대로 나가고 있었다 — 화면은 그것을 「상태가 잠겼다」로
 * 읽는데, 실제로는 **목이 이 오퍼레이션을 모르는 것**이었다.
 */
on(
  'POST',
  '/logistics/goods-issues/{goodsIssueId}:request-approval',
  (params, _q, body, headers) => {
    const goodsIssueId = Number(params.goodsIssueId);
    const goodsIssue = state.goodsIssues.find((row) => row.goodsIssueId === goodsIssueId);

    if (goodsIssue === undefined) return null;

    /*
     * ⚠ **결재선 없음(400 ROUTE_NOT_FOUND)을 여기서 흉내 내지 않는다.** 이 목에는 결재선 상태가
     * 없고 `/app/approval-routes` 는 계약 예시로 응답한다 — 없는 상태를 보고 막으면 **늘** 막힌다.
     * 그 갈래는 화면 시험이 덮는다(`mutations.test.tsx`).
     */
    return idempotent(
      `logistics.goods-issues:${String(goodsIssueId)}:request-approval`,
      headers,
      () => {
        /*
         * ⛔ **잠금 검사가 멱등 재생보다 «뒤»에 온다.** 앞에 두면 재전송이 409 가 된다 — 첫 상신이
         * 판 번호를 올려 두 번째 시도의 토큰이 낡기 때문이다. 그러면 사용자는 «자기 요청이
         * 성공했는데» 「다른 변경이 먼저 반영되었습니다」를 본다. 같은 키의 재전송은 재생이지
         * 충돌이 아니다.
         */
        const expected = resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions);

        if (!matchesEtag(headers, expected)) return conflict();

        const approvalRequestId = newId();

        state.approvalRequests.push({
          approvalRequestId,
          approvalRequestNo: `AP-2026-${String(approvalRequestId).slice(-6)}`,
          /* ⭐ 승인 유형은 «서버가» 채운다 — 본문이 받지 않는다(omf-mes#336). */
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

/**
 * 출고 전기 — **재고가 움직이는 순간이다.**
 *
 * 핸들러가 없어 계약 예시가 답하고 있었다. 그래서 목에서는 폐기 요청을 올려도 **재고가
 * 영영 움직이지 않았고**, 승인 뒤의 끝단을 실기로 확인할 수 없었다.
 *
 * ⛔ **승인을 타는 전표는 승인 전이면 400 이다**(계약 명시 · 공유계약 B-8). 여기서 그 잠금을
 * 세워야 화면의 J-8 처리(버튼을 열고 400 을 안내로 바꾼다)가 실기로 확인된다.
 */
on('POST', '/logistics/goods-issues/{goodsIssueId}:post', (params, _q, body, headers) => {
  const goodsIssueId = Number(params.goodsIssueId);
  const goodsIssue = state.goodsIssues.find((row) => row.goodsIssueId === goodsIssueId);

  if (goodsIssue === undefined) return null;

  return idempotent(`logistics.goods-issues:${String(goodsIssueId)}:post`, headers, () => {
    /* 잠금 검사가 멱등 재생보다 «뒤»에 온다 — 재전송은 재생이지 충돌이 아니다. */
    const expected = resourceEtag('goods-issue', goodsIssueId, goodsIssueVersions);

    if (!matchesEtag(headers, expected)) return conflict();

    /*
     * ⛔ **이미 전기된 전표를 다시 전기하지 않는다.** 막지 않으면 누를 때마다 재고가 또 빠진다
     * (실측 500→490→480). 서버 쪽 판정이라 상태 값을 봐도 된다 — 화면이 그것을 파생하는 것과
     * 다른 자리다.
     */
    if (goodsIssue.statusCode === 'POSTED') {
      return {
        status: 400,
        created: {
          errors: [{ scope: 'screen', code: 'ALREADY_POSTED', message: '이미 전기된 전표입니다.' }],
        },
      };
    }

    /*
     * ⛔ **승인이 끝나기 전에는 전기하지 않는다.** 목에 결재 «판정» 상태가 없으므로 여기서는
     * 「상신된 요청이 아직 진행 중이면 막는다」로 세운다 — 승인 완료를 흉내 내지 않는다.
     */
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

    /* 전기했으므로 재고가 실제로 빠진다 — 위치 확인 화면이 그 결과를 보인다. */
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

/** 목록과 같은 모양의 단건. ⭐ **ETag 를 낸다** — 공장 지정이 이 토큰을 If-Match 로 되싣는다. */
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

/*
 * W-04-06 — 반품 입고 등록. 생성과 전기가 한 순간이다. 반품(RETURN)이면 그 LOT 이 W-04-07 의
 * 판정 후보에 함께 실린다 — 두 화면이 한 흐름이다.
 */
on('POST', '/logistics/goods-receipts', (_p, _q, body) => {
  const goodsReceiptId = newId();
  /* 번호 앞머리가 유형을 말한다. 제품 입고에 반품 번호가 붙으면 화면이 다른 것을 보인다. */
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
  /*
   * 적치 지시는 라인마다 서버가 함께 만들고 응답이 그 식별자를 싣는다. 안 만들면 화면이
   * 적치를 이어 부를 수 없어, 입고만 서고 적치가 남는 갈래와 구별되지 않는다.
   */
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

/* ── 출하 (W-04-06 원 출하 찾기 · W-04-12 확정) ───────────────── */

const shipmentEtag = (shipment) => `W/"${String(shipment.versionNo ?? 1)}"`;

/* ── 출하 단위 (P-04-05 · SHIP-UNIT-01) 가 보는 상자 저장소 ─────── */

/** 출하 단위 행과 상자 연결. 연결은 상자 하나가 한 단위에만 든다(서버 PK 가 handling_unit_id). */
state.shippingUnits = [];
state.shippingUnitBoxes = [];

/** 상자의 배분 — 상자를 출하에 잇는 근거(서버 `shipment_lot_allocation.handling_unit_id`). */
const boxAllocationsOf = (handlingUnitId) =>
  state.shipments.flatMap((shipment) =>
    (shipment.lines ?? [])
      .flatMap((line) => line.allocations ?? [])
      .filter((allocation) => allocation.handlingUnitId === handlingUnitId)
      .map((allocation) => ({ ...allocation, shipmentId: shipment.shipmentId })),
  );

/** 서버 `unassignedPackedBoxCounts` — PACKED 이고 어느 단위에도 안 든 상자를 중복 없이 센다. */
const unassignedPackedBoxCountOf = (shipment) => {
  const ids = new Set(
    (shipment.lines ?? [])
      .flatMap((line) => line.allocations ?? [])
      .map((allocation) => allocation.handlingUnitId)
      .filter((id) => id !== undefined && id !== null),
  );

  return [...ids].filter(
    (id) =>
      state.handlingUnits.find((unit) => unit.handlingUnitId === id)?.statusCode === 'PACKED' &&
      !state.shippingUnitBoxes.some((link) => link.handlingUnitId === id),
  ).length;
};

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
      /* 서버 `UNASSIGNED_PACKED_BOX_SQL` — `true` 일 때만 절을 건다. */
      (row) =>
        bool(query, 'hasUnassignedPackedBox') !== true || unassignedPackedBoxCountOf(row) > 0,
    ]).map((row) => ({ ...row, unassignedPackedBoxCount: unassignedPackedBoxCountOf(row) })),
    query,
  );
});

/*
 * 출하 LOT 배분 (P-04-01 Packing 실적 등록) — **판정을 서버가 낸다.**
 *
 * 계약 예시 서버로 넘기면 어떤 값에도 `matched: true` 로 답해, 「틀린 LOT 을 읽었을 때」를
 * 손으로 볼 수 없다(실측). 씨앗이 가진 배분으로 그 갈림을 만든다.
 */
const allocationRows = () =>
  state.shipments.flatMap((shipment) => {
    const request = state.shipmentRequests.find(
      (row) => row.shipmentRequestId === shipment.shipmentRequestId,
    );
    const customer = state.partners.find((row) => row.partnerId === request?.customerId);

    return (shipment.lines ?? []).flatMap((line) =>
      (line.allocations ?? []).map((allocation) => ({
        ...allocation,
        shipmentRequestNo: request?.shipmentRequestNo,
        customerName: customer?.partnerName,
        shippingInspectionStatusCode:
          allocation.shippingInspectionStatusCode ?? (allocation.oqcPassed ? 'PASSED' : 'PENDING'),
      })),
    );
  });

const shipmentNoOf = (shipmentId) =>
  state.shipments.find((row) => row.shipmentId === shipmentId)?.shipmentNo ?? '';

const deliveryLabelNoOf = (row) =>
  `DL-${shipmentNoOf(row.shipmentId)}-${String(row.shipmentLotAllocationId)}`;

on('GET', '/logistics/shipment-lot-allocations', (_p, query) => {
  const shipmentId = num(query, 'shipmentId');
  const q = query.get('q');
  const lotQ = query.get('lotQ');
  const unpackedOnly = bool(query, 'unpackedOnly');
  const oqcPassed = bool(query, 'oqcPassed');
  const rows = allocationRows();
  const hit = (value, needle) =>
    String(value ?? '')
      .toUpperCase()
      .includes(needle);

  /* 기존 납품라벨 재진입 — q의 검색 축은 납품라벨 번호 하나다. */
  if (q !== null) {
    const needle = q.trim().toUpperCase();

    return page(
      needle === '' ? [] : rows.filter((row) => hit(deliveryLabelNoOf(row), needle)),
      query,
    );
  }

  /* ② 생산LOT 스캔 — 이 출하에 배분된 LOT 인가. 아니면 사유를 붙여 «아니다»로 답한다. */
  if (lotQ !== null) {
    const needle = lotQ.trim().toUpperCase();
    const matched = rows.filter(
      (row) => row.shipmentId === shipmentId && needle !== '' && hit(row.lotNo, needle),
    );

    return matched.length > 0
      ? { ...page(matched, query), match: { matched: true } }
      : {
          ...page([], query),
          match: { matched: false, reasonCode: 'LOT_NOT_ALLOCATED' },
        };
  }

  /*
   * ③ 진행 표시 — 이 출하의 배분 전부.
   *
   * 포장·LOT 축을 실제로 건다. 무시하면 무엇을 물어도 배분이 있는 것으로 답해, 포장 재구성이
   * 어떤 포장을 스캔하든 「출하에 배분됐다」로 막힌다.
   */
  const handlingUnitId = num(query, 'handlingUnitId');
  const lotId = num(query, 'lotId');

  return page(
    rows.filter(
      (row) =>
        (shipmentId === null || row.shipmentId === shipmentId) &&
        (handlingUnitId === null || row.handlingUnitId === handlingUnitId) &&
        (lotId === null || row.lotId === lotId) &&
        (unpackedOnly !== true || row.allocatedQty - row.packedQty > 0) &&
        (oqcPassed === null || row.oqcPassed === oqcPassed),
    ),
    query,
  );
});

on(
  'GET',
  '/logistics/shipment-lot-allocations/{shipmentLotAllocationId}',
  (params) =>
    allocationRows().find(
      (row) => row.shipmentLotAllocationId === Number(params.shipmentLotAllocationId),
    ) ?? null,
);

on('PUT', '/logistics/shipment-lot-allocations/{shipmentLotAllocationId}', (params, _q, body) => {
  const id = Number(params.shipmentLotAllocationId);
  const allocation = state.shipments
    .flatMap((shipment) => shipment.lines ?? [])
    .flatMap((line) => line.allocations ?? [])
    .find((row) => row.shipmentLotAllocationId === id);

  if (allocation === undefined) return null;

  if (
    allocation.handlingUnitId !== undefined &&
    allocation.handlingUnitId !== null &&
    allocation.handlingUnitId !== body?.handlingUnitId
  ) {
    return {
      status: 409,
      created: {
        code: 'ALLOCATION_ALREADY_PACKED',
        message: '이미 다른 포장 단위에 연결된 배분입니다.',
        errors: [],
      },
    };
  }

  allocation.handlingUnitId = body?.handlingUnitId;
  return allocationRows().find((row) => row.shipmentLotAllocationId === id);
});

on('GET', '/logistics/shipments/{shipmentId}', (params) => {
  const shipment = state.shipments.find((row) => row.shipmentId === Number(params.shipmentId));
  return shipment === undefined
    ? null
    : { created: shipment, status: 200, headers: { ETag: shipmentEtag(shipment) } };
});

/*
 * 출하 단위 — 서버 `src/logistics/shipping-unit/` 를 옮겨 적은 최소 구현.
 *
 * ⭐ ETag 는 서버 `setEtag` 처럼 따옴표 없는 `version_no` 다. 생성 1 · 넣기/빼기/마감마다 +1.
 * ⚠ 실서버와 다름: 단말 공장 범위 · X-Worker-No 요구(401) · 취소된 출하 · 포장 실적 없음 ·
 *   다른 출하 거절 · 목록 질의(GET 목록)를 두지 않았다 — 화면 흐름 확인용 최소 범위(2026-09-17 지시).
 */
const shippingUnitEtag = (unit) => String(unit.versionNo);

/** 서버 `parseIfMatch` — `5` · `"5"` · `W/"5"` 를 받는다. */
const ifMatchVersionOf = (headers) => {
  const match = /^(?:"(\d+)"|(\d+))$/.exec((headers['if-match'] ?? '').trim().replace(/^W\//i, ''));
  return match === null ? null : Number(match[1] ?? match[2]);
};

/** 서버 오류 필터가 NotFoundException 을 바꾼 봉투. */
const notFound = (message) => ({
  status: 404,
  created: { errors: [{ scope: 'screen', code: 'NOT_FOUND', message }] },
});

const partnerRefOf = (partnerId) => {
  const partner = state.partners.find((row) => row.partnerId === partnerId);
  return {
    partnerId,
    partnerCode: partner?.partnerCode ?? '',
    partnerName: partner?.partnerName ?? '',
  };
};

const shippingUnitView = (unit) => {
  const shipment = state.shipments.find((row) => row.shipmentId === unit.shipmentId);
  const request = state.shipmentRequests.find(
    (row) => row.shipmentRequestId === shipment?.shipmentRequestId,
  );

  return {
    shippingUnitId: unit.shippingUnitId,
    shippingUnitNo: unit.shippingUnitNo,
    shippingUnitTypeCode: unit.shippingUnitTypeCode,
    statusCode: unit.statusCode,
    shipmentId: unit.shipmentId,
    shipmentNo: shipment?.shipmentNo ?? '',
    customer: partnerRefOf(request?.customerId),
    /* ⚠ 실서버와 다름: 씨앗 출하요청에 납품처가 없어 고객으로 메운다. */
    shipTo: partnerRefOf(request?.shipToPartnerId ?? request?.customerId),
    boxCount: state.shippingUnitBoxes.filter((link) => link.shippingUnitId === unit.shippingUnitId)
      .length,
    ...(unit.closedAt === null ? {} : { closedAt: unit.closedAt }),
    createdAt: unit.createdAt,
    versionNo: unit.versionNo,
  };
};

/** 서버 `ShippingUnitQueryService.get` — 상자는 seq 순, 합계는 (품목, 단위) 묶음·품목 코드 순. */
const shippingUnitDetail = (unit) => {
  const boxes = state.shippingUnitBoxes
    .filter((link) => link.shippingUnitId === unit.shippingUnitId)
    .sort((left, right) => left.seq - right.seq)
    .map((link) => ({
      handlingUnitId: link.handlingUnitId,
      handlingUnitNo:
        state.handlingUnits.find((row) => row.handlingUnitId === link.handlingUnitId)
          ?.handlingUnitNo ?? '',
      seq: link.seq,
      contents: state.handlingUnitContents
        .filter((content) => content.handlingUnitId === link.handlingUnitId)
        .map((content) => {
          const item = itemOf(content.itemId);
          return {
            itemId: content.itemId,
            itemCode: item?.itemCode ?? '',
            itemName: item?.itemName ?? '',
            lotId: content.lotId,
            lotNo: state.lots.find((row) => row.lotId === content.lotId)?.lotNo ?? '',
            qty: Number(content.qty),
            uomId: content.uomId,
            uomCode: uomOf(content.uomId)?.uomCode ?? '',
          };
        }),
    }));
  const totals = new Map();
  for (const content of boxes.flatMap((box) => box.contents)) {
    const key = `${String(content.itemId)}:${String(content.uomId)}`;
    const found = totals.get(key);
    if (found === undefined) {
      const { lotId: _lotId, lotNo: _lotNo, ...total } = content;
      totals.set(key, total);
    } else {
      found.qty += content.qty;
    }
  }

  return {
    ...shippingUnitView(unit),
    boxes,
    itemTotals: [...totals.values()].sort((left, right) =>
      left.itemCode.localeCompare(right.itemCode),
    ),
  };
};

const shippingUnitOk = (unit, status = 200) => ({
  status,
  created: shippingUnitDetail(unit),
  headers: { ETag: shippingUnitEtag(unit) },
});

const findShippingUnit = (params) =>
  state.shippingUnits.find((row) => row.shippingUnitId === Number(params.shippingUnitId));

/** 서버 `assertOpen`. */
const shippingUnitClosed = () =>
  fieldError('shippingUnitId', 'STATE_LOCKED', '이미 마감된 출하 단위입니다.');

const touchShippingUnit = (unit) => {
  unit.versionNo += 1;
  unit.updatedAt = new Date().toISOString();
};

/*
 * 서버 `ShippingUnitQueryService.list` 의 최소판 — 출하·상태로 거른다. P-04-01 라벨 상태·재출력이
 * 납품 라벨 대상 목록으로 부른다. ⚠ 실서버와 다름: 기간·정렬 축은 넣지 않았다.
 */
on('GET', '/logistics/shipping-units', (_p, query) =>
  page(
    keep(state.shippingUnits.map(shippingUnitView), [
      byNum(query, 'shipmentId', 'shipmentId'),
      byText(query, 'statusCode', 'statusCode'),
    ]),
    query,
  ),
);

on('GET', '/logistics/shipping-units/{shippingUnitId}', (params) => {
  const unit = findShippingUnit(params);
  return unit === undefined ? notFound('없는 출하 단위입니다.') : shippingUnitOk(unit);
});

/* 서버 `ShippingUnitService.create` — 201 + ETag. 번호는 SU-{UTC 오늘}-{SEQ4}. */
on('POST', '/logistics/shipping-units', (_p, _q, body, headers) =>
  idempotent('logistics.shipping-units:create', headers, () => {
    const shipment = state.shipments.find((row) => row.shipmentId === body?.shipmentId);
    if (shipment === undefined) return notFound('없는 출하입니다.');

    const typeCodes = (state.codeValues.SHIPPING_UNIT_TYPE ?? []).map(([code]) => code);
    if (!typeCodes.includes(body?.shippingUnitTypeCode)) {
      return fieldError('shippingUnitTypeCode', 'INVALID', '없는 출하 단위 유형입니다.');
    }

    const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const now = new Date().toISOString();
    const unit = {
      shippingUnitId: newId(),
      shippingUnitNo: `SU-${day}-${String(state.shippingUnits.length + 1).padStart(4, '0')}`,
      shipmentId: shipment.shipmentId,
      shippingUnitTypeCode: body.shippingUnitTypeCode,
      statusCode: 'OPEN',
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      versionNo: 1,
    };
    state.shippingUnits.push(unit);

    return shippingUnitOk(unit, 201);
  }),
);

/*
 * 서버 `ShippingUnitBoxService.addBox` — 200. 같은 단위에 같은 상자는 그대로 200(버전 안 오름).
 * 거절: 마감된 단위 · 없는 상자(404) · 포장 안 됨 · 이미 다른 단위.
 * ⚠ 실서버와 다름: 포장 실적 없음(INVALID)·다른 출하(PAIR)·취소된 출하 갈래는 두지 않았다.
 */
on('POST', '/logistics/shipping-units/{shippingUnitId}:add-box', (params, _q, body, headers) => {
  const unit = findShippingUnit(params);
  if (unit === undefined) return notFound('없는 출하 단위입니다.');

  return idempotent(`logistics.shipping-units:${params.shippingUnitId}:add-box`, headers, () => {
    if (unit.statusCode !== 'OPEN') return shippingUnitClosed();

    const box = state.handlingUnits.find((row) => row.handlingUnitNo === body?.handlingUnitNo);
    if (box === undefined) return notFound('없는 상자입니다.');
    if (box.statusCode !== 'PACKED') {
      return fieldError('handlingUnitNo', 'STATE_LOCKED', '포장 확정되지 않은 상자입니다.');
    }

    const link = state.shippingUnitBoxes.find((row) => row.handlingUnitId === box.handlingUnitId);
    if (link?.shippingUnitId === unit.shippingUnitId) return shippingUnitOk(unit);
    if (link !== undefined) {
      return fieldError(
        'handlingUnitNo',
        'UNIQUE_VIOLATION',
        '이미 다른 출하 단위에 구성된 상자입니다.',
      );
    }

    const last = Math.max(
      0,
      ...state.shippingUnitBoxes
        .filter((row) => row.shippingUnitId === unit.shippingUnitId)
        .map((row) => row.seq),
    );
    state.shippingUnitBoxes.push({
      shippingUnitId: unit.shippingUnitId,
      handlingUnitId: box.handlingUnitId,
      /* 빼기 뒤 재부여하지 않는다 — 마지막 번호에서 이어 붙인다. */
      seq: last + 1,
    });
    touchShippingUnit(unit);

    return shippingUnitOk(unit);
  });
});

/* 서버 `removeBox` — 204 가 아니라 200 + 상세. 멱등 래핑 없음(서버도 없다). */
on('DELETE', '/logistics/shipping-units/{shippingUnitId}/boxes/{handlingUnitId}', (params) => {
  const unit = findShippingUnit(params);
  if (unit === undefined) return notFound('없는 출하 단위입니다.');
  if (unit.statusCode !== 'OPEN') return shippingUnitClosed();

  const index = state.shippingUnitBoxes.findIndex(
    (row) =>
      row.shippingUnitId === unit.shippingUnitId &&
      row.handlingUnitId === Number(params.handlingUnitId),
  );
  if (index < 0) return notFound('그 출하 단위에 없는 상자입니다.');

  state.shippingUnitBoxes.splice(index, 1);
  touchShippingUnit(unit);

  return shippingUnitOk(unit);
});

/* 서버 `close` — If-Match 필수 · 낡은 판 409(ConflictResponse) · 상자 0 은 400. 편도. */
on('POST', '/logistics/shipping-units/{shippingUnitId}:close', (params, _q, _body, headers) => {
  const unit = findShippingUnit(params);
  if (unit === undefined) return notFound('없는 출하 단위입니다.');

  return idempotent(`logistics.shipping-units:${params.shippingUnitId}:close`, headers, () => {
    const expected = ifMatchVersionOf(headers);
    /* ⚠ 실서버와 다름: 서버는 계약 가드가 먼저 400 을 낸다 — 봉투 세부는 옮기지 않았다. */
    if (expected === null) return fieldError('If-Match', 'REQUIRED', 'If-Match 가 필요합니다.');
    if (unit.statusCode !== 'OPEN') return shippingUnitClosed();
    if (unit.versionNo !== expected) {
      return {
        status: 409,
        created: {
          conflictCause: 'user',
          message: '다른 사용자가 먼저 수정했습니다.',
          currentVersion: String(unit.versionNo),
        },
      };
    }
    if (!state.shippingUnitBoxes.some((row) => row.shippingUnitId === unit.shippingUnitId)) {
      return fieldError('boxes', 'INVALID', '상자가 한 개도 없는 출하 단위는 마감할 수 없습니다.');
    }

    unit.statusCode = 'CLOSED';
    unit.closedAt = new Date().toISOString();
    touchShippingUnit(unit);

    return shippingUnitOk(unit);
  });
});

/* ── 생산 ─────────────────────────────────────────────────── */

/*
 * 진척은 **물었을 때만 싣는다**(`withProgress=true` · 계약). 늘 실으면 화면이 잔여수량을
 * «항상 아는» 상태로만 서서, 「받지 못했을 때 묻지 않는다」 갈래가 목에서 서지 않는다.
 */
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
      /*
       * ⛔ **유형을 거르지 않으면 재작업 화면이 일반 지시를 받는다** — 그 지시에는 근거
       *    부적합이 없어 「원 LOT · 근거 · 처분」이 통째로 빈다(실측 2026-09-08).
       */
      byText(query, 'workOrderTypeCode', 'workOrderTypeCode'),
      /* 「열린 것만」 — 마감·완료된 지시는 실적을 더 받지 않는다. */
      (row) => open !== true || row.completedAt === null,
      contains(query, 'q', 'workOrderNo'),
    ]).map((row) => workOrderProgress(row, query)),
    query,
  );
});

/*
 * 작업지시 한 건. **이 경로가 없어 계약 예시 서버가 답하고 있었다** — 어떤 번호를 물어도
 * `workOrderNo: '값'` 인 예시가 돌아와, 생산 실적 등록 머리줄이 「MES W/O 값」으로 섰다
 * (실측 2026-09-10 · 사용자 지적).
 */
on('GET', '/production/work-orders/{workOrderId}', (params, query) => {
  const workOrder = state.workOrders.find((row) => row.workOrderId === Number(params.workOrderId));

  return workOrder === undefined ? null : workOrderProgress(workOrder, query);
});

/**
 * 작업 세션 — P-02-10 이 중단·재개를 거는 자리다.
 *
 * ⚠ **`open=true` 를 실제로 건다.** 화면은 이 축으로 물은 뒤 끝 시각으로 한 번 더 거르므로,
 * 목이 축을 무시하면 「끝난 세션에 중단을 건다」는 갈래가 목에서 아예 서지 않는다.
 */
/*
 * 자재 투입 내역 — 러닝체인지(P-02-11)의 《현재 투입》과 교체 대상 목록이 이것을 읽는다.
 *
 * ⛔ 이 경로가 비어 있으면 계약 예시 서버가 답한다 — 화면에 식별자 숫자가 그대로 선다.
 */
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

/** 세션 사건 이력. ⚠ 계약이 **쪽 나누기 없이 배열 그대로** 낸다. */
on('GET', '/production/work-sessions/{workSessionId}/events', (params) => {
  const sessionId = Number(params.workSessionId);

  return state.workSessions.some((row) => row.workSessionId === sessionId)
    ? state.workSessionEvents.filter((row) => row.workSessionId === sessionId)
    : null;
});

/**
 * 세션 구간 «안의» 사건 적재 — 단말이 보내는 것은 `STOP`·`RESUME` 뿐이다.
 *
 * ⛔ **같은 방향을 두 번 받지 않는다.** 화면이 버튼을 잠가 막지만 큐가 늦게 도착하는 갈래가
 * 있어 서버도 막아야 한다 — 세션 사건은 정정 경로가 없다. 목이 이걸 통과시키면 화면의
 * 마지막 방어선을 시험할 수 없다.
 */
on('POST', '/production/work-sessions/{workSessionId}/events', (params, _q, body, headers) => {
  const session = state.workSessions.find(
    (row) => row.workSessionId === Number(params.workSessionId),
  );

  if (session === undefined) {
    return null;
  }

  /* ⚠ 노드가 준 헤더 객체다 — 키는 소문자이고 `Headers` 가 아니다. */
  const workerNo = headers['x-worker-no'];

  if (workerNo === undefined) {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 사건을 적재하지 않습니다.' },
    };
  }

  const type = body?.eventTypeCode;

  /* ⛔ 구간의 경계(START·END)는 세션을 열고 닫는 오퍼레이션이 만든다 — 단말이 보내지 않는다. */
  if (type !== 'STOP' && type !== 'RESUME') {
    return {
      status: 400,
      created: { code: 'EVENT_TYPE_NOT_ALLOWED', message: '단말이 적재할 수 없는 유형입니다.' },
    };
  }

  /*
   * ⭐ **멱등 키로 먼저 거른다.** 큐는 재전송에 같은 키를 다시 쓴다 — 목이 이걸 무시하면
   * 재전송 갈래를 밟을 때마다 사건이 늘어, 「닿았는데 실패로 읽히는가」를 목에서 볼 수 없다.
   */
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
    /*
     * ⭐ **표시명을 함께 낸다**(계약 `WorkSessionEvent.reasonName`). 유형마다 사유의 코드
     * 그룹이 달라(공유계약 A-25) 화면이 자기 목록으로는 남의 유형을 못 푼다 — 목이 이름을
     * 빼면 화면이 코드를 그대로 그리는 갈래만 시험하게 된다.
     */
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

/**
 * W/O 층의 중단·재개 — **세션 사건과 다른 층이다**(2026-09-06 게이트 승인).
 *
 * ⭐ **세션을 닫지 않는다.** 중단해도 세션은 열려 있고(`endedAt` 이 빈 채), 세션의 상태를
 * 옮기는 것은 사건 적재(`events` 의 `STOP`)다. 목이 두 층을 한 번에 옮겨 버리면 **화면이
 * 호출을 하나만 보내도 통과해**, 이번 개정이 요구한 「둘 다 부른다」를 목에서 볼 수 없다.
 */
const holdWorkOrder = (params, body, headers, next) => {
  const workOrder = state.workOrders.find((row) => row.workOrderId === Number(params.workOrderId));

  if (workOrder === undefined) {
    return null;
  }

  /* ⚠ 노드가 준 헤더 객체다 — 키는 소문자이고 `Headers` 가 아니다. */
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
  /* 보류 사유는 세션 사건과 «같은» 그룹을 쓴다 — 전용 그룹은 접혔다. */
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

/**
 * 세션 닫기 — **구간의 경계는 이 오퍼레이션이 만든다.**
 *
 * ⭐ 끝 시각을 찍으면서 상태도 「종료」로 옮기고 `END` 사건을 **같은 트랜잭션으로** 남긴다.
 * 단말은 그 사건을 따로 보내지 않는다 — 목이 남기지 않으면 화면이 이력에서 종료를 못 본다.
 *
 * ⛔ **이미 닫힌 세션은 409 다.** 큐가 늦게 도착하는 갈래가 있어 서버도 막아야 한다.
 */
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

  /* 단말 시계가 시작보다 앞서면 400 이다(계약). */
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

/*
 * 작업 전 점검 통제 판정 — `P-02-02` 게이트가 «뜨는 순간» 스스로 남기는 기록이다(#1093 ①).
 *
 * ⛔ **목이 이 경로를 갖고 있지 않았다.** 상태 기반 목이 모르는 경로는 Prism 으로 넘어가고
 *    Prism 은 이 본문을 거부해 400 을 냈다 — 그러면 게이트가 판정을 남기지 못해 **차단
 *    상태에서 「돌아가기」밖에 남지 않는다.** 목과 실서버는 «데이터»만 다르고 동작은 같아야
 *    한다(사용자 지시 2026-09-12).
 *
 * ⭐ **차단도 남긴다**(스펙 §5-8 · §9-3). 차단이면 작업 세션이 열리지 않아 세션 사건으로는
 *    남길 곳이 없다 — 안 보이는 것과 안 남기는 것은 다르다.
 *
 * ⛔ **사번을 본문에서 읽지 않는다.** 귀속은 `X-Worker-No` 헤더가 나르고 서버가 옮겨 적는다.
 */
on('POST', '/production/precheck-decisions', (_p, _q, body, headers) => {
  /*
   * ⛔ **사번이 없으면 남기지 않는다.** 귀속이 비어 있는 판정은 「누가 통과시켰는가」를
   *    말하지 못한다 — 실서버가 거부하는 자리를 목이 통과시키면 화면이 목에서만 선다.
   */
  /* ⚠ 빈 문자열도 「없다」다 — 게이트는 사번이 비어도 헤더를 그대로 실어 보낸다. */
  if ((headers['x-worker-no'] ?? '').trim() === '') {
    return {
      status: 400,
      created: { code: 'WORKER_NO_REQUIRED', message: '사번이 없으면 판정을 남기지 않습니다.' },
    };
  }

  /*
   * ⛔⛔ **같은 키의 재전송을 두 줄로 만들지 않는다.** 판정 기록은 되돌릴 수 없고, 화면도
   *    `keyLifetime: 'until-applied'` 로 같은 키를 유지한다(`work-precheck-gate/mutations.ts`).
   *    목이 이것을 무시하면 **다시 눌러 이력이 늘어나는** 바로 그 결함(#1093)을 목이 만든다.
   */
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
    /* 받는 쪽 화면이 없어 인계 확정과 같은 시각으로 함께 찍는다. */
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

/*
 * 수리 실행 목록.
 *
 * LOT 축은 실행 기록에 없다 - 원 불량을 거쳐 푼다. 실행 기록에서 곧장 찾으면 방금 투입한
 * 건이 반출 탭에서 사라져 왕복이 닫히지 않는다.
 */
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
      /* 계약이 기본을 열린 것만으로 두었다. 비워 물으면 닫힌 건이 섞이지 않는다. */
      (row) => bool(query, 'open') === false || row.returnedAt === null,
    ]),
    query,
  );
});

on('POST', '/production/repair-executions', (_p, _q, body) => {
  /* 구간 형 리소스다. 진행 중을 상태 열로 두지 않고 반출 시각의 부재로 판정한다. */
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

  /* 반출 시각은 본문이 들고 온다. 여기서 다시 찍으면 단말이 잰 시각이 사라진다. */
  Object.assign(execution, body);

  return { ...execution };
});

/*
 * 생산 실적 등록(P-02-04).
 *
 * ⚠ **경로 이름이 틀려 있었다** — 계약은 `/production/production-results` 인데 목이
 * `/production/results` 로 받고 있어, 화면이 보낸 저장이 계약 예시 서버로 넘어가 400 을
 * 받았다. 화면에는 「실적을 저장하지 못했습니다」만 떴다(실측 2026-09-10).
 *
 * ⭐ **LOT 진척을 함께 올린다.** 저장이 끝나면 화면이 LOT 을 다시 읽어 「실제 생산수량」을
 * 그린다 — 상태를 올리지 않으면 저장은 됐는데 화면은 0 을 말한다.
 */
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
    /* 출처는 서버가 채운다 — 화면이 보내지 않는다(설계 변동 공지 #507). */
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

/* ── 품질 ─────────────────────────────────────────────────── */

/**
 * 검사 의뢰 목록.
 *
 * ⭐ **이 경로가 비어 있으면 계약 예시 서버로 넘어가고, 그쪽은 질의를 무시하고 예시 1건을
 * 그대로 돌려준다.** 그래서 작업실적 등록(P-02-04)이 「PQC 가 남아 있다」로 늘 막혔다 —
 * 돌아온 것은 다른 작업지시의 IQC 였다(실측 2026-09-04).
 *
 * `pendingOnly` 의 정의는 계약이 값으로 못 박았다 — 참이면 REQUESTED · IN_PROGRESS 만.
 * ⛔ **그 정의를 화면이 아니라 여기서 지킨다**(공유계약 G-6).
 */
const PENDING_INSPECTION_STATUSES = ['REQUESTED', 'IN_PROGRESS'];

/*
 * 검사 의뢰 한 건과 그 검사기준 — **PQC 화면(P-02-13)이 항목을 그릴 근거다.**
 *
 * ⚠ 이 넷이 비어 있어 계약 예시 서버가 답했고, 화면이 「표시명 · 규격 목표 1 · 1 ~ 1」 같은
 *   견본을 그렸다(사용자 지적 2026-09-10).
 */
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

  /* 계약이 단건을 봉투에 담는다 — 화면이 `inspectionPlan` 을 읽는다. */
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

/*
 * 검사 «결과» — P-02-13 · W-01-01 · W-03-05 가 함께 쓴다(#1154).
 *
 * ⚠ **종전에는 이 경로가 통째로 없어 Prism 이 계약 예시를 돌려주었다.** 확정을 보내도 남는
 * 것이 없어 회차도 측정치도 다시 읽히지 않았고, PQC 의 «확정 이후» 갈래를 목으로 한 번도
 * 밟을 수 없었다.
 *
 * ⛔ **검사 «의뢰»의 상태는 여기서 옮기지 않는다.** 계약이 `:confirm` 에 대해 말하는 전이는
 * «결과»의 상태와 Lot Status 둘뿐이고, 의뢰를 누가 `COMPLETED` 로 옮기는지는 어느 자료에도
 * 없다(03 요구서가 「의뢰 상태 코드값이 미확정」이라고 적었다). 목이 여기서 값을 지어내면
 * 화면의 확정 잠금이 «되는 것처럼» 보이고, 실서버에서 안 될 때 아무도 못 잡는다.
 * 설계 회신이 오면 그때 넣는다 — `omf-mes-client#1146`.
 */
/*
 * ⛔ **판 번호만 담지 않는다.** `W/"1"` 이면 «모든» 1판 결과가 같은 토큰이라, 다른 회차에서
 * 집어 온 토큰도 `If-Match` 를 통과한다. 자원 식별자를 함께 담아 토큰이 «그» 회차를 가리키게
 * 한다(저장소 `resourceEtag` 와 같은 결).
 */
const inspectionResultEtag = (result) =>
  `"inspection-result-${String(result.inspectionResultId)}-v${String(result.versionNo ?? 1)}"`;

/**
 * 합계 제약(A-3). 계약이 `:confirm` 에서 400 으로 못박았다.
 *
 * ⛔ **부동소수를 그대로 견주지 않는다.** 네 수량은 계약이 `double` 이라 정수가 아니고
 * `0.7 + 0.2 + 0.1 !== 1` 이다 — 검사자가 옳게 넣은 값이 400 으로 거부되고, 그것이 화면
 * 결함으로 오진된다. 화면도 같은 이유로 마이크로 정수로 견준다.
 */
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
      /* ⛔ 404 를 내지 않는다 — 계약의 이 쓰기는 400·401·403·409 만 말한다. */
      return {
        status: 400,
        created: { code: 'INSPECTION_REQUEST_NOT_FOUND', message: '검사 의뢰가 없습니다.' },
      };
    }

    /*
     * 회차는 **서버가 센다**(계약 — 「재검이면 previousResultId 를 실으면 서버가 회차를 +1」).
     * 앞 회차를 안 실으면 1회차다.
     */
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
      /* 검사자는 서버가 세션에서 정한다 — 화면은 보내지 않는다(계약 §5-6). */
      inspectorId: 100027,
      inspectedAt: body?.inspectedAt ?? new Date().toISOString(),
      statusCode: body?.statusCode ?? 'DRAFT',
      previousResultId: previous?.inspectionResultId ?? null,
      reinspectionReasonCode: body?.reinspectionReasonCode ?? null,
      remarks: body?.remarks ?? null,
      /* 확정으로 들어왔으면 그 순간이 확정 시각이다. 임시 저장은 비운다. */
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

    /* ⛔ 측정치는 자체 쓰기 경로가 없다 — 결과 저장에 함께 실려 온다(P-02-13 §4-C). */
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
  /*
   * ⛔ **유계가 아니면 400**(공유계약 L-3) — 의뢰 번호도 기간도 없으면 전수 조회가 된다.
   * 계약이 「둘 중 하나로 반드시 유계여야 한다」고 적었다.
   */
  /* ⚠ **빈 값은 없는 것이다** — `?inspectionRequestId=` 를 통과시키면 전수 조회가 열린다. */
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

/*
 * ⭐ **단건이 `ETag` 를 낸다.** 확정이 `If-Match` 로 이 토큰을 되돌려 보내는데, 목록 200 에는
 * 토큰이 없고 보관소가 응답이 온 «경로»를 열쇠로 쓴다 — 이 경로가 비면 화면은 요청을 아예
 * 내보내지 않고 조용히 멈춘다.
 */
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
  /*
   * ⭐ **멱등으로 감싼다.** 계약이 `Idempotency-Key` 를 필수로 못박았고, 이 화면은 오프라인
   *    큐를 쓴다 — 응답을 놓친 재시도가 같은 키로 다시 오면 최초 200 을 그대로 돌려줘야 한다.
   *    감싸지 않으면 목이 「이미 확정된 회차입니다」(409)라는 **없는 충돌을 지어낸다.**
   */
  (params, _q, body, headers) =>
    idempotent(
      /*
       * ⛔ **범위에 회차 번호를 넣는다**(저장소 관례 — `trace.lots:${lotId}:complete`).
       *    빼면 회차 A 로 받은 응답이 **회차 B 의 같은 키에 되돌아온다.**
       */
      `quality.inspection-results:${String(params.inspectionResultId)}:confirm`,
      headers,
      () => {
        const result = state.inspectionResults.find(
          (row) => row.inspectionResultId === Number(params.inspectionResultId),
        );
        if (result === undefined) return null;

        /*
         * ⛔ **`If-Match` 는 «필수»다**(계약 `IfMatchVersion`). 없으면 통과시키지 않는다 —
         *    토큰을 못 실은 화면이 목에서만 통과하고 실서버에서 죽는다.
         *
         * ⚠ 저장(`POST /quality/inspection-results`)의 `If-Match` 는 계약이 «선택»이라고
         *    적었다(오프라인 큐는 토큰을 싣지 않는다 · C-9) — 그쪽은 보지 않는다.
         */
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

        /* ⛔ 합계가 맞지 않으면 확정하지 않는다(A-3) — 계약이 400 으로 못박았다. */
        if (!totalsMatch(result)) {
          return {
            status: 400,
            created: {
              code: 'QTY_SUM_MISMATCH',
              message: '합격·불합격·보류의 합이 검사 수량과 같아야 합니다.',
            },
          };
        }

        /*
         * ⭐ **본문이 실려 오면 그 값으로 바꾼다.** 계약이 `overallJudgmentCode`·`remarks` 를
         *    받고 「비우면 저장된 값을 쓴다」고 적었다 — 실은 값을 버리면 확정 때 판정을 고쳐
         *    보낸 화면이 옛 값을 되읽는다.
         *
         * ⛔ **거부 판정을 «전부» 지난 뒤에 쓴다.** 먼저 쓰면 400 을 돌려주면서 저장본은 이미
         *    바뀌어 있다 — 거부된 쓰기가 상태를 남긴다(#1157 2회차 리뷰 실측).
         */
        if (body?.overallJudgmentCode !== undefined) {
          result.overallJudgmentCode = body.overallJudgmentCode;
        }
        if (body?.remarks !== undefined) result.remarks = body.remarks;

        result.statusCode = 'CONFIRMED';
        result.confirmedAt = new Date().toISOString();
        result.versionNo = Number(result.versionNo ?? 1) + 1;

        /* ⭐ 바뀐 토큰을 함께 내린다 — 판이 올랐으므로 들고 있던 토큰은 이미 낡았다. */
        return {
          created: { ...result },
          status: 200,
          headers: { ETag: inspectionResultEtag(result) },
        };
      },
    ),
);

/*
 * W-04-07 — 판정 대기 대상 · 부적합 등록 · 판정 의뢰 · 처분 목록.
 * 부적합 상세는 ETag 를 내고, 의뢰는 If-Match 를 요구한다 — 화면의 낙관적 잠금 흐름을 목에서 밟는다.
 */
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

/* 특채 — 품질 승인 처리가 결재 번호로 짝 특채를 찾고(`approvalRequestId`), 처분 판정이 부적합으로 찾는다(#193). */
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

/* 특채 적용(#193) — 실제 서버처럼 결재가 승인이어야 하고, 적용하면 특채가 APPROVED 가 된다(다시 적용하면 400). */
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
  /* 적용된 특채만 쓸 수 있다 — 화면의 「사용 가능 여부」가 이 값을 읽는다. */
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
    /* 원천은 화면이 보내지 않는다 — 서버가 대상 LOT 의 입고 경로로 정한다(W-04-07 §5-1-1). */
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

/* ── 설비·보전 ────────────────────────────────────────────── */

on('POST', '/maintenance/inspections', (_p, _q, body) => {
  const created = { inspectionId: newId(), ...body, statusCode: 'DONE' };
  state.inspections.push(created);
  return { created, status: 201 };
});

/*
 * 점검 이력. 유형과 기간 축을 실제로 건다 - 무시하면 일상 점검 기록이 정기를 고른 화면에도
 * 뜨고, 어제 것이 오늘 한 것으로 보인다.
 */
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

/* 열린 것만 묻는 축을 실제로 건다. 무시하면 끝난 고장이 처리 중 건수에 섞인다. */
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

/*
 * ── 비가동(P-05-02 · W-05-08) ──────────────────────────────
 *
 * ⚠ **종전에는 이 경로들이 없어 Prism 이 계약 예시를 답했다**(#1149). 목록은 질의와 무관한
 *    지난달 한 줄을, 집계는 그와 아무 관계 없는 예시값을 돌려주었고, 그래서 화면에
 *    「0건 · 합계 2시간」처럼 **건수와 합계가 서로 다른 것을 세는** 모습이 섰다 — 화면 결함으로
 *    보고됐지만 원인은 목이었다(88단계 3회차).
 *
 * ⭐ **집계는 목록과 «같은 모집단»에서 센다.** 목이 두 숫자를 따로 지어내면 화면이 그 둘을
 *    맞춰 보이려 해도 맞을 수가 없다.
 */

const equipmentOf = (equipmentId) =>
  state.equipments.find((one) => one.equipmentId === equipmentId);

/** 사유 코드의 표시명. **이름은 서버가 붙인다** — 화면은 코드→이름 표를 갖지 않는다(G-31). */
const reasonNameOf = (reasonCode) =>
  (state.codeValues.DOWNTIME_REASON ?? []).find(([code]) => code === reasonCode)?.[1] ?? null;

/** 구간 길이(분). 끝나지 않았으면 «모른다» — 0 으로 채우지 않는다. */
const downtimeMinutes = (row) =>
  row.endedAt === null || row.endedAt === undefined
    ? null
    : Math.max(0, Math.round((Date.parse(row.endedAt) - Date.parse(row.startedAt)) / 60_000));

/** 길이는 저장값이 아니라 파생값이다(스펙 §4-A) — 낼 때 계산한다. */
const withDowntimeDuration = (row) => ({
  ...row,
  endedAt: row.endedAt ?? null,
  durationMinutes: downtimeMinutes(row),
});

/**
 * 지역 시각 기준 `yyyy-mm-dd`.
 *
 * ⛔ **ISO 글자를 그대로 비교하지 않는다.** 저장은 UTC 글자인데 화면은 **단말이 선 날**을
 *    보내므로(`toLocalDay`), 글자끼리 비교하면 시차만큼 오늘 것이 어제로 빠진다.
 */
const localDayOf = (isoText) => {
  const at = new Date(isoText);
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const date = String(at.getDate()).padStart(2, '0');
  return `${String(at.getFullYear())}-${month}-${date}`;
};

/** 겹치는 구간인가 — 같은 설비에서 시각이 물린 줄이 있으면 참이다. */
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

/** 경미 정지 임계(분). 합계에서 빼지 않고 줄만 나눠 보인다(계약 주). */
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
    /*
     * ⛔ **조업 시간을 지어내지 않는다** — 작업 세션 구간의 합이고(공유계약 L-2) 이 목은 그
     *    계산을 갖고 있지 않다. 0 이면 가동률은 「산출 불가」로 내려가는 것이 계약이 정한 길이다.
     */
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
      /* 이름은 서버가 붙인다 — 화면이 코드→이름 표를 갖지 않기 때문이다(스펙 §4-A · G-31). */
      reasonName: reasonNameOf(body?.reasonCode),
      startedAt: body?.startedAt ?? null,
      endedAt: body?.endedAt ?? null,
      breakdownId: body?.breakdownId ?? null,
      workSessionId: null,
      /* 귀속 사번은 본문이 아니라 헤더로 온다(공유계약 D-5). */
      recordedByWorkerNo: headers['x-worker-no'] ?? null,
      remarks: body?.remarks ?? null,
    };

    state.downtimes.push(created);
    return { created: withDowntimeDuration(created), status: 201 };
  }),
);

/*
 * 「지금 종료」 — ⭐ **끝 시각은 서버가 «받은» 때다**(통보 109). 화면이 시각을 실어 보내지
 * 않으므로 여기서 박는다.
 */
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

/* ── 공통 ─────────────────────────────────────────────────── */

/*
 * 첨부(POST/GET /app/attachments · GET .../content) — W-CO-08 §6-2·§6-4·§7·§8·§9-4.
 *
 * ⭐ **파일 바이트는 메모리에만 둔다.** 재시작하면 사라진다 — 목은 오래 켜 두는 도구가
 *   아니고, 디스크에 쓰기 시작하면 정리 책임이 새로 생긴다.
 * ⛔ **`bytes` 는 계약 스키마 밖이다.** 응답 직전에 `attachmentView()` 로 걷어낸다 —
 *   다른 자리의 `progress`(withProgress/withoutProgress)·`steps`(withoutSteps)와 같은 결.
 */
const attachmentBytes = new Map(state.attachments.map((row) => [row.attachmentId, row.bytes]));
const attachmentView = ({ bytes: _bytes, ...attachment }) => attachment;

/** PNG·JPEG 판별 — **파일 내용(시그니처)으로 본다.** 확장자·Content-Type 헤더는 속일 수 있다. */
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
  10 * 1024 * 1024; /* 10MB — 초과하면 413(계약 §POST /app/attachments). */

/*
 * ⭐ **올리기 지연 — 로딩 표시를 눈으로 보려는 용도.** 기본은 0(스모크·단위 시험이 느려지지
 *   않게). `pnpm mock`을 `MOCK_UPLOAD_DELAY_MS=1500`처럼 띄우면 「도면 올리기」 버튼의
 *   `aria-busy`·가림막을 실제 서버처럼 느린 응답에서 확인할 수 있다.
 */
const UPLOAD_DELAY_MS = Number(process.env.MOCK_UPLOAD_DELAY_MS ?? 0);
const delay = (ms) =>
  ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

/**
 * 멀티파트 본문을 편다. Node 내장 Web API(`Response#formData`)로 boundary 를 그대로
 * 해석한다 — **의존성을 더하지 않는다.**
 */
const parseMultipart = async (rawBody, contentType) => {
  if (contentType === undefined || rawBody === undefined) return null;
  try {
    return await new Response(rawBody, { headers: { 'content-type': contentType } }).formData();
  } catch {
    return null;
  }
};

/*
 * ⭐ **같은 멱등 키에 다른 파일이 오면 409.** 공용 `idempotent()` 헬퍼는 «성공은 그대로
 *   재생, 실패는 기억하지 않는다» 만 하고 본문이 달라졌는지는 보지 않는다(그 헬퍼가 감싸는
 *   대부분의 쓰기는 JSON 이라 값 비교가 간단하지 않다). 파일은 지문이 바이트라, 여기서는
 *   그 해시로 «같은 요청 재전송인가»를 직접 판정한다.
 */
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

  /* 실제 전송처럼 몸통을 다 받은 뒤에 늦춘다 — 화면의 「올리는 중…」 이 실제 지연을 보게 한다. */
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

  /* NOTICE 는 이 목이 아직 공지 상태를 갖지 않아 존재 검사를 하지 않는다(범위 밖 — §범위 밖). */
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
    /* ⛔ 같은 키·다른 파일 — 재시도가 아니라 다른 요청이 키를 재사용한 것이다. */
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

/** 목록이 내는 모양 — 결재 단계는 상세의 것이라 걷어낸다(계약 `ApprovalRequest` 에 없다). */
const withoutSteps = ({ steps: _steps, ...request }) => request;

/** 상세가 내는 모양 — 계약 `ApprovalRequestDetail` 은 요청과 단계를 나눠 담는다. */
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
      /* 실제 서버처럼 상태·승인 유형·요청번호로도 거른다(#186 — 거르지 않으면 상태 칩이 늘 같은 줄을 보인다). */
      byText(query, 'statusCode', 'statusCode'),
      byText(query, 'approvalTypeCode', 'approvalTypeCode'),
      contains(query, 'q', 'approvalRequestNo'),
      (row) => bool(query, 'pendingOnly') !== true || row.statusCode === 'PENDING',
      /* 「내 결재 차례」(#193) — 실제 서버처럼 지금 내가 결재할 차례인 요청만 남긴다. */
      (row) => bool(query, 'myTurnOnly') !== true || row.isMyTurn === true,
      /* 이 셸에는 계정 로그인이 없어 서버가 상신자를 푸는 근거가 사번 헤더뿐이다. */
      (row) => requestedByMe !== true || workerNo === null || row.requestedByWorkerNo === workerNo,
    ]).map(withoutSteps),
    query,
  );
});

/*
 * 승인 요청 한 건 — **결재의 잠금 토큰이 이 응답으로만 온다**(#1032).
 *
 * ⚠ 이 경로가 씨앗에 없어 계약 예시 서버가 답했다. 목록에는 씨앗의 결재 요청이
 *   보이는데 상세는 예시의 다른 건이 떴고, 예시에는 `ETag` 가 없어 화면이 **승인 요청을
 *   아예 내지 못했다** — 「최신 정보를 불러오는 중입니다」에서 멈춘다.
 */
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

/**
 * 결재 한 단계를 적는다. **승인은 다음 단계로 넘기고, 마지막 단계면 요청이 승인으로 닫힌다.**
 * 반려는 그 자리에서 요청을 닫는다 — 되돌리는 오퍼레이션은 계약에 없다(공유계약 J-6).
 */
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

      /* 결재는 되돌릴 수 없다 — 이미 닫힌 요청은 다시 결재하지 않는다(공유계약 J-6). */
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

      /* 반려는 의견이 필수다 — 상신자가 무엇을 고쳐야 하는지 알아야 재상신이 선다(A-12). */
      if (decisionCode === 'REJECTED' && (body?.comment ?? '').trim() === '') {
        return {
          status: 400,
          created: { code: 'COMMENT_REQUIRED', message: '반려 사유가 필요합니다.', errors: [] },
        };
      }

      /*
       * ⚠ **화면이 만든 요청은 단계 칸이 비어 있다**(이 목의 상신 처리기들이 그렇게 만든다).
       *    비면 «한 단계»로 본다 — 그대로 더하면 `NaN` 이 되어 요청이 영영 닫히지 않는다.
       */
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

/* ── 대시보드 (W-CO-05 · omf-all-around#111 · #113 · #114) ───────────── */

/*
 * 2차 응답 규격(omf-all-around#118 코멘트 · 서버 대조 보정)이 공식 계약보다 앞선다 — 계약 예시
 * 서버는 summary 의 설비 · 출하 · 품질 섹션을 모른다. 그래서 `GET /app/dashboard-summary` 한 경로를
 * 여기서 답한다(품질 전용 경로는 없다). ⛔ 값은 화면 배치를 보기 위한
 * 가짜다 — 시안의 예시 숫자 · 고객사명 · 업체명을 옮기지 않는다(공개 저장소).
 */
/* 기간 조회(2026-10-16 · 서버 36f06e5) — dateFrom · dateTo 가 오면 끝 날이 기준일이다. */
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
      })),
      asOf,
    },
    production: {
      totalQty: 9_870,
      goodQty: 9_792,
      ngQty: 61,
      holdQty: 17,
      defectRate: 0.6,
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
        /* 규격: 요청일이 기준일 「이후」인 가장 이른 미출하 요청. */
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
    /* 규격: PQC · OQC 는 LOT 번호가 null. */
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
    /* 규격: 양품 복원 데이터를 구할 수 없어 지금은 늘 null. */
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
    /* 규격: 조치 기한 데이터가 없어 지금은 늘 null. */
    overdueCount: null,
  },
});

/* ── 서버 ─────────────────────────────────────────────────── */

/**
 * 본문을 읽는다. JSON 해석 결과(`json`)는 그대로 두되 **원시 `Buffer`(`raw`)도 함께 낸다.**
 *
 * ⭐ 멀티파트(`POST /app/attachments`)는 JSON 이 아니라 `json`이 늘 `null`이 된다 — 그래도
 *   파일 바이트는 그대로 남아 있어야 그 라우트가 `new Response(raw, { headers }).formData()`
 *   로 다시 풀 수 있다.
 * ⛔ **기존 핸들러 시그니처 `(params, query, body, headers)`는 건드리지 않는다.** 원시
 *   바이트는 라우트 루프가 다섯째 인자(`rawBody`)로 따로 넘긴다(아래 서버 루프) — 네 개짜리
 *   핸들러는 다섯째 인자를 그냥 무시하므로 그대로 동작한다. 헤더 객체에 실어 보내는 방법도
 *   있었지만, `forward()`가 `{ ...request.headers }`로 그 객체를 복제해 업스트림(Prism)
 *   요청 «헤더»로 그대로 보내므로 그 자리에 Buffer 를 얹으면 멀쩡한 프록시 호출이 깨진다.
 */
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

/**
 * 그림·문서처럼 **JSON 이 아닌 응답**. 핸들러가 `{ binary: … }` 를 돌려주면 이 길로 간다.
 *
 * ⚠ 실기 인쇄 확인에 반드시 필요하다 — 셸이 형식 시그니처를 검사하므로 JSON 을 PNG 라고
 *   말하면 인쇄 경로가 시작되지 않는다.
 */
/**
 * 되돌려 줄 CORS 머리 — **요청한 출처를 그대로 되돌린다.**
 *
 * ⛔ **`*` 로는 안 된다.** 화면은 쿠키 세션을 쓰려고 `credentials: 'include'` 로 부르는데
 * (`apps/web/src/app/api.ts`), 브라우저는 그 요청에 `*` 로 답한 응답을 **읽지 못하고 버린다.**
 * 서버는 200 을 냈는데 화면에는 「불러오지 못했습니다」만 남아, 목이 답을 안 준 것처럼 보인다
 * (실측 — 사번 확인이 전부 실패했다). 자격 증명을 실은 요청에는 출처를 «하나만» 적어야 하고,
 * 목은 개발 기계 안에서만 도니 요청한 출처를 그대로 돌려주면 된다.
 *
 * ⚠ **`Vary: Origin` 이 함께 있어야 한다.** 출처마다 답이 다른데 이 줄이 없으면, 한 출처에
 * 준 응답이 캐시에 남아 다른 출처에도 그대로 나간다.
 *
 * ⚠ **허용 머리·방법도 `*` 를 못 쓴다** — 자격 증명이 실리면 `*` 가 글자 그대로 읽혀 어떤
 * 머리와도 맞지 않는다. 미리 묻는 요청(preflight)이 적어 온 것을 그대로 되돌린다.
 */
const corsHeaders = (request) => {
  const origin = request?.headers?.origin;

  if (origin === undefined) {
    return {
      'Access-Control-Allow-Origin': '*',
      /*
       * ⚠ **출처가 없을 때도 이 줄이 있어야 한다**(독립 검증 지적 2026-09-11). 없으면 이
       * `*` 응답이 중간 캐시에 남아, 뒤이어 오는 자격 증명 요청에 그대로 나간다 — 브라우저는
       * 그 응답을 버리고 화면은 다시 「불러오지 못했습니다」가 된다.
       */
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
    /* 브라우저는 노출 목록에 없는 응답 헤더를 읽지 못한다 — 낙관적 잠금 토큰(ETag)을 화면이 받게 연다. */
    'Access-Control-Expose-Headers': 'ETag, Location',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
};

/**
 * 모르는 경로는 Prism 이 계약대로 답한다. 계약 전체를 여기서 다시 구현하지 않는다.
 *
 * ⭐ **JSON 이 아닌 본문(예: 멀티파트)은 원시 그대로 넘긴다.** 종전에는 `JSON.stringify(body)`
 *   뿐이었다 — `body`(파싱 결과)가 파싱 실패로 `null`이 된 것인지 애초에 본문이 없어 `null`인지
 *   가리지 않고 그냥 본문 없는 요청으로 넘겼다. 멀티파트를 이 길로 흘려보내는 라우트가
 *   생기면(예: 고장 첨부 §4090 유사 경로가 늘 때) 파일 바이트가 그대로 Prism 에 닿아야
 *   한다. `raw.length > 0`인데 `json === null`이면 «JSON 이 아닌 본문»으로 본다.
 */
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
      /* ⚠ 되돌림 길도 ETag 를 열어야 한다 — 이 길로 오는 단건 조회가 있다(낙관적 잠금). */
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
      /*
       * ⭐ **`await` — 핸들러가 Promise 를 낼 수 있다.** 첨부 올리기는 멀티파트를 풀고
       *   지연(`MOCK_UPLOAD_DELAY_MS`)을 기다려야 해서 async 다. 동기 핸들러가 낸 값을
       *   `await` 해도 그대로 통과하므로(Promise 가 아니면 즉시 리졸브) 기존 핸들러는
       *   바뀌지 않는다.
       */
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
        /* 핸들러가 헤더(ETag 등)를 함께 낼 수 있다 — 낙관적 잠금 흐름을 목에서도 밟게 한다. */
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
