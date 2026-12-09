import { Button, Icon, SkeletonText, TextField } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner } from '../../patterns/master';
import { partnerOptionLabel } from '../../patterns/partner-select';
import { OneLine } from '../../patterns/po-board';
import { SHIPMENT_STATUS_CANCELLED } from './codes';
import { DirectLotEntry } from './direct-lot-entry';
import type { Selection } from './filters';
import type { LineDraft } from './line-draft';
import { LineTable } from './line-table';
import { LoadErrorBanner } from './load-error';
import type { Check, CheckTone } from './lock';
import { toLocationOptions } from './location-options';
import type { CodeOptionSource, ItemNameLookup, OptionListResult } from './lookups';
import { OutcomeLine, type Outcome } from './outcome-pane';
import type { ReceiptDraft } from './receipt-body';
import { SelectField } from './select-field';
import { StatusChip } from './shipment-list';
import { formatQty, type LocationView, type ShipmentHead, type WarehouseView } from './types';

const t = messages.returnReceipt;
const dash = t.values.notAvailable;

export interface TargetState {
  selection: Selection;
  /** 고른 원 출하의 머리 — 상세가 오기 전 · 원 출하 없이 등록이면 `null` */
  head: ShipmentHead | null;
  /** 머리 응답에 출고 창고 이름이 없을 때 쓰는, 창고 목록에서 찾은 출고 창고 */
  sourceWarehouse: WarehouseView | null;
  isDetailPending: boolean;
  detailError: unknown;
  onRetryDetail: () => void;
}

export interface LotFindState {
  isSearching: boolean;
  message: string | undefined;
  onFind: (lotNo: string) => void;
}

export interface ReceiptFormProps {
  target: TargetState;
  lotFind: LotFindState;
  lines: LineDraft[];
  lineErrors: Record<string, string>;
  draft: ReceiptDraft;
  /** 서버가 칸에 붙여 준 오류 */
  fieldErrors: Record<string, string>;
  reasons: CodeOptionSource;
  /** 원 출하(또는 LOT)와 같은 공장의 창고 — 불량창고가 먼저다 */
  warehouseOptions: readonly WarehouseView[];
  warehouses: OptionListResult<WarehouseView>;
  locations: OptionListResult<LocationView>;
  uoms: LookupSource;
  statusLookup: LookupSource;
  /** 품목은 번호마다 하나씩 푼다 — 목록 원천이 아니라 풀이 함수를 받는다. */
  items: ItemNameLookup;
  check: Check;
  writeError: ApiError | null;
  isSaving: boolean;
  canClear: boolean;
  /** 등록을 마쳤다 — 입력 칸 대신 등록한 LOT 과 초록 줄을 보인다 */
  outcome: Outcome | null;
  onChangeQty: (key: string, qtyText: string) => void;
  onRemoveLine: (key: string) => void;
  onChangeDraft: (next: ReceiptDraft) => void;
  onSubmit: () => void;
  onClear: () => void;
  onCheckOutcome: () => void;
  onAnother: () => void;
}

const optionNote = (source: CodeOptionSource): string | undefined => {
  if (source.isError) return t.lookupFailed;
  if (!source.isLoading && source.options.length === 0) return t.codePending;

  return undefined;
};

/** 목록의 한계 — 실패 → 잘림 → 빈 목록 차례로 말한다. 겹치면 앞선 것이 이긴다. 불러오는 중은 말하지 않는다. */
const listNote = (list: OptionListResult<unknown>, emptyText?: string): string | undefined => {
  if (list.isError) return t.lookupFailed;
  if (list.isLoading) return undefined;
  if (list.truncated) return t.lookupTruncated;
  if (emptyText !== undefined && list.items.length === 0) return emptyText;

  return undefined;
};

const warehouseLabel = (warehouse: { warehouseCode: string; warehouseName: string }): string =>
  `${warehouse.warehouseCode} · ${warehouse.warehouseName}`;

const CHECK_ICON: Record<CheckTone, string> = {
  idle: 'edit_note',
  error: 'error',
  warning: 'warning',
  ready: 'check_circle',
};

/** 점검 줄의 색 — 띠의 색 이름으로 옮긴다. 등록할 수 있음은 파랑(`skip`), 초록은 등록을 마친 줄의 것이다. */
const CHECK_TONE: Record<CheckTone, string | undefined> = {
  idle: undefined,
  error: 'error',
  warning: 'warning',
  ready: 'skip',
};

/** 출고 창고 글 — 응답이 준 이름들, 없으면 창고 목록에서 찾은 것. 여럿이면 쉼표로 잇는다. */
const sourceWarehouseText = (head: ShipmentHead, fallback: WarehouseView | null): string => {
  const list =
    head.sourceWarehouses.length > 0 ? head.sourceWarehouses : fallback ? [fallback] : [];

  return list.length === 0 ? dash : list.map(warehouseLabel).join(', ');
};

