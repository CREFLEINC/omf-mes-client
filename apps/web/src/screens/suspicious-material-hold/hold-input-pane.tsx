import { type Column, Icon, Radio, RadioGroup, Table, TextField } from '@crefle/web-ui';
import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { masterName } from '../../patterns/master-name';
import { Select } from '../../patterns/select';
import { LotHistoryDialog } from '../lot-status-history/lot-detail-pane';
import { useLotStatusOptions } from '../lot-status-history/options';
import type { SelectedLotSnapshot } from './candidate-model';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

type LotHoldCreate = components['schemas']['LotHoldCreate'];
type CodeValue = components['schemas']['CodeValue'];
const t = messages.suspiciousMaterialHold.input;
export interface HoldDraft {
  mode: 'FULL' | 'PARTIAL';
  holdQty: string;
  reasonCode: string;
  releaseCondition: string;
  remarks: string;
}
export interface HoldInputLot extends SelectedLotSnapshot {
  locationLabel: string | null;
  uomLabel: string | null;
}
export interface SuspiciousMaterialHoldInputPaneProps {
  selection: HoldInputLot[];
  targetLotStatusCode: string | null;
  isLocked: boolean;
  onBodyChange: (body: LotHoldCreate | null) => void;
  onNoticesChange?: (notices: string[]) => void;
}
const EMPTY_DRAFT: HoldDraft = {
  mode: 'FULL',
  holdQty: '',
  reasonCode: '',
  releaseCondition: '',
  remarks: '',
};

const holdLimit = (lot: SelectedLotSnapshot | undefined): number | undefined =>
  lot?.availableQty ?? lot?.onHandQty;

export const buildSuspiciousMaterialHoldBody = (
  draft: HoldDraft,
  selected: SelectedLotSnapshot[],
  targetLotStatusCode: string | null,
): LotHoldCreate | null => {
  const reasonCode = draft.reasonCode.trim();
  const releaseCondition = draft.releaseCondition.trim();
  const target = targetLotStatusCode?.trim() ?? '';
  if (selected.length === 0 || reasonCode === '' || releaseCondition === '' || target === '')
    return null;
  if (
    selected.some(
      ({ lotId, versionNo }) =>
        !Number.isSafeInteger(lotId) ||
        lotId <= 0 ||
        !Number.isSafeInteger(versionNo) ||
        versionNo <= 0,
    )
  )
    return null;
  let partial: Pick<LotHoldCreate, 'holdQty' | 'uomId'> = {};
  if (draft.mode === 'PARTIAL') {
    const quantity = Number(draft.holdQty.trim());
    const uomId = selected[0]?.uomId;
    if (
      selected.length !== 1 ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      (holdLimit(selected[0]) !== undefined && quantity > (holdLimit(selected[0]) ?? 0)) ||
      uomId === undefined ||
      !Number.isSafeInteger(uomId) ||
      uomId <= 0
    )
      return null;
    partial = { holdQty: quantity, uomId };
  }
  const remarks = draft.remarks.trim();
  return {
    lots: selected.map(({ lotId, versionNo }) => ({ lotId, versionNo })),
    ...partial,
    reasonCode,
    releaseCondition,
    targetLotStatusCode: target,
    ...(remarks === '' ? {} : { remarks }),
  };
};

const fetchReasons = (reader: SharedMasterReader, client: ApiClient['client']) =>
  fetchCodeValueList(reader, client, { codeGroupCode: 'LOT_HOLD_REASON' });

