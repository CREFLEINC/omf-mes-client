import {
  AlertBanner,
  Button,
  Chip,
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
import { useId, useMemo, useState } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { describeLoadError } from '../../patterns/load-error-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { HeaderForm } from '../stock-adjust/header-form';

import { InfoTable } from './detail-block';
import { useCountVarianceLines } from '../stock-adjust/queries';
import { adjustReasonName, useAdjustReasonLookup } from '../stock-adjust/reason-options';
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

const COUNT_REASON_CODE = 'COUNT_VARIANCE';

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
  | {
      kind: 'count';
      warehouseId: number;
      inventoryCountId: number;
      label: string;
      isBlind: boolean;
    };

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

export const describeFollowUpError = (error: ApiError): string =>
  hasErrorCode(error, 'ROUTE_NOT_FOUND') ? t.errors.noRoute : describeLoadError(error);

export const toDoneNotice = (result: AdjustAndFollowResult): AdjustDoneNotice => {
  const { inventoryAdjustmentId, inventoryAdjustmentNo, followUp, followUpError } = result;

  if (followUpError === null) {
    return {
      tone: 'success',
      message: followUp === 'submit' ? t.done.submitted : t.done.posted,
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
  filterQuery: AdjustBalanceQuery;
  scope: StockScope;
  onClose: () => void;
  onDone: (notice: AdjustDoneNotice) => void;
}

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
  const isBlindCount = target.kind === 'count' && target.isBlind;
  const blindBadge = (
    <Chip variant="status" size="sm" status="idle">
      {messages.stocktaking.inStatus.blindBadge}
    </Chip>
  );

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
            :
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
    label: adjustReasonName(reasonLookup, entry.value),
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
  const needsReason = header.reasonCode.trim() === '';
  const isLocked = summary.includedCount === 0 || summary.errorCount > 0 || needsReason;
  const summaryId = useId();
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

  const uoms = useUomOptions();
  const uomOf = (uomId: number): string | undefined =>
    uoms.entries.find((entry) => entry.value === String(uomId))?.label;
  const withUom = (text: string, uomId: number): string => {
    const uom = uomOf(uomId);

    return text === EMPTY || uom === undefined ? text : `${text} ${uom}`;
  };

  const columns: Column<AdjustRow>[] = [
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
            render: (row: AdjustRow) => (
              <span className="stock-adjust-nowrap">{row.locationLabel}</span>
            ),
          },
        ]),
    {
      key: 'lot',
      header: t.table.lot,
      width: '160px',
      render: (row) => <span className="stock-adjust-nowrap">{row.lotNo ?? EMPTY}</span>,
    },
    {
      key: 'onHand',
      header: t.table.onHand,
      width: '90px',
      align: 'end',
      render: (row) => (isBlindCount ? blindBadge : withUom(qtyText(row.onHand), row.uomId)),
    },
    {
      key: 'reserved',
      header: t.table.reserved,
      width: '80px',
      align: 'end',
      render: (row) => withUom(String(row.reserved), row.uomId),
    },
    {
      key: 'picked',
      header: t.table.picked,
      width: '80px',
      align: 'end',
      render: (row) => withUom(String(row.picked), row.uomId),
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
      align: 'end',
      header: (
        <span className="info-label stock-adjust-qty-head">
          {t.table.qty}
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </span>
      ),
      width: '240px',
      render: (row, index) => {
        if (isBlindCount) return blindBadge;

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
                placeholder={uomOf(row.uomId)}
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
      render: (row, index) => (
        <strong>{withUom(qtyText(checks[index]?.after ?? null), row.uomId)}</strong>
      ),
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