const headCells = (
  head: ShipmentHead,
  sourceWarehouse: WarehouseView | null,
  uoms: LookupSource,
  statusLookup: LookupSource,
): DetailHeadCell[] => [
  { key: 'shipmentNo', label: t.fields.shipmentNo, value: head.shipmentNo },
  {
    key: 'shippedAt',
    label: t.fields.shippedAt,
    value: head.shippedAtText === '' ? dash : head.shippedAtText,
  },
  {
    key: 'status',
    label: t.fields.status,
    value: <StatusChip lookup={statusLookup} code={head.statusCode} />,
  },
  {
    key: 'customer',
    label: t.fields.customer,
    value: <OneLine text={head.customer === null ? dash : partnerOptionLabel(head.customer)} />,
  },
  { key: 'salesOrder', label: t.fields.salesOrder, value: head.salesOrderNo ?? dash },
  {
    key: 'shipmentRequest',
    label: t.fields.shipmentRequest,
    value: head.shipmentRequestNo ?? dash,
  },
  {
    key: 'sourceWarehouse',
    label: t.fields.sourceWarehouse,
    value: <OneLine text={sourceWarehouseText(head, sourceWarehouse)} />,
  },
  {
    key: 'shippedTotal',
    label: t.fields.shippedTotal,
    value:
      head.shipped === null
        ? dash
        : `${formatQty(head.shipped.qty)} ${lookupDisplayLabel(uoms, head.shipped.uomId)}`.trim(),
  },
];

/**
 * 반품 입고 — 상세 한 장(사용자 결정 2026-12-09 안 A). 위에서부터 원 출하 머리 표 → 입고 창고 · 위치 · 사유 한 줄 →
 * 반품 LOT 표 → 비고 한 줄 → 바닥 점검 줄과 단추다. 등록을 누르면 확인 창이 한 번 묻는다.
 *
 * 원천은 묻지 않는다 — 출하가 끝난 뒤 돌아오는 입고는 전부 고객 클레임이다(§5-2).
 * 알림은 바닥 점검 줄 한 곳에만 둔다 — 불량창고가 아님 · 수량 오류 · 남은 입력이 모두 그 줄에서 나온다.
 */