export const SuspiciousMaterialHoldInputPane = ({
  selection,
  targetLotStatusCode,
  isLocked,
  onBodyChange,
  onNoticesChange,
}: SuspiciousMaterialHoldInputPaneProps) => {
  const { client } = useApiClient();
  const reasonId = useId();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const releaseRef = useRef<HTMLInputElement>(null);
  const owner = selection
    .map(({ lotId, versionNo }) => `${String(lotId)}:${String(versionNo)}`)
    .join('|');
  const reasons = useQuery({
    queryKey: ['suspicious-material-hold', 'reasons'],
    queryFn: (context) => fetchReasons(context, client),
  });
  const activeReasons = useMemo(
    () =>
      reasons.data?.items
        .filter(
          (value: CodeValue) =>
            value.isActive && value.code.trim() !== '' && value.codeName.trim() !== '',
        )
        .map((value) => ({
          ...value,
          code: value.code.trim(),
          label: masterName(value, value.codeName.trim()),
        })) ?? [],
    [reasons.data],
  );
  const reasonUnavailable =
    reasons.isPending ||
    reasons.isFetching ||
    reasons.isError ||
    reasons.data === undefined ||
    reasons.data.page.total > reasons.data.items.length ||
    activeReasons.length === 0;
  const labelsUnavailable = selection.some(({ warehouseId, locationLabel, uomLabel }) =>
    warehouseId === undefined
      ? draft.mode === 'PARTIAL' && uomLabel === null
      : locationLabel === null || uomLabel === null,
  );
  const allowedReason = activeReasons.some(({ code }) => code === draft.reasonCode);
  const body = useMemo(
    () =>
      reasonUnavailable || labelsUnavailable || !allowedReason
        ? null
        : buildSuspiciousMaterialHoldBody(draft, selection, targetLotStatusCode),
    [allowedReason, draft, labelsUnavailable, reasonUnavailable, selection, targetLotStatusCode],
  );

  const lastOwner = useRef(owner);
  useEffect(() => {
    onBodyChange(null);
    if (owner === '' || owner === lastOwner.current) return;
    lastOwner.current = owner;
    setDraft(EMPTY_DRAFT);
  }, [onBodyChange, owner]);
  useEffect(() => onBodyChange(body), [body, onBodyChange]);
  const notices = [
    ...(reasonUnavailable ? [t.reasonUnavailable] : []),
    ...(labelsUnavailable || (targetLotStatusCode?.trim() ?? '') === ''
      ? [t.factsUnavailable]
      : []),
  ];
  const noticeKey = notices.join('\n');
  useEffect(() => {
    onNoticesChange?.(noticeKey === '' ? [] : noticeKey.split('\n'));
    return () => onNoticesChange?.([]);
  }, [noticeKey, onNoticesChange]);
  if (selection.length === 0) return null;
  const unitCode = selection[0]?.uomLabel?.split(' · ')[0] ?? null;
  const onHandLimit = selection.length === 1 ? holdLimit(selection[0]) : undefined;
  const typedQty = Number(draft.holdQty.trim());
  const qtyOverLimit =
    draft.mode === 'PARTIAL' &&
    onHandLimit !== undefined &&
    draft.holdQty.trim() !== '' &&
    Number.isFinite(typedQty) &&
    typedQty > onHandLimit
      ? t.quantityOverLimit(String(onHandLimit))
      : null;
  const update = <K extends keyof HoldDraft>(key: K, value: HoldDraft[K]): void =>
    setDraft((current) => ({ ...current, [key]: value }));

  return (
    <div className="suspicious-material-hold-section" role="group" aria-label={t.pane}>
      <div className="suspicious-material-hold-input-row">
        <div className="field-cell suspicious-material-hold-range">
          <span className="field-label">{t.range}</span>
          <RadioGroup
            name="suspicious-material-hold-mode"
            orientation="horizontal"
            value={selection.length > 1 ? 'FULL' : draft.mode}
            disabled={isLocked}
            aria-label={t.range}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                mode: value === 'PARTIAL' ? 'PARTIAL' : 'FULL',
                holdQty: '',
              }))
            }
          >
            <Radio value="FULL">{t.full}</Radio>
            {selection.length === 1 && <Radio value="PARTIAL">{t.partial}</Radio>}
          </RadioGroup>
          {draft.mode === 'PARTIAL' && selection.length === 1 && (
            <TextField
              containerClassName="suspicious-material-hold-qty"
              label={t.quantity}
              required
              placeholder={t.quantityPlaceholder}
              inputMode="decimal"
              aria-invalid={!isLocked && draft.holdQty.trim() === ''}
              {...(qtyOverLimit === null ? {} : { error: qtyOverLimit })}
              {...(unitCode === null
                ? {}
                : {
                    trailingIcon: <span className="suspicious-material-hold-unit">{unitCode}</span>,
                  })}
              value={draft.holdQty}
              disabled={isLocked}
              onChange={(event) => update('holdQty', event.target.value)}
            />
          )}
        </div>
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={reasonId}>{t.reason}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonId}
            value={draft.reasonCode || null}
            options={activeReasons.map(({ code, label }) => ({ value: code, label }))}
            placeholder={t.reasonPlaceholder}
            invalid={!isLocked && !reasonUnavailable && draft.reasonCode === ''}
            disabled={isLocked || reasonUnavailable}
            onChange={(value) => {
              update('reasonCode', value);
              window.setTimeout(() => releaseRef.current?.focus(), 0);
            }}
          />
        </div>
        <TextField
          ref={releaseRef}
          label={t.releaseCondition}
          required
          placeholder={t.releaseConditionPlaceholder}
          aria-invalid={!isLocked && draft.releaseCondition.trim() === ''}
          value={draft.releaseCondition}
          disabled={isLocked}
          onChange={(event) => update('releaseCondition', event.target.value)}
        />
        <TextField
          label={t.remarks}
          placeholder={t.remarksPlaceholder}
          value={draft.remarks}
          disabled={isLocked}
          onChange={(event) => update('remarks', event.target.value)}
        />
      </div>
    </div>
  );
};

