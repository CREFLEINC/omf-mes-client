import {
  AlertBanner,
  Button,
  Dialog,
  Icon,
  IconButton,
  SkeletonText,
  Table,
  TextField,
  type Column,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { describeLoadError } from '../../patterns/load-error-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { HeaderForm } from '../stock-adjust/header-form';

import { InfoTable } from './detail-block';
import { useCountVarianceLines } from '../stock-adjust/queries';
import { useAdjustReasonLookup } from '../stock-adjust/reason-options';
import { SelectField } from '../stock-adjust/select-field';
import { emptyHeaderDraft, type AdjustHeaderDraft } from '../stock-adjust/types';
import { AdjustConfirmDialog, type ConfirmPayload } from './adjust-confirm-dialog';
import {
  useAdjustAndFollow,
  useAdjustBalances,
  useHasOpenCount,
  useLineNames,
  useNegativeAllowed,
  type AdjustAndFollowResult,
  type AdjustBalanceQuery,
} from './adjust-queries';
import {
  adjustRowKey,
  checkRow,
  pinFirst,
  stepAdjustQty,
  summarize,
  toAdjustBody,
  type AdjustRow,
  type RowCheck,
} from './adjust-rows';
import { useItemNames, useUomOptions } from './lookups';

const t = messages.stockStatus.adjust;
const EMPTY = messages.stockStatus.values.empty;

/** 실사 차이 조정의 사유 기본값 — 조정 사유 코드 「정기 실사 차이 조정」(명세 3-1 실사 결과 줄). */
const COUNT_REASON_CODE = 'COUNT_VARIANCE';

/**
 * 창을 여는 대상(명세 3-1). 창 하나는 창고 하나만 다룬다.
 *
 * - 위치별: 고른 위치의 줄 전부. 누른 줄(품목 · LOT)을 맨 위에 강조한다.
 * - 품목별 · LOT별: 고른 창고 안 그 품목 / LOT 의 줄 전부. 위에서 창고를 안 골랐으면 창에서 고른다.
 * - 실사: 그 실사의 차이 있는 줄 전부 — 수량은 실사 차이로 고정.
 */
export type AdjustTarget =
  | {
      kind: 'location';
      warehouseId: number;
      locationId: number;
      label: string;
      pin: { itemId: number; lotId: number | null } | null;
    }
  | { kind: 'item'; warehouseId: number | null; itemId: number; label: string }
  | { kind: 'lot'; warehouseId: number | null; lotId: number; label: string }
  | { kind: 'count'; warehouseId: number; inventoryCountId: number; label: string };

export interface AdjustDoneNotice {
  tone: 'success' | 'warning';
  message: string;
  inventoryAdjustmentId: number;
  inventoryAdjustmentNo: string;
}

export const hasErrorCode = (error: ApiError | null, code: string): boolean =>
  error !== null &&
  (error.kind === 'validation' || error.kind === 'stateLocked') &&
  error.errors.some((item) => item.code === code);

/** 결재선이 없으면 상신을 서버가 거절한다(명세 4-3) — 그때는 [승인 없이 전기]로 이끈다. */
export const describeFollowUpError = (error: ApiError): string =>
  hasErrorCode(error, 'ROUTE_NOT_FOUND') ? t.errors.noRoute : describeLoadError(error);

export const toDoneNotice = (result: AdjustAndFollowResult): AdjustDoneNotice => {
  const { inventoryAdjustmentId, inventoryAdjustmentNo, followUp, followUpError } = result;

  if (followUpError === null) {
    return {
      tone: 'success',
      message:
        followUp === 'submit'
          ? t.done.submitted(inventoryAdjustmentNo)
          : t.done.posted(inventoryAdjustmentNo),
      inventoryAdjustmentId,
      inventoryAdjustmentNo,
    };
  }

  const head =
    followUp === 'submit'
      ? t.done.submitFailed(inventoryAdjustmentNo)
      : t.done.postFailed(inventoryAdjustmentNo);

  return {
    tone: 'warning',
    message: `${head} ${describeFollowUpError(followUpError)}`,
    inventoryAdjustmentId,
    inventoryAdjustmentNo,
  };
};

export interface AdjustDialogProps {
  target: AdjustTarget;
  /** 위 조회 조건(품목 · 조건 더보기의 위치 · LOT · 상태 · 0 재고 포함) — 창의 줄에도 그대로 적용한다. */
  filterQuery: AdjustBalanceQuery;
  scope: StockScope;
  onClose: () => void;
  onDone: (notice: AdjustDoneNotice) => void;
}

/**
 * 「조정 수량」 머리의 ⓘ — 마우스를 올리거나 초점을 주면 오른쪽에 안내가 뜬다(사용자 지시 2026-12-03).
 * 공용 `InfoTip`(DS 툴팁)은 표의 가로 스크롤 상자 안에 갇혀 위 · 오른쪽이 잘리고 옆 머리칸에 가렸다. 그래서 말풍선을
 * 표 밖 — 창(`dialog`) 바로 아래 — 에 붙이고 고정 위치로 띄운다(이 창은 변환이 없어 화면 기준 좌표가 맞다).
 * 표를 굴리면 자리를 떠나므로 닫는다.
 */
const QtyGuideTip = ({ text }: { text: string }) => {
  const [anchor, setAnchor] = useState<{
    top: number;
    left: number;
    host: HTMLElement;
  } | null>(null);
  const show = (event: SyntheticEvent<HTMLElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const host = event.currentTarget.closest('dialog') ?? document.body;

    setAnchor({ top: rect.top + rect.height / 2, left: rect.right + 8, host });
  };
  const hide = (): void => {
    setAnchor(null);
  };

  useEffect(() => {
    if (anchor === null) return undefined;
    window.addEventListener('scroll', hide, true);

    return () => {
      window.removeEventListener('scroll', hide, true);
    };
  }, [anchor]);

  return (
    <>
      <button
        type="button"
        className="info-tip"
        aria-label={text}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        <Icon name="info" size={16} aria-hidden />
      </button>
      {anchor !== null &&
        createPortal(
          <span
            role="tooltip"
            className="stock-adjust-guide-tip"
            style={{ top: anchor.top, left: anchor.left }}
          >
            {text}
          </span>,
          anchor.host,
        )}
    </>
  );
};

const qtyText = (qty: number | null): string => (qty === null ? EMPTY : String(qty));

export const AdjustDialog = ({
  target,
  filterQuery,
  scope,
  onClose,
  onDone,
}: AdjustDialogProps) => {
  const itemTypeCode = [...STOCK_SCOPE_ITEM_TYPES[scope]];
  const [pickedWarehouseId, setPickedWarehouseId] = useState<number | null>(null);
  const warehouseId = target.warehouseId ?? pickedWarehouseId;
  const isCount = target.kind === 'count';

  /* 품목별 · LOT별에서 창고 없이 열면 그 재고가 있는 창고를 찾는다(명세 3-1). */
  const needsWarehouse = target.warehouseId === null;
  const warehouseSearch = useAdjustBalances(
    !needsWarehouse
      ? null
      : target.kind === 'item'
        ? { ...filterQuery, itemId: target.itemId, itemTypeCode }
        : target.kind === 'lot'
          ? { ...filterQuery, lotId: target.lotId, itemTypeCode }
          : null,
  );
  const warehouseOptions = useMemo(() => {
    const seen = new Map<number, string>();

    for (const row of warehouseSearch.data?.rows ?? []) {
      if (row.warehouseId !== null && !seen.has(row.warehouseId)) {
        seen.set(row.warehouseId, row.warehouseName ?? String(row.warehouseId));
      }
    }

    return [...seen].map(([value, label]) => ({ value: String(value), label }));
  }, [warehouseSearch.data]);

  const balanceQuery: AdjustBalanceQuery | null =
    warehouseId === null
      ? null
      : target.kind === 'location'
        ? { ...filterQuery, warehouseId, locationId: target.locationId, itemTypeCode }
        : target.kind === 'item'
          ? { ...filterQuery, warehouseId, itemId: target.itemId, itemTypeCode }
          : target.kind === 'lot'
            ? { ...filterQuery, warehouseId, lotId: target.lotId, itemTypeCode }
            : /* 실사 줄의 장부 수량을 찾는 데만 쓴다 — 위 조건을 싣지 않는다. */
              { warehouseId, includeZero: true, itemTypeCode };
  const balances = useAdjustBalances(balanceQuery);
  const variance = useCountVarianceLines(isCount ? target.inventoryCountId : null);
  const varianceLines = useMemo(() => variance.data?.lines ?? [], [variance.data]);
  const varianceItemNames = useItemNames(varianceLines.map((line) => line.itemId));
  const varianceNames = useLineNames(
    varianceLines.map((line) => line.locationId),
    varianceLines.flatMap((line) => (line.lotId === null ? [] : [line.lotId])),
  );

  const rows: AdjustRow[] = useMemo(() => {
    const balanceRows = balances.data?.rows ?? [];

    if (!isCount) {
      return target.kind === 'location' && target.pin !== null
        ? pinFirst(
            balanceRows,
            (row) => row.itemId === target.pin?.itemId && row.lotId === target.pin.lotId,
          )
        : balanceRows;
    }

    const byKey = new Map(balanceRows.map((row) => [row.key, row]));

    return varianceLines.map((line): AdjustRow => {
      const key = adjustRowKey(line.locationId, line.itemId, line.lotId);
      const book = byKey.get(key);
      const itemLabel = varianceItemNames.get(line.itemId)?.entries[0]?.label ?? '';
      const [itemCode = '', itemName = ''] = itemLabel.split(' · '); // ui-check-ignore: C-13 이름 풀이 라벨을 코드와 이름으로 다시 가른다

      return {
        key,
        warehouseId,
        warehouseName: book?.warehouseName ?? null,
        locationId: line.locationId,
        locationLabel:
          book?.locationLabel ??
          varianceNames.locations.get(line.locationId) ??
          String(line.locationId),
        itemId: line.itemId,
        itemCode: book?.itemCode ?? itemCode,
        itemName: book?.itemName ?? itemName,
        lotId: line.lotId,
        lotNo:
          book?.lotNo ??
          (line.lotId === null ? null : (varianceNames.lots.get(line.lotId) ?? null)),
        uomId: line.uomId,
        onHand: book?.onHand ?? null,
        reserved: book?.reserved ?? 0,
        picked: book?.picked ?? 0,
        blocked: book?.blocked ?? 0,
        isAmbiguous: book?.isAmbiguous ?? false,
        countLineId: line.inventoryCountLineId,
      };
    });
  }, [
    balances.data,
    isCount,
    target,
    varianceLines,
    varianceItemNames,
    varianceNames,
    warehouseId,
  ]);

  const [qtyTexts, setQtyTexts] = useState<Record<string, string>>({});
  const qtyTextOf = (row: AdjustRow): string => {
    if (isCount) {
      const line = varianceLines.find((one) => one.inventoryCountLineId === row.countLineId);

      return line === undefined ? '' : String(line.varianceQty);
    }

    return qtyTexts[row.key] ?? '';
  };

  const negativeAllowed = useNegativeAllowed(rows.map((row) => row.itemId));
  const checks: RowCheck[] = rows.map((row) =>
    row.isAmbiguous
      ? { qty: null, after: row.onHand, error: t.errors.ambiguous }
      : checkRow(row, qtyTextOf(row), negativeAllowed.get(row.itemId) ?? null),
  );
  /* 상태가 둘 이상인 줄은 넣지 않으면 막지 않는다 — 고칠 줄은 «넣은» 줄 가운데 걸린 것만 센다. */
  const summary = summarize(
    checks.map((check, index) =>
      rows[index]?.isAmbiguous === true && check.qty === null ? { ...check, error: null } : check,
    ),
  );

  const [header, setHeader] = useState<AdjustHeaderDraft>(() => ({
    ...emptyHeaderDraft(),
    reasonCode: isCount ? COUNT_REASON_CODE : '',
  }));
  const [showReasonError, setShowReasonError] = useState(false);
  const reasonLookup = useAdjustReasonLookup();
  const reasonOptions = reasonLookup.entries.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));
  const hasOpenCount = useHasOpenCount(isCount ? null : warehouseId);

  const [confirming, setConfirming] = useState<'submit' | 'post' | null>(null);
  const write = useAdjustAndFollow({
    itemTypeCode,
    onSuccess: (result) => {
      setConfirming(null);
      onDone(toDoneNotice(result));
    },
  });

  const body = toAdjustBody({
    reasonCode: header.reasonCode,
    sendToErp: header.sendToErp,
    inventoryCountId: isCount ? target.inventoryCountId : null,
    rows,
    checks,
  });
  const isLocked = summary.includedCount === 0 || summary.errorCount > 0;
  const summaryId = useId();
  /* 제목의 「대상 · 창고 이름」(명세 3-2) — 잔액 줄이 실어 오는 창고 이름, 없으면 창고 선택지 이름. */
  const warehouseName =
    rows.find((row) => row.warehouseName !== null)?.warehouseName ??
    warehouseOptions.find((option) => option.value === String(warehouseId))?.label ??
    null;

  const open = (kind: 'submit' | 'post'): void => {
    setShowReasonError(true);
    if (header.reasonCode.trim() === '' || body === null) return;
    write.reset();
    setConfirming(kind);
  };

  const confirm = (payload: ConfirmPayload): void => {
    if (body === null) return;
    write.write({
      body,
      followUp:
        payload.kind === 'submit'
          ? { kind: 'submit', reason: payload.reason }
          : { kind: 'post', post: payload.post },
    });
  };

  const close = (): void => {
    if (!write.isSaving) onClose();
  };

  /* 수량에는 단위를 붙인다(사용자 지시 2026-12-03) — 단위를 아직 모르면 숫자만. */
  const uoms = useUomOptions();
  const withUom = (text: string, uomId: number): string => {
    const uom = uoms.entries.find((entry) => entry.value === String(uomId))?.label;

    return text === EMPTY || uom === undefined ? text : `${text} ${uom}`;
  };

  const columns: Column<AdjustRow>[] = [
    /* 품목은 코드 · 이름 두 열(사용자 지시 2026-12-03). */
    {
      key: 'itemCode',
      header: t.table.itemCode,
      width: '130px',
      render: (row) => (
        <span className="stock-adjust-nowrap">{row.itemCode === '' ? EMPTY : row.itemCode}</span>
      ),
    },
    {
      key: 'itemName',
      header: t.table.itemName,
      width: '260px',
      /* 이름은 줄바꿈 없이 다 보인다(사용자 지시 2026-12-03) — 넘치면 표가 옆으로 밀린다. */
      render: (row) => (
        <span className="stock-adjust-nowrap">{row.itemName === '' ? EMPTY : row.itemName}</span>
      ),
    },
    ...(target.kind === 'location'
      ? []
      : [
          {
            key: 'location',
            header: t.table.location,
            width: '140px',
            align: 'center' as const,
            render: (row: AdjustRow) => row.locationLabel,
          },
        ]),
    {
      key: 'lot',
      header: t.table.lot,
      width: '160px',
      align: 'center',
      render: (row) => row.lotNo ?? EMPTY,
    },
    {
      key: 'onHand',
      header: t.table.onHand,
      width: '90px',
      align: 'end',
      render: (row) => withUom(qtyText(row.onHand), row.uomId),
    },
    {
      key: 'reserved',
      header: t.table.reserved,
      width: '80px',
      align: 'end',
      render: (row) => withUom(String(row.reserved), row.uomId),
    },
    {
      key: 'blocked',
      header: t.table.blocked,
      width: '80px',
      align: 'end',
      render: (row) => withUom(String(row.blocked), row.uomId),
    },
    {
      key: 'qty',
      /* 입력 요령은 머리의 ⓘ 에 마우스를 올리면 뜬다(사용자 지시 2026-12-03). */
      header: (
        <span className="info-label">
          {t.table.qty}
          <span className="required-mark" aria-hidden="true">
            *
          </span>
          <QtyGuideTip text={t.guide} />
        </span>
      ),
      width: '240px',
      render: (row, index) => {
        const check = checks[index];
        const isPinned =
          target.kind === 'location' &&
          target.pin !== null &&
          row.itemId === target.pin.itemId &&
          row.lotId === target.pin.lotId;

        const qtyTarget = `${row.itemCode} ${row.lotNo ?? ''}`.trim();
        const isQtyLocked = isCount || row.isAmbiguous || write.isSaving;
        const step = (delta: 1 | -1): void => {
          setQtyTexts((current) => ({
            ...current,
            [row.key]: stepAdjustQty(qtyTextOf(row), delta),
          }));
        };

        return (
          <div
            className="stock-adjust-qty-cell"
            data-pinned={isPinned ? 'true' : undefined}
            data-required-empty={
              summary.includedCount === 0 && !isQtyLocked && qtyTextOf(row).trim() === ''
                ? 'true'
                : undefined
            }
          >
            <span className="stock-adjust-qty-input">
              {/* ui-check-ignore: C-4 잠긴 까닭은 실사 줄 · 갈린 재고 줄 모두 입력칸이 같이 잠겨 보인다 */}
              <IconButton
                icon="remove"
                size="sm"
                aria-label={t.decrease(qtyTarget)}
                disabled={isQtyLocked}
                onClick={() => {
                  step(-1);
                }}
              />
              <TextField
                size="sm"
                inputMode="decimal"
                aria-label={t.qtyLabel(qtyTarget)}
                placeholder={t.qtyPlaceholder}
                value={qtyTextOf(row)}
                disabled={isQtyLocked}
                onChange={(event) => {
                  const value = event.target.value;

                  setQtyTexts((current) => ({ ...current, [row.key]: value }));
                }}
              />
              {/* ui-check-ignore: C-4 잠긴 까닭은 실사 줄 · 갈린 재고 줄 모두 입력칸이 같이 잠겨 보인다 */}
              <IconButton
                icon="add"
                size="sm"
                aria-label={t.increase(qtyTarget)}
                disabled={isQtyLocked}
                onClick={() => {
                  step(1);
                }}
              />
            </span>
            {check?.error !== null && check?.error !== undefined && (
              <span className="field-error">{check.error}</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'after',
      header: t.table.after,
      width: '100px',
      align: 'end',
      render: (row, index) => withUom(qtyText(checks[index]?.after ?? null), row.uomId),
    },
  ];
  const ordered = useColumnOrder('omf-mes:stock-status:columns:adjust-dialog:order', columns);
  const resizable = useColumnWidths('omf-mes:stock-status:columns:adjust-dialog', ordered, {
    freeGrow: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const isRowsLoading =
    warehouseId !== null && (balances.isPending || (isCount && variance.isPending));
  const loadError = balances.error ?? variance.error;
  const isTruncated =
    (!isCount && balances.data?.truncated === true) ||
    (isCount && variance.data?.truncated === true);

  const rowsBody = () => {
    if (needsWarehouse && warehouseId === null) {
      return <p className="field-note">{t.warehouseFirst}</p>;
    }
    if (loadError !== null && loadError !== undefined) {
      return (
        <AlertBanner
          variant="error"
          action={
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                void balances.refetch();
                if (isCount) void variance.refetch();
              }}
            >
              {messages.common.retry}
            </Button>
          }
        >
          {messages.httpError.description}
        </AlertBanner>
      );
    }
    if (isRowsLoading) {
      return (
        <div role="status" aria-label={t.table.label}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div ref={fit.ref} className="wide-table stock-adjust-dialog-table" style={resizable.style}>
        <Table
          density="compact"
          aria-label={t.table.label}
          columns={fit.columns}
          rows={rows}
          getRowId={(row) => row.key}
          empty={<p className="field-note">{t.noRows}</p>}
        />
      </div>
    );
  };

  return (
    <>
      <Dialog
        className="stock-adjust-dialog dialog-icon-edit"
        size="lg"
        open={confirming === null}
        onClose={close}
        closeOnBackdropClick={false}
        title={
          /* 진행 중 실사 안내는 제목 오른쪽(사용자 지시 2026-12-03). */
          t.title
        }
        footer={
          <div className="confirm-foot">
            <p id={summaryId} className="field-note stock-adjust-summary" role="status">
              {summary.includedCount === 0 && summary.errorCount === 0
                ? null
                : summary.errorCount > 0
                  ? `${t.summary(summary.includedCount)}, ${t.fixCount(summary.errorCount)}`
                  : t.summary(summary.includedCount)}
            </p>
            <span className="confirm-foot-actions">
              <Button
                variant="outlined"
                className="app-button-neutral"
                disabled={write.isSaving}
                onClick={close}
              >
                {t.cancel}
              </Button>
              <Button
                variant="outlined"
                disabled={isLocked || write.isSaving}
                aria-describedby={isLocked ? summaryId : undefined}
                onClick={() => {
                  open('post');
                }}
              >
                {t.postWithoutApproval}
              </Button>
              <Button
                disabled={isLocked || write.isSaving}
                aria-describedby={isLocked ? summaryId : undefined}
                onClick={() => {
                  open('submit');
                }}
              >
                {t.submit}
              </Button>
            </span>
          </div>
        }
      >
        {/*
         * 대상 · 창고는 제목 아래 보조 정보 한 줄(사용자 개선 지시 2026-12-03). 품목 · LOT 은 표에 있어 빼고, 표에 열이 없는
         * 위치(위치별에서 연 창) · 실사만 남긴다.
         */}
        {/*
         * 창고 · 실사 진행 중 · 조정 사유 · ERP 송신을 한 줄에(사용자 지시 2026-12-03). 폭이 모자라면 다음 줄로 넘긴다.
         */}
        <div className="stock-adjust-top-row">
          <div className="stock-adjust-context">
            <InfoTable
              label={t.target.label}
              items={[
                { key: 'warehouse', label: t.target.warehouse, value: warehouseName ?? EMPTY },
                ...(target.kind === 'location'
                  ? [{ key: 'location', label: t.target.location, value: target.label }]
                  : target.kind === 'count'
                    ? [{ key: 'count', label: t.target.count, value: target.label }]
                    : []),
              ]}
            />
          </div>
          {hasOpenCount && (
            <span
              className="iqc-inspection-action-note stock-adjust-count-chip"
              data-tone="warning"
            >
              <Icon name="warning" size={16} aria-hidden />
              {t.countInProgress}
            </span>
          )}
          <HeaderForm
            values={header}
            reasonOptions={reasonOptions}
            fieldErrors={{
              ...write.fieldErrors,
              ...(showReasonError && header.reasonCode.trim() === ''
                ? { reasonCode: t.errors.reasonRequired }
                : {}),
            }}
            isLocked={write.isSaving}
            onChange={(patch) => {
              setHeader((current) => ({ ...current, ...patch }));
              write.clearFieldError('reasonCode');
            }}
          />
        </div>

        <div className="form-grid">
          {needsWarehouse && (
            <SelectField
              label={t.warehouse}
              required
              options={warehouseOptions}
              value={warehouseId === null ? '' : String(warehouseId)}
              placeholder={t.warehousePlaceholder}
              note={
                warehouseSearch.isSuccess && warehouseOptions.length === 0
                  ? t.noWarehouse
                  : undefined
              }
              disabled={write.isSaving}
              onChange={(value) => {
                setPickedWarehouseId(value === '' ? null : Number(value));
                setQtyTexts({});
              }}
            />
          )}
        </div>

        {isTruncated && (
          <p className="iqc-inspection-action-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {t.truncated}
          </p>
        )}
        {rowsBody()}
        <SaveErrorBanner error={write.error} />
      </Dialog>

      {confirming !== null && (
        <AdjustConfirmDialog
          kind={confirming}
          adjustmentNo={null}
          isSaving={write.isSaving}
          banner={<SaveErrorBanner error={write.error} />}
          onConfirm={confirm}
          onClose={() => {
            if (!write.isSaving) setConfirming(null);
          }}
        />
      )}
    </>
  );
};