export const ReceiptForm = ({
  target,
  lotFind,
  lines,
  lineErrors,
  draft,
  fieldErrors,
  reasons,
  warehouseOptions,
  warehouses,
  locations,
  uoms,
  statusLookup,
  items,
  check,
  writeError,
  isSaving,
  canClear,
  outcome,
  onChangeQty,
  onRemoveLine,
  onChangeDraft,
  onSubmit,
  onClear,
  onCheckOutcome,
  onAnother,
}: ReceiptFormProps) => {
  const remarksId = useId();
  const checkTextId = useId();
  /* 취소된 출하는 등록하지 않는다 — 칸을 잠그고 까닭은 바닥 점검 줄이 말한다. */
  const isCancelled = target.head?.statusCode === SHIPMENT_STATUS_CANCELLED;
  const fieldsLocked = isSaving || check.isUncertain || isCancelled;
  const isDirect = target.selection.kind === 'direct';
  const hasDetailError = target.detailError !== null && target.detailError !== undefined;

  const title = (
    <div className="detail-section-head">
      <h3>
        {t.panes.receipt}
        {isDirect && <span className="detail-section-count">{t.target.direct}</span>}
      </h3>
    </div>
  );

  if (target.selection.kind === 'none') {
    return (
      <div className="return-receipt-detail">
        {title}
        <ListEmpty
          icon="assignment_return"
          title={t.target.noneTitle}
          description={t.target.noneDescription}
        />
      </div>
    );
  }

  if (hasDetailError) {
    return (
      <div className="return-receipt-detail">
        {title}
        <LoadErrorBanner error={target.detailError} isDetail onRetry={target.onRetryDetail} />
      </div>
    );
  }

  if (!isDirect && (target.isDetailPending || target.head === null)) {
    return (
      <div className="return-receipt-detail">
        {title}
        <div role="status" aria-label={t.target.detailLoading}>
          <SkeletonText lines={4} />
        </div>
      </div>
    );
  }

  const head =
    target.head === null ? null : (
      <DetailHead
        label={t.panes.head}
        cells={headCells(target.head, target.sourceWarehouse, uoms, statusLookup)}
      />
    );

  /* 등록을 마쳤다 — 무엇이 어디로 들어갔는지와 다음 화면으로 가는 길만 남긴다. */
  if (outcome !== null) {
    return (
      <div className="return-receipt-detail">
        {title}
        {head}
        <div className="detail-section-head">
          <h3>{t.panes.registered}</h3>
          {/* 어디로 들어갔는지 — 초록 줄은 입고번호와 수량만 적어 한 줄에 든다. */}
          <span className="detail-section-count">{t.values.lotCount(outcome.lines.length)}</span>
          <span className="detail-section-count">
            {`${outcome.warehouse.warehouseCode} › ${outcome.locationCode}`}
          </span>
        </div>
        <LineTable registered={outcome.lines} uoms={uoms} items={items} />
        <OutcomeLine outcome={outcome} onAnother={onAnother} />
      </div>
    );
  }

  return (
    <div className="return-receipt-detail">
      {title}
      {head}

      {/* 결과를 모르는 저장은 바닥 점검 줄이 말한다 — 같은 일을 두 자리에서 알리지 않는다. */}
      {!check.isUncertain && <SaveErrorBanner error={writeError} onReload={onCheckOutcome} />}

      <div className="filter-bar return-receipt-target" role="group" aria-label={t.panes.target}>
        <SelectField
          fitValue
          label={t.fields.warehouse}
          required
          options={warehouseOptions.map((each) => ({
            value: String(each.warehouseId),
            label: warehouseLabel(each),
          }))}
          value={draft.warehouseId}
          placeholder={t.form.warehousePlaceholder}
          note={listNote(warehouses)}
          info={t.form.warehouseHelp}
          error={fieldErrors.warehouseId}
          disabled={fieldsLocked}
          onChange={(value) => onChangeDraft({ ...draft, warehouseId: value, locationId: '' })}
          wide
        />
        <SelectField
          label={t.fields.location}
          required
          options={toLocationOptions(locations.items)}
          value={draft.locationId}
          placeholder={t.form.warehousePlaceholder}
          note={draft.warehouseId === '' ? undefined : listNote(locations, t.form.locationEmpty)}
          error={fieldErrors.destinationLocationId}
          disabled={fieldsLocked || draft.warehouseId === ''}
          onChange={(value) => onChangeDraft({ ...draft, locationId: value })}
        />
        <SelectField
          label={t.fields.reason}
          required={reasons.options.length > 0}
          options={reasons.options}
          value={draft.reasonCode}
          placeholder={reasons.options.length === 0 ? t.codePlaceholder : t.form.reasonPlaceholder}
          note={optionNote(reasons)}
          error={fieldErrors.reasonCode}
          disabled={fieldsLocked || reasons.options.length === 0}
          onChange={(value) => onChangeDraft({ ...draft, reasonCode: value })}
        />
      </div>

      <div className="detail-section-head">
        {/* 나눠 반품해도 되고 빈 줄은 보내지 않는다는 규칙은 제목 옆 ⓘ 로 둔다. */}
        <h3>
          {t.panes.lines}
          <InfoTip text={t.lines.partialNote} />
        </h3>
        {lines.length > 0 && (
          <span className="detail-section-count">{t.values.lotCount(lines.length)}</span>
        )}
      </div>
      {isDirect && (
        <DirectLotEntry
          isSearching={lotFind.isSearching}
          message={lotFind.message}
          isLocked={fieldsLocked}
          lineCount={lines.length}
          onFind={lotFind.onFind}
        />
      )}
      {lines.length === 0 ? (
        !isDirect && <p className="field-note">{t.target.noAllocations}</p>
      ) : (
        <LineTable
          drafts={lines}
          errors={lineErrors}
          uoms={uoms}
          items={items}
          isLocked={fieldsLocked}
          canRemove={isDirect}
          onChangeQty={onChangeQty}
          onRemove={onRemoveLine}
        />
      )}

      <div className="return-receipt-remarks">
        <label className="field-label" htmlFor={remarksId}>
          {t.fields.remarks}
        </label>
        <TextField
          id={remarksId}
          size="sm"
          fullWidth
          value={draft.remarks}
          placeholder={t.remarksPlaceholder}
          disabled={fieldsLocked}
          error={fieldErrors.remarks}
          onChange={(event) => onChangeDraft({ ...draft, remarks: event.target.value })}
        />
      </div>

      <div
        className="iqc-verdict-band return-receipt-check"
        data-tone={CHECK_TONE[check.tone]}
        role="status"
        aria-label={t.check.label}
      >
        {/* 글은 좁으면 이 안에서 줄을 바꾼다 — 단추는 늘 줄 오른쪽 끝 같은 자리다. */}
        <span id={checkTextId} className="return-receipt-check-text">
          <span
            className={
              check.items.length === 0
                ? 'iqc-verdict-band-state is-alone'
                : 'iqc-verdict-band-state'
            }
          >
            <Icon name={CHECK_ICON[check.tone]} size={20} aria-hidden />
            {check.text}
          </span>
          {check.items.map((item) => (
            <span key={item} className="iqc-verdict-band-item">
              {item}
            </span>
          ))}
        </span>
        <span className="iqc-verdict-band-end">
          {check.isUncertain && (
            <Button variant="outlined" onClick={onCheckOutcome}>
              {t.actions.checkOutcome}
            </Button>
          )}
          <Button variant="outlined" disabled={!canClear || fieldsLocked} onClick={onClear}>
            {t.actions.clear}
          </Button>
          <Button
            disabled={!check.canSubmit}
            aria-describedby={check.canSubmit ? undefined : checkTextId}
            onClick={onSubmit}
          >
            {t.actions.submit}
          </Button>
        </span>
      </div>
    </div>
  );
};