export const SuspiciousMaterialHoldImpact = ({ selection }: { selection: HoldInputLot[] }) => {
  const [openedLot, setOpenedLot] = useState<HoldInputLot | null>(null);
  const statuses = useLotStatusOptions();
  if (selection.length === 0) return null;
  const rows = selection.map((lot, index) => ({ lot, no: index + 1 }));
  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: 'no',
      header: t.columns.no,
      align: 'center',
      width: '48px',
      render: (row) => row.no,
    },
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      align: 'center',
      render: ({ lot }) => (
        <button
          type="button"
          className="suspicious-material-hold-lot-link"
          aria-label={t.openDetail(lot.lotNo)}
          onClick={() => setOpenedLot(lot)}
        >
          <CutHint className="lot-status-one-line" text={lot.lotNo}>
            {lot.lotNo}
          </CutHint>
        </button>
      ),
    },
    {
      key: 'qty',
      header: t.quantityName,
      align: 'center',
      width: '112px',
      render: ({ lot }) => {
        if (lot.warehouseId === undefined) return t.noStock;
        const unit = lot.uomLabel?.split(' · ')[0] ?? null;
        if (lot.onHandQty === undefined) return <Unknown name={t.quantityName} />;
        if (unit === null)
          return (
            <span className="suspicious-material-hold-qty-cell">
              {String(lot.onHandQty)}
              <Unknown name={t.uomName} />
            </span>
          );
        return `${String(lot.onHandQty)} ${unit}`;
      },
    },
    {
      key: 'location',
      header: t.locationName,
      width: '38%',
      align: 'center',
      render: ({ lot }) =>
        lot.warehouseId === undefined ? (
          EMPTY_CELL
        ) : lot.locationLabel === null ? (
          <Unknown name={t.locationName} />
        ) : (
          <CutHint className="lot-status-one-line" text={lot.locationLabel}>
            {lot.locationLabel}
          </CutHint>
        ),
    },
  ];
  return (
    <section className="suspicious-material-hold-lots" aria-label={t.impact}>
      <div className="wide-table suspicious-material-hold-lots-table">
        <Table
          density="compact"
          caption={t.impact}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.lot.lotId)}
        />
      </div>
      {openedLot !== null && (
        <LotHistoryDialog
          lot={{ lotId: openedLot.lotId, lotNo: openedLot.lotNo }}
          statusOptions={(statuses.data?.items ?? []).map((item) => ({
            value: item.code,
            label: item.label,
          }))}
          onClose={() => setOpenedLot(null)}
        />
      )}
    </section>
  );
};

const EMPTY_CELL = '—';

const Unknown = ({ name }: { name: string }) => (
  <span className="suspicious-material-hold-impact-unknown">
    <Icon name="error" size={16} aria-hidden />
    {t.unknownFacts(name)}
  </span>
);

export const SuspiciousMaterialHoldBand = ({ count }: { count: number }) => (
  <p className="suspicious-material-hold-band">
    <strong>{t.impactRestriction}</strong>
    <span className="suspicious-material-hold-band-text">{t.bandText(count)}</span>
  </p>
);
