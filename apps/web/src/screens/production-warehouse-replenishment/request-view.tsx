import {
  AlertBanner,
  Button,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Radio,
  RadioGroup,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { itemOptionLabel } from '../../patterns/item-select';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { InfoTip } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type {
  ReplenishmentItem,
  ReplenishmentRequestCreated,
  ReplenishmentSettings,
} from './api-types';
import { ManagedList } from './managed-list';
import { useCreateRequest } from './mutations';
import {
  sourceOptions,
  stockOf,
  useManagedItems,
  usePlannedStock,
  usePlantManagedItems,
  useWarehouses,
  type StockLookup,
} from './queries';
import { formatQty, hasErrorCode, parseQty, warehouseText } from './types';

const t = messages.productionWarehouseReplenishment;
const tr = t.request;
const ti = t.items;

export const PLANNED_STOCK_CONFLICT = 'PLANNED_STOCK_CONFLICT';

/** 요청 줄 입력. `itemId` · `source` 는 고르는 칸의 값(문자열)이다. */
export interface DraftLine {
  key: number;
  itemId: string;
  itemText: string;
  uomCode: string;
  source: string;
  qty: string;
}

/** 요청 수량 칸 표시 — 정수부에 천 단위 쉼표(#472). 저장 값은 쉼표 없이 둔다(`parseQty` 가 쉼표를 걷는다). */
const groupDigits = (text: string): string => {
  const [whole = '', ...rest] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return rest.length === 0 ? grouped : `${grouped}.${rest.join('')}`;
};

let nextKey = 1;
const emptyLine = (): DraftLine => ({
  key: nextKey++,
  itemId: '',
  itemText: '',
  uomCode: '',
  source: '',
  qty: '',
});

export interface LineCheck {
  /** 막는 오류(출고 자재 창고 없음 · 수량 · 중복). */
  error: string | null;
  /** 남은 수량 안내 — 노랑(일부만) 또는 빨강(0). 막지 않는다. */
  cap: { tone: 'warning' | 'error'; text: string } | null;
}

/**
 * 줄 검사(screens/W-02-12.md 보기 1 · 「입력·검증」). 남은 수량은 서버가 다시 계산한다 — 화면 안내는 막지 않는다
 * (US1-6 · US1-7). 그 창고 조회를 아직 받지 못했으면 안내하지 않는다(받은 창고에 행이 없으면 0).
 */
export const checkLine = (
  line: DraftLine,
  lines: readonly DraftLine[],
  stock: StockLookup,
): LineCheck => {
  if (line.itemId === '') return { error: null, cap: null };
  if (line.source === '') return { error: tr.sourceRequired, cap: null };
  const qty = parseQty(line.qty);
  if (qty === null || qty <= 0) return { error: tr.qtyInvalid, cap: null };
  const duplicate = lines.some(
    (other) =>
      other.key !== line.key && other.itemId === line.itemId && other.source === line.source,
  );
  if (duplicate) return { error: tr.duplicate, cap: null };
  const free = stockOf(stock, line.source, line.itemId)?.free;
  if (free === undefined) return { error: null, cap: null };
  if (free <= 0) return { error: null, cap: { tone: 'error', text: tr.noFree } };
  if (qty > free) {
    return {
      error: null,
      cap: { tone: 'warning', text: tr.capped(formatQty(free), formatQty(qty - free)) },
    };
  }
  return { error: null, cap: null };
};

/** 생산 창고에서 쓸 수 있는 양 = 가용 − 출고 예정(관리 품목 아닌 품목도 같은 값). */
const usableOf = (stock: StockLookup, warehouseId: string, itemId: string): number | null => {
  const figures = stockOf(stock, warehouseId, itemId);
  return figures === undefined ? null : figures.available - figures.planned;
};

export interface RequestViewProps {
  /** 보기 전환 단추 — 조회 상자 맨 앞에 둔다(사용자 지시 2026-12-06, 예전엔 탭 막대 오른쪽). */
  viewSwitch?: ReactNode;
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  onShowProgress: (requestId: number | null) => void;
}

/** 보기 1 — 직접 요청(US1). 만들면 서버가 출고 자재 창고별로 나누고 바로 배포한다. */
export const RequestView = ({
  viewSwitch,
  plantId,
  productionWarehouses,
  onShowProgress,
}: RequestViewProps) => {
  const noteId = useId();
  const toast = useToast();
  const warehouseFieldId = useId();
  const pickGroupName = useId();
  /*
   * 생산 창고가 하나면 그 창고로, 둘 이상이면 고르지 않은 채 연다 — 품목으로 창고를 정할 수 있게(omf-all-around#474).
   */
  const [warehouse, setWarehouse] = useState(
    productionWarehouses.length === 1 ? String(productionWarehouses[0]?.warehouseId ?? '') : '',
  );
  /** 요청 품목이 있는데 사용자가 고른 다른 생산 창고 — 초기화 확인 창이 묻는다. */
  const [pendingWarehouse, setPendingWarehouse] = useState<string | null>(null);
  /** 여러 생산 창고에 등록된 품목을 골랐을 때 — 생산 창고 고르기 창. */
  const [warehousePick, setWarehousePick] = useState<{
    key: number;
    candidates: ReplenishmentItem[];
  } | null>(null);
  const [pickedWarehouse, setPickedWarehouse] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyLine()]);
  const [created, setCreated] = useState<ReplenishmentRequestCreated | null>(null);
  /** 보낸 줄 — 결과 창이 건너뛴 줄의 품목 이름을 찾는다(보낸 뒤 입력은 비운다). */
  const [sent, setSent] = useState<DraftLine[]>([]);

  const warehouses = useWarehouses(plantId);
  const managed = useManagedItems(plantId, warehouse === '' ? null : Number(warehouse));
  /* 생산 창고를 고르기 전에만 — 공장의 모든 생산 창고 관리 품목에서 품목을 고르고 창고를 정한다. */
  const plantManaged = usePlantManagedItems(plantId, warehouse === '');
  /*
   * 고른 생산 창고의 관리 품목. 품목으로 창고를 막 정했을 때는 그 창고 조회가 오기 전까지 공장 조회의 같은 창고 행을 쓴다
   * — 고른 품목 칸이 잠깐 비어 보이지 않게.
   */
  const warehouseRows =
    managed.data ??
    (plantManaged.data ?? []).filter((row) => String(row.productionWarehouseId) === warehouse);
  const managedOf = (itemId: string): ReplenishmentItem | undefined =>
    warehouseRows.find((row) => String(row.itemId) === itemId);
  const productionIds = new Set(productionWarehouses.map((row) => row.warehouseId));
  /* 고를 수 있는 품목 — 고른 생산 창고의 관리 품목만(왼쪽 목록과 같은 기준). 창고를 고르기 전이면 공장의 관리 품목. */
  const pickable =
    warehouse === ''
      ? (plantManaged.data ?? []).filter((row) => productionIds.has(row.productionWarehouseId))
      : warehouseRows;
  const itemOptions = [...new Map(pickable.map((row) => [row.itemId, row])).values()].map(
    (row) => ({ value: String(row.itemId), label: itemOptionLabel(row) }),
  );
  const sources = sourceOptions(warehouses.data ?? [], warehouse);

  const create = useCreateRequest((result) => {
    setCreated(result);
    setLines([emptyLine()]);
    setRemarks('');
  });

  const update = (key: number, patch: Partial<DraftLine>): void => {
    create.reset();
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  /** 관리 품목 한 줄을 요청 줄 값으로 — 출고 자재 창고는 관리 품목 값이 기본값(US1-2). */
  const lineOf = (row: ReplenishmentItem): Partial<DraftLine> => ({
    itemId: String(row.itemId),
    itemText: `${row.itemCode} ${row.itemName}`,
    uomCode: row.uomCode,
    source: String(row.sourceWarehouseId),
  });

  /**
   * 품목 고르기(omf-all-around#474). 생산 창고를 골랐으면 그 창고의 관리 품목만 고를 수 있어 창고는 바뀌지 않는다.
   * 고르기 전이면 품목이 등록된 생산 창고가 하나일 때 그 창고로 정하고, 여럿이면 고르기 창을 연다(취소하면 품목도 안 담는다).
   */
  const pickItem = (key: number, itemId: string): void => {
    if (warehouse !== '') {
      const row = managedOf(itemId);
      if (row !== undefined) update(key, lineOf(row));
      return;
    }
    const candidates = pickable.filter((row) => String(row.itemId) === itemId);
    const [only] = candidates;
    if (only === undefined) return;
    if (candidates.length === 1) {
      setWarehouse(String(only.productionWarehouseId));
      update(key, lineOf(only));
      return;
    }
    setPickedWarehouse('');
    setWarehousePick({ key, candidates });
  };

  const confirmWarehousePick = (): void => {
    const row = warehousePick?.candidates.find(
      (candidate) => String(candidate.productionWarehouseId) === pickedWarehouse,
    );
    if (warehousePick === null || row === undefined) return;
    setWarehouse(pickedWarehouse);
    update(warehousePick.key, lineOf(row));
    setWarehousePick(null);
  };

  /** 생산 창고를 바꾸면 요청 줄을 비운다 — 줄은 그 창고의 관리 품목이다. */
  const changeWarehouse = (value: string): void => {
    create.reset();
    setWarehouse(value);
    setLines([emptyLine()]);
  };

  /**
   * 기준 아래 관리 품목을 「유지량 − 쓸 수 있는 양」으로 채운다 — 이미 있는 품목은 건너뛴다.
   * 채울 것이 없으면 알림(토스트)으로 한 번만 알린다 — 관리 품목이 아예 없는 경우와 기준 아래가 없는 경우를 가른다(#472).
   */
  const loadBelow = (): void => {
    create.reset();
    const rows = managed.data ?? [];
    const below = rows.filter((row) => row.belowPoint);
    if (below.length === 0) {
      toast.show({
        variant: 'info',
        description: rows.length === 0 ? tr.loadNoManaged : tr.loadBelowNone,
      });
      return;
    }
    setLines((prev) => {
      const kept = prev.filter((line) => line.itemId !== '');
      const added = below
        .filter((row) => !kept.some((line) => line.itemId === String(row.itemId)))
        .map((row): DraftLine => ({
          ...emptyLine(),
          itemId: String(row.itemId),
          itemText: `${row.itemCode} ${row.itemName}`,
          uomCode: row.uomCode,
          source: String(row.sourceWarehouseId),
          qty: String(Math.max(0, row.targetQty - row.usableQty)),
        }));
      return [...kept, ...added].length === 0 ? [emptyLine()] : [...kept, ...added];
    });
  };

  /**
   * 왼쪽 관리 품목 목록에서 줄을 누르면 요청 줄로 더한다 — 수량은 「유지량 − 쓸 수 있는 양」(기준 아래 불러오기와 같은 값).
   * 이미 요청 줄에 있는 품목이면 그 줄을 뺀다(다시 누르면 고르기 해제 · 입고 관리 목록과 같은 몸짓).
   */
  const toggleManaged = (row: ReplenishmentItem): void => {
    create.reset();
    setLines((prev) => {
      const itemId = String(row.itemId);
      if (prev.some((line) => line.itemId === itemId)) {
        const rest = prev.filter((line) => line.itemId !== itemId);
        return rest.length === 0 ? [emptyLine()] : rest;
      }
      const kept = prev.filter((line) => line.itemId !== '');
      return [
        ...kept,
        {
          ...emptyLine(),
          itemId,
          itemText: `${row.itemCode} ${row.itemName}`,
          uomCode: row.uomCode,
          source: String(row.sourceWarehouseId),
          qty: String(Math.max(0, row.targetQty - row.usableQty)),
        },
      ];
    });
  };

  /* 생산 창고와 줄마다 고른 출고 자재 창고를 창고별로 묻는다(계약 §1 includeUnplanned). */
  const stock = usePlannedStock(plantId, [warehouse, ...lines.map((line) => line.source)]);
  const checks = lines.map((line) => checkLine(line, lines, stock));
  const filled = lines.filter((line) => line.itemId !== '');
  /*
   * 출고 창고 가용 수량이 0 인 줄은 서버가 건너뛴다 — 넣은 줄이 모두 그렇다면 요청될 줄이 없으니 보내지 않는다
   * (사용자 결정 2026-12-08 · #472). 일부만 0 이면 그 줄만 빠지고 나머지는 보낸다(US1-7 그대로).
   */
  const hasNoFree = lines.some(
    (line, index) => line.itemId !== '' && checks[index]?.cap?.tone === 'error',
  );
  const nothingToRequest =
    filled.length > 0 &&
    lines.every((line, index) => line.itemId === '' || checks[index]?.cap?.tone === 'error');
  const blocked =
    filled.length === 0 || nothingToRequest || checks.some((check) => check.error !== null);

  const submit = (): void => {
    setSent(filled);
    create.write({
      productionWarehouseId: Number(warehouse),
      businessDate: plantToday(),
      ...(remarks.trim() === '' ? {} : { remarks: remarks.trim() }),
      lines: filled.map((line) => ({
        itemId: Number(line.itemId),
        requestedQty: parseQty(line.qty) ?? 0,
        sourceWarehouseId: Number(line.source),
      })),
    });
  };

  const errorBanner = (() => {
    const error = create.error;
    if (error === null) return null;
    if (hasErrorCode(error, PLANNED_STOCK_CONFLICT)) {
      return <AlertBanner variant="error">{tr.conflict}</AlertBanner>;
    }
    return <SaveErrorBanner error={error} />;
  })();

  const itemName = (itemId: number): string =>
    sent.find((line) => line.itemId === String(itemId))?.itemText ??
    managedOf(String(itemId))?.itemCode ??
    String(itemId);

  return (
    <>
      {/*
       * 입고 관리 짜임(사용자 지시 2026-12-06) — 위 조회 상자(생산 창고), 왼쪽 관리 품목 목록(누르면 요청 줄로 더한다),
       * 오른쪽 요청 작성(요청 품목 표 · 메모 · [요청 보내기]). 요청 품목은 그 생산 창고의 관리 품목만(omf-all-around#474).
       */}
      <ListDetailWorkspace
        storageKey="omf-mes:replenishment-request"
        filter={{
          label: tr.filterLabel,
          content: (
            <div className="filter-bar replenishment-request-head">
              {viewSwitch}
              <div className="field-cell filter-field-place">
                <span className="info-label">
                  <label className="field-label" htmlFor={warehouseFieldId}>
                    {tr.productionWarehouse}
                  </label>
                  <InfoTip text={tr.lead} />
                </span>
                <Select
                  id={warehouseFieldId}
                  aria-label={tr.productionWarehouse}
                  value={warehouse === '' ? null : warehouse}
                  placeholder={tr.warehousePlaceholder}
                  options={productionWarehouses.map((row) => ({
                    value: String(row.warehouseId),
                    label: warehouseText(row.warehouseCode, row.warehouseName),
                  }))}
                  onChange={(value) => {
                    if (value === warehouse) return;
                    /* 요청 품목이 있으면 초기화된다고 먼저 묻는다(omf-all-around#474). */
                    if (lines.some((line) => line.itemId !== '')) setPendingWarehouse(value);
                    else changeWarehouse(value);
                  }}
                />
              </div>
            </div>
          ),
        }}
        list={{
          label: ti.listLabel,
          title: ti.listLabel,
          count: managed.data?.length,
          actions: (
            <Button
              variant="outlined"
              size="sm"
              disabled={warehouse === '' || managed.isPending}
              onClick={loadBelow}
            >
              {tr.loadBelow}
            </Button>
          ),
          content:
            warehouse === '' ? (
              <EmptyState size="sm" title={tr.warehouseFirst} />
            ) : (
              <ManagedList
                rows={managed.data ?? []}
                isPending={managed.isPending}
                picked={lines.map((line) => line.itemId)}
                onToggle={toggleManaged}
              />
            ),
        }}
        detail={{
          label: tr.title,
          className: 'replenishment-request',
          content: (
            <>
              {/* 제목 줄 — 오른쪽 끝 [품목 추가](추가 출고 요청의 요청 품목 머리와 같은 자리). */}
              <div className="replenishment-request-heading">
                <h2 className="pane-title">{tr.title}</h2>
                <Button
                  variant="outlined"
                  size="sm"
                  leadingIcon={<Icon name="add" size={18} aria-hidden />}
                  onClick={() => setLines((prev) => [...prev, emptyLine()])}
                >
                  {tr.addLine}
                </Button>
              </div>
              {errorBanner}
              <div className="replenishment-table-scroll replenishment-box">
                <table
                  className="replenishment-table replenishment-request-lines"
                  aria-label={tr.title}
                >
                  <thead>
                    <tr>
                      <th scope="col">
                        {tr.columns.item}
                        <span className="required-mark" aria-hidden="true">
                          {' *'}
                        </span>
                      </th>
                      <th scope="col">
                        {tr.columns.source}
                        <span className="required-mark" aria-hidden="true">
                          {' *'}
                        </span>
                      </th>
                      <th scope="col">
                        {tr.columns.qty}
                        <span className="required-mark" aria-hidden="true">
                          {' *'}
                        </span>
                      </th>
                      <th scope="col">{tr.columns.uom}</th>
                      <th scope="col" className="is-number">
                        {tr.columns.usable}
                      </th>
                      <th scope="col" className="is-number">
                        {tr.columns.free}
                      </th>
                      <th scope="col">
                        <span className="visually-hidden">{tr.columns.remove}</span>
                      </th>
                    </tr>
                  </thead>
                  {lines.map((line, index) => {
                    const row = index + 1;
                    const check = checks[index] ?? { error: null, cap: null };
                    const usable =
                      line.itemId === '' ? null : usableOf(stock, warehouse, line.itemId);
                    const free =
                      line.itemId === '' || line.source === ''
                        ? undefined
                        : stockOf(stock, line.source, line.itemId)?.free;
                    /*
                     * 안내 · 오류는 해당 칸 바로 아래(#472) — 막는 조건은 그대로 `checkLine` 이고, 여기서는 어느 칸의 문제인지만 가른다.
                     * 출고 창고가 비었는지와 수량은 따로 본다 — 둘 다 비었으면 두 칸에 각각 보인다.
                     */
                    const qtyValue = parseQty(line.qty);
                    const sourceError = check.error === tr.duplicate ? tr.duplicate : null;
                    /* 빈 칸은 빨간 바탕으로만 알린다 — 칸 아래 「~입력해주세요」 글은 두지 않는다(사용자 지시 2026-12-08 · #472). */
                    const qtyError =
                      line.itemId === '' ||
                      line.qty.trim() === '' ||
                      (qtyValue !== null && qtyValue > 0)
                        ? null
                        : tr.qtyInvalid;
                    return (
                      <tbody key={line.key} className="replenishment-line">
                        <tr>
                          <td
                            className={`replenishment-item-cell${line.itemId === '' ? ' replenishment-required-empty' : ''}`}
                          >
                            {/* 관리 품목만 고른다 — 관리 품목이 아닌 품목은 보충 요청 대상이 아니다(omf-all-around#474). */}
                            <Select
                              aria-label={tr.itemLabel(row)}
                              placeholder={tr.itemPlaceholder}
                              searchable
                              value={line.itemId === '' ? null : line.itemId}
                              options={itemOptions}
                              onChange={(value) => pickItem(line.key, value)}
                            />
                          </td>
                          <td
                            className={`replenishment-source-cell${line.source === '' ? ' replenishment-required-empty' : ''}`}
                          >
                            <Select
                              aria-label={tr.sourceLabel(row)}
                              placeholder={tr.sourcePlaceholder}
                              value={line.source === '' ? null : line.source}
                              invalid={sourceError !== null}
                              options={sources}
                              onChange={(value) => update(line.key, { source: value })}
                            />
                            {sourceError !== null && (
                              <span className="field-error" role="alert">
                                {sourceError}
                              </span>
                            )}
                          </td>
                          <td
                            className={`replenishment-qty-cell${line.qty.trim() === '' ? ' replenishment-required-empty' : ''}`}
                          >
                            <TextField
                              inputMode="decimal"
                              aria-label={tr.qtyLabel(row)}
                              aria-required="true"
                              value={groupDigits(line.qty)}
                              {...(qtyError === null ? {} : { error: qtyError })}
                              onChange={(event) =>
                                update(line.key, { qty: event.target.value.replaceAll(',', '') })
                              }
                            />
                          </td>
                          <td data-align="center">{line.uomCode}</td>
                          <td data-align="center">
                            {usable === null ? t.common.none : formatQty(usable)}
                          </td>
                          <td data-align="center">
                            {free === undefined ? t.common.none : formatQty(free)}
                          </td>
                          <td data-align="end">
                            <IconButton
                              icon="delete"
                              size="sm"
                              aria-label={tr.removeLabel(row)}
                              onClick={() =>
                                setLines((prev) =>
                                  prev.length === 1
                                    ? [emptyLine()]
                                    : prev.filter((other) => other.key !== line.key),
                                )
                              }
                            />
                          </td>
                        </tr>
                        {/*
                         * 출고 창고 가용 수량 안내(막지 않음)는 요청 수량 칸부터 오른쪽 끝까지 한 줄 — 수량 칸 아래에 접어 넣으면
                         * 줄이 너무 높아진다(#472). 오류는 위처럼 칸 바로 아래.
                         */}
                        {qtyError === null && check.cap?.tone === 'warning' && (
                          <tr className="replenishment-cap-row">
                            <td colSpan={2} />
                            <td colSpan={5}>
                              <span className={`replenishment-cap is-${check.cap.tone}`}>
                                {check.cap.text}
                              </span>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  })}
                </table>
              </div>
              <div className="replenishment-remarks">
                <div className="field-cell">
                  <TextField
                    label={tr.remarks}
                    value={remarks}
                    onChange={(event) => setRemarks(event.target.value)}
                  />
                </div>
              </div>
              <div className="replenishment-actions">
                <span className="replenishment-actions-end">
                  {/* 출고 창고 가용 수량 0 안내는 줄 아래가 아니라 [보충 요청] 바로 왼쪽 라벨 한 줄(사용자 지시 2026-12-08 · #472). */}
                  {hasNoFree && (
                    <p className="iqc-inspection-action-note" data-tone="info" role="status">
                      <Icon name="info" size={14} aria-hidden />
                      {tr.noFree}
                    </p>
                  )}
                  {/* 버튼 옆 문구는 두지 않는다(사용자 지시 2026-12-08 · #472) — 읽기 프로그램용 설명으로만 남긴다. */}
                  {blocked && (
                    <span id={noteId} className="visually-hidden">
                      {tr.submitBlocked}
                    </span>
                  )}
                  <Button
                    disabled={blocked || create.isSaving}
                    loading={create.isSaving}
                    aria-describedby={blocked ? noteId : undefined}
                    onClick={submit}
                  >
                    {tr.submit}
                  </Button>
                  {/* 출고 자재 창고별로 요청이 나뉜다는 것 — 보내기 옆 ⓘ(관리웹 정리 시안 A). */}
                  <InfoTip text={tr.splitNote} />
                </span>
              </div>
            </>
          ),
        }}
      />
      <Dialog
        className="dialog-icon-warning"
        open={pendingWarehouse !== null}
        size="md"
        title={tr.warehouseChange.title}
        onClose={() => setPendingWarehouse(null)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setPendingWarehouse(null)}>
              {tr.warehouseChange.cancel}
            </Button>
            <Button
              onClick={() => {
                if (pendingWarehouse !== null) changeWarehouse(pendingWarehouse);
                setPendingWarehouse(null);
              }}
            >
              {tr.warehouseChange.confirm}
            </Button>
          </>
        }
      >
        <p>{tr.warehouseChange.body}</p>
        <p>{tr.warehouseChange.question}</p>
      </Dialog>
      <Dialog
        open={warehousePick !== null}
        size="sm"
        title={tr.warehousePick.title}
        onClose={() => setWarehousePick(null)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setWarehousePick(null)}>
              {tr.warehousePick.cancel}
            </Button>
            <Button disabled={pickedWarehouse === ''} onClick={confirmWarehousePick}>
              {tr.warehousePick.confirm}
            </Button>
          </>
        }
      >
        {warehousePick !== null && (
          <>
            <p>
              {tr.warehousePick.body(
                itemOptionLabel(warehousePick.candidates[0] ?? { itemCode: '', itemName: '' }),
              )}
            </p>
            <RadioGroup
              name={pickGroupName}
              value={pickedWarehouse}
              aria-label={tr.productionWarehouse}
              onChange={setPickedWarehouse}
            >
              {warehousePick.candidates.map((candidate) => (
                <Radio
                  key={candidate.productionWarehouseId}
                  value={String(candidate.productionWarehouseId)}
                >
                  {warehouseText(
                    candidate.productionWarehouseCode,
                    candidate.productionWarehouseName,
                  )}
                </Radio>
              ))}
            </RadioGroup>
          </>
        )}
      </Dialog>
      <Dialog
        className="dialog-icon-check"
        open={created !== null}
        onClose={() => setCreated(null)}
        title={tr.result.title}
        size="sm"
        footer={
          <>
            <Button variant="outlined" onClick={() => setCreated(null)}>
              {tr.result.close}
            </Button>
            <Button
              onClick={() => {
                const first = created?.requests[0]?.materialIssueRequestId ?? null;
                setCreated(null);
                onShowProgress(first);
              }}
            >
              {tr.result.toProgress}
            </Button>
          </>
        }
      >
        {created !== null && (
          <div className="replenishment-result">
            <AlertBanner variant="success">
              {tr.result.created(created.requests.length)}
            </AlertBanner>
            <ul className="replenishment-result-list">
              {created.requests.map((request) => (
                <li key={request.materialIssueRequestId}>
                  {tr.result.request(
                    request.sourceWarehouseName ?? String(request.sourceWarehouseId ?? ''),
                    request.issueRequestNo,
                    request.lineCount ?? 0,
                  )}
                </li>
              ))}
            </ul>
            {created.requests
              .filter((request) => (request.shortageQtyTotal ?? 0) > 0)
              .map((request) => (
                <AlertBanner key={request.materialIssueRequestId} variant="warning">
                  {tr.result.shortage(
                    request.issueRequestNo,
                    formatQty(request.shortageQtyTotal ?? 0),
                  )}
                </AlertBanner>
              ))}
            {created.skippedLines.length > 0 && (
              <section aria-label={tr.result.skippedTitle}>
                <h3 className="subsection-title">{tr.result.skippedTitle}</h3>
                <ul className="replenishment-result-list">
                  {created.skippedLines.map((line) => (
                    <li key={`${String(line.itemId)}-${String(line.sourceWarehouseId)}`}>
                      {tr.result.skipped(itemName(line.itemId), formatQty(line.requestedQty))}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
};
