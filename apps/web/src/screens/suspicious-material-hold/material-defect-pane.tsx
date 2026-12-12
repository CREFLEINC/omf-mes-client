import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  Icon,
  Table,
  TextField,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { CutHint } from '../../patterns/cut-hint';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { lotStatusTone } from '../lot-status-history/options';
import { useLotDetail } from '../lot-status-history/queries';
import { useUomCodeOf, withUom } from '../lot-status-history/uoms';
import { useLotStatusLabels } from '../material-input-scan/lot-status-labels';
import {
  type DefectCode,
  EMPTY_DEFECT_CODE,
  majorsOf,
  minorsOf,
  optionOf,
  resolveDefectCodeId,
  type DefectCodeDraft,
} from '../material-defect/defect-code';
import {
  useAffectedProductionLots,
  useDefectCodes,
  useRecordMaterialDefect,
} from '../material-defect/queries';
import type { SelectedLotSnapshot } from './candidate-model';

type AffectedProductionLots = components['schemas']['AffectedProductionLots'];

const t = messages.materialDefect;
const tHere = messages.suspiciousMaterialHold.defect;

type AffectedRow = AffectedProductionLots['items'][number];

const columnsOf = (statusLabel: (code: string) => string): Column<AffectedRow>[] => [
  {
    key: 'lotNo',
    header: messages.suspiciousMaterialHold.defect.columns.lotNo,
    width: '300px',
    render: (row) => <span title={row.lotNo}>{row.lotNo}</span>,
  },
  {
    key: 'workOrderNo',
    header: messages.suspiciousMaterialHold.defect.columns.workOrderNo,
    width: '180px',
    render: (row) => <span title={row.workOrderNo}>{row.workOrderNo}</span>,
  },
  {
    key: 'statusCode',
    header: messages.suspiciousMaterialHold.defect.columns.statusCode,
    align: 'center',
    width: '120px',
    render: (row) => (
      <Chip variant="status" status={lotStatusTone(row.statusCode)} size="sm">
        {statusLabel(row.statusCode)}
      </Chip>
    ),
  },
];

export interface MaterialDefectPaneProps {
  selection: SelectedLotSnapshot[];
  isLocked: boolean;
  onPendingChange?: (count: number) => void;
}

interface RowInput {
  code: DefectCodeDraft;
  qty: string;
  description: string;
}

const EMPTY_ROW: RowInput = { code: EMPTY_DEFECT_CODE, qty: '', description: '' };

interface DefectDraft {
  input: RowInput;
  body: Parameters<ReturnType<typeof useRecordMaterialDefect>['write']>[0];
  codeLabel: string;
  qtyLabel: string;
}

const sameInput = (a: RowInput, b: RowInput): boolean =>
  a.code.majorId === b.code.majorId &&
  a.code.minorId === b.code.minorId &&
  a.qty.trim() === b.qty.trim() &&
  a.description.trim() === b.description.trim();

export const MaterialDefectPane = ({
  selection,
  isLocked,
  onPendingChange,
}: MaterialDefectPaneProps) => {
  const navigate = useNavigate();
  const toast = useToast();
  const uomCodeOf = useUomCodeOf();
  const notifyRegistered = (): void => {
    toast.show({ variant: 'success', description: messages.suspiciousMaterialHold.registered });
  };
  const batchOk = useRef(0);
  const batchLeft = useRef<Set<number>>(new Set());
  const codes = useDefectCodes(selection.length > 0);
  const [inputs, setInputs] = useState<ReadonlyMap<number, RowInput>>(new Map());
  const [detailUoms, setDetailUoms] = useState<ReadonlyMap<number, number | null>>(new Map());
  const [recorded, setRecorded] = useState<ReadonlyMap<number, number>>(new Map());
  const [sent, setSent] = useState<ReadonlyMap<number, DefectDraft>>(new Map());
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set());
  const [runToken, setRunToken] = useState(0);
  const [confirming, setConfirming] = useState<
    { lot: SelectedLotSnapshot; draft: DefectDraft }[] | null
  >(null);
  const all = codes.data ?? [];
  const majors = majorsOf(all);
  const noCodes = codes.data !== undefined && majors.length === 0;
  const disabled = isLocked || majors.length === 0 || saving.size > 0;

  const inputOf = (lotId: number): RowInput => inputs.get(lotId) ?? EMPTY_ROW;
  const setInput = (lotId: number, next: RowInput): void =>
    setInputs((current) => new Map(current).set(lotId, next));
  const uomOf = (lot: SelectedLotSnapshot): number | null | undefined =>
    lot.uomId ?? detailUoms.get(lot.lotId);

  const judge = (
    lot: SelectedLotSnapshot,
  ):
    | { kind: 'empty' }
    | { kind: 'blocked'; reason: string }
    | { kind: 'ready'; draft: DefectDraft } => {
    const input = inputOf(lot.lotId);
    if (sameInput(input, EMPTY_ROW)) return { kind: 'empty' };
    const defectCodeId = resolveDefectCodeId(all, input.code);
    const quantity = Number(input.qty.trim());
    const uomId = uomOf(lot);
    if (defectCodeId === null) return { kind: 'blocked', reason: t.blocked.code };
    if (!(input.qty.trim() !== '' && quantity > 0))
      return { kind: 'blocked', reason: t.blocked.qty };
    if (uomId === undefined || uomId === null) return { kind: 'blocked', reason: t.blocked.uom };
    const previous = sent.get(lot.lotId);
    const chosen = all.find((item) => item.defectCodeId === defectCodeId);
    return {
      kind: 'ready',
      draft: {
        input,
        body: {
          lotId: lot.lotId,
          defectCodeId,
          defectQty: quantity,
          uomId,
          detectedAt:
            previous !== undefined && sameInput(previous.input, input)
              ? previous.body.detectedAt
              : new Date().toISOString(),
          ...(input.description.trim() === ''
            ? {}
            : { defectDescription: input.description.trim() }),
        },
        codeLabel: chosen === undefined ? String(defectCodeId) : optionOf(chosen).label,
        qtyLabel: withUom(String(quantity), uomCodeOf(uomId)),
      },
    };
  };
  const judged = selection.map((lot) => ({ lot, state: judge(lot) }));
  const pending = judged.flatMap(({ lot, state }) =>
    state.kind === 'ready' ? [{ lot, draft: state.draft }] : [],
  );
  const blocked = judged.flatMap(({ lot, state }) =>
    state.kind === 'blocked' ? [{ lot, reason: state.reason }] : [],
  );
  const submitBlock =
    blocked[0] !== undefined
      ? tHere.rowBlocked(blocked[0].lot.lotNo, blocked[0].reason)
      : pending.length === 0
        ? tHere.noDrafts
        : null;

  const pendingCount = pending.length;
  useEffect(() => {
    onPendingChange?.(pendingCount);
  }, [pendingCount, onPendingChange]);

  const selectedKey = selection.map((lot) => lot.lotId).join(',');
  useEffect(() => {
    const ids = new Set(selectedKey === '' ? [] : selectedKey.split(',').map(Number));
    let dropped = false;
    for (const lotId of [...batchLeft.current]) {
      if (!ids.has(lotId)) {
        batchLeft.current.delete(lotId);
        dropped = true;
      }
    }
    if (dropped && batchLeft.current.size === 0) {
      if (batchOk.current > 0) notifyRegistered();
      batchOk.current = 0;
    }
    setSaving((current) => {
      const next = new Set([...current].filter((lotId) => ids.has(lotId)));
      return next.size === current.size ? current : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 선택이 바뀔 때만 묶음을 정리한다.
  }, [selectedKey]);

  const finish = (lotId: number, ok: boolean): void => {
    if (batchLeft.current.delete(lotId)) {
      if (ok) batchOk.current += 1;
      if (batchLeft.current.size === 0) {
        if (batchOk.current > 0) notifyRegistered();
        batchOk.current = 0;
      }
    }
    setSaving((current) => {
      const next = new Set(current);
      next.delete(lotId);
      return next;
    });
    if (!ok) return;
    setRecorded((current) => new Map(current).set(lotId, (current.get(lotId) ?? 0) + 1));
    setInputs((current) => {
      const next = new Map(current);
      next.delete(lotId);
      return next;
    });
    setSent((current) => {
      const next = new Map(current);
      next.delete(lotId);
      return next;
    });
  };

  const tableRef = useRef<HTMLDivElement>(null);
  const focusQty = (lotNo: string): void => {
    requestAnimationFrame(() => {
      const label = tHere.rowQty(lotNo);
      const field = [...(tableRef.current?.querySelectorAll('input') ?? [])].find(
        (each) => each.getAttribute('aria-label') === label,
      );
      field?.focus();
    });
  };

  const rows = selection.map((lot) => ({ lot }));
  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    {
      key: 'lotNo',
      header: tHere.rowColumns.lot,
      width: '26%',
      render: ({ lot }) => (
        <CutHint className="lot-status-one-line" text={lot.lotNo}>
          {lot.lotNo}
        </CutHint>
      ),
    },
    {
      key: 'code',
      header: tHere.major,
      width: '32%',
      render: ({ lot }) => {
        const input = inputOf(lot.lotId);
        const minors = minorsOf(all, input.code.majorId);
        return (
          <span className="suspicious-material-hold-defect-code">
            <Select
              searchable
              aria-label={tHere.rowMajor(lot.lotNo)}
              options={majors.map(optionOf)}
              value={input.code.majorId || null}
              placeholder={tHere.rowPlaceholder}
              disabled={disabled}
              onChange={(value) => {
                setInput(lot.lotId, { ...input, code: { majorId: value, minorId: '' } });
                if (minorsOf(all, value).length === 0) focusQty(lot.lotNo);
              }}
            />
            {minors.length > 0 && (
              <Select
                searchable
                aria-label={tHere.rowMinor(lot.lotNo)}
                options={minors.map(optionOf)}
                value={input.code.minorId || null}
                placeholder={tHere.rowPlaceholder}
                disabled={disabled}
                invalid={input.code.minorId === ''}
                onChange={(value) => {
                  setInput(lot.lotId, { ...input, code: { ...input.code, minorId: value } });
                  focusQty(lot.lotNo);
                }}
              />
            )}
          </span>
        );
      },
    },
    {
      key: 'qty',
      header: t.qty.label,
      width: '104px',
      render: ({ lot }) => {
        const input = inputOf(lot.lotId);
        const uomId = uomOf(lot);
        const unit = uomId === undefined || uomId === null ? null : uomCodeOf(uomId);
        return (
          <TextField
            containerClassName="suspicious-material-hold-defect-qty"
            aria-label={tHere.rowQty(lot.lotNo)}
            inputMode="decimal"
            value={input.qty}
            disabled={disabled}
            {...(unit === null
              ? {}
              : { trailingIcon: <span className="suspicious-material-hold-unit">{unit}</span> })}
            onChange={(event) => setInput(lot.lotId, { ...input, qty: event.target.value })}
          />
        );
      },
    },
    {
      key: 'description',
      header: t.description,
      render: ({ lot }) => {
        const input = inputOf(lot.lotId);
        return (
          <TextField
            fullWidth
            aria-label={tHere.rowDescription(lot.lotNo)}
            value={input.description}
            disabled={disabled}
            onChange={(event) => setInput(lot.lotId, { ...input, description: event.target.value })}
          />
        );
      },
    },
  ];
  if (recorded.size > 0 || saving.size > 0)
    columns.push({
      key: 'state',
      header: tHere.rowColumns.state,
      align: 'center',
      width: '96px',
      render: ({ lot }) => {
        const count = recorded.get(lot.lotId) ?? 0;
        if (saving.has(lot.lotId)) return tHere.saving;
        return count > 0 ? (
          <Chip variant="status" status="success" size="sm">
            {tHere.recordedCount(count)}
          </Chip>
        ) : (
          '—'
        );
      },
    });

  return (
    <section className="suspicious-material-hold-tab-body" aria-label={tHere.heading}>
      <div className="suspicious-material-hold-section-head suspicious-material-hold-defect-notes">
        <div className="suspicious-material-hold-title-group">
          {codes.isError && (
            <p className="iqc-inspection-action-note" data-tone="info" title={t.code.loadFailed}>
              <Icon name="info" size={14} aria-hidden />
              <span className="iqc-inspection-action-note-text">{t.code.loadFailed}</span>
            </p>
          )}
          {noCodes && (
            <p className="iqc-inspection-action-note" data-tone="info" title={tHere.noCodesNote}>
              <Icon name="info" size={14} aria-hidden />
              <span className="iqc-inspection-action-note-text">{tHere.noCodesNote}</span>
            </p>
          )}
        </div>
      </div>
      <div ref={tableRef} className="wide-table suspicious-material-hold-defect-table">
        <Table
          density="compact"
          caption={tHere.heading}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.lot.lotId)}
        />
      </div>
      {selection
        .filter((lot) => lot.uomId === undefined)
        .map((lot) => (
          <UomProbe
            key={lot.lotId}
            lotId={lot.lotId}
            onUom={(uomId) =>
              setDetailUoms((current) =>
                current.get(lot.lotId) === uomId ? current : new Map(current).set(lot.lotId, uomId),
              )
            }
          />
        ))}
      {[...sent].map(([lotId, draft]) => {
        const lot = selection.find((each) => each.lotId === lotId);
        if (lot === undefined) return null;
        return (
          <DraftWriter
            key={lotId}
            lotNo={lot.lotNo}
            draft={draft}
            runToken={runToken}
            onDone={(ok) => finish(lotId, ok)}
          />
        );
      })}
      <div className="suspicious-material-hold-action-row">
        <Button
          className="suspicious-material-hold-code-link"
          variant="text"
          size="sm"
          onClick={() => void navigate('/master-data/defect-cause-code')}
        >
          {tHere.registerCode}
        </Button>
        <Button
          disabled={isLocked || submitBlock !== null || saving.size > 0}
          loading={saving.size > 0}
          title={submitBlock ?? undefined}
          onClick={() => setConfirming(pending)}
        >
          {tHere.submit}
        </Button>
      </div>
      {confirming !== null && confirming.length > 0 && (
        <Dialog
          className="dialog-icon-check"
          open
          closeOnBackdropClick={false}
          showCloseButton={false}
          title={tHere.confirm.titleMany(confirming.length)}
          onClose={() => setConfirming(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setConfirming(null)}>
                {tHere.confirm.back}
              </Button>
              <Button
                onClick={() => {
                  const ids = confirming.map(({ lot }) => lot.lotId);
                  setSent(new Map(confirming.map(({ lot, draft }) => [lot.lotId, draft])));
                  setConfirming(null);
                  setSaving(new Set(ids));
                  batchLeft.current = new Set(ids);
                  batchOk.current = 0;
                  setRunToken((current) => current + 1);
                }}
              >
                {tHere.submit}
              </Button>
            </>
          }
        >
          <ul className="suspicious-material-hold-confirm-list">
            {confirming.map(({ lot, draft }) => (
              <li key={lot.lotId}>
                <strong>{lot.lotNo}</strong>
                <span className="suspicious-material-hold-confirm-detail">
                  <span className="suspicious-material-hold-confirm-code">{draft.codeLabel}</span>
                  <span>{draft.qtyLabel}</span>
                  {draft.input.description.trim() !== '' && (
                    <span className="suspicious-material-hold-confirm-code">
                      {draft.input.description.trim()}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {confirming.length < selection.length && (
            <p className="field-note">
              {tHere.confirm.skipped(selection.length - confirming.length)}
            </p>
          )}
        </Dialog>
      )}
    </section>
  );
};

const UomProbe = ({ lotId, onUom }: { lotId: number; onUom: (uomId: number | null) => void }) => {
  const detail = useLotDetail(lotId);
  const uomId = detail.data?.uomId ?? null;
  const settled = !detail.isPending;
  const onUomRef = useRef(onUom);
  onUomRef.current = onUom;
  useEffect(() => {
    if (settled) onUomRef.current(uomId);
  }, [settled, uomId]);
  return null;
};

const DraftWriter = ({
  lotNo,
  draft,
  runToken,
  onDone,
}: {
  lotNo: string;
  draft: DefectDraft;
  runToken: number;
  onDone: (ok: boolean) => void;
}) => {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const record = useRecordMaterialDefect(() => onDoneRef.current(true));
  const sentToken = useRef(runToken - 1);
  const { write } = record;
  useEffect(() => {
    if (runToken === sentToken.current) return;
    sentToken.current = runToken;
    write(draft.body);
  }, [draft.body, write, runToken]);
  const fieldMessages = Object.values(record.fieldErrors);
  const failed = record.error !== null || fieldMessages.length > 0;
  useEffect(() => {
    if (failed) onDoneRef.current(false);
  }, [failed]);
  if (!failed) return null;
  return (
    <div className="suspicious-material-hold-defect-failure" role="group" aria-label={lotNo}>
      <SaveErrorBanner error={record.error} />
      {fieldMessages.map((message) => (
        <AlertBanner key={message} variant="error" title={`${lotNo} · ${message}`} />
      ))}
    </div>
  );
};

export const AffectedProductionLotsSection = ({
  selection,
}: {
  selection: SelectedLotSnapshot[];
}) => {
  const lot = selection.length === 1 ? (selection[0] ?? null) : null;
  const affected = useAffectedProductionLots(lot?.lotId ?? null);
  const statuses = useLotStatusLabels();
  const ordered = useColumnOrder(
    'omf-mes:suspicious-material-hold:affected:order',
    columnsOf(statuses.describe),
  );
  const resizable = useColumnWidths('omf-mes:suspicious-material-hold:affected', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns);
  if (lot === null) return null;
  const basisNote =
    affected.data?.basis === 'LOT_GENEALOGY_ESTIMATE' ? t.affected.genealogy : tHere.estimateNote;

  return (
    <section className="suspicious-material-hold-tab-body" aria-label={tHere.affectedHeading}>
      {(affected.data?.items.length ?? 0) > 0 && (
        <p className="iqc-inspection-action-note" data-tone="info" title={basisNote}>
          <Icon name="info" size={14} aria-hidden />
          <span className="iqc-inspection-action-note-text">{basisNote}</span>
        </p>
      )}
      {affected.isError ? (
        <p className="field-note">{t.affected.loadFailed}</p>
      ) : (
        <div
          ref={fit.ref}
          className="wide-table suspicious-material-hold-table-scroll"
          style={resizable.style}
        >
          <Table
            caption={tHere.affectedHeading}
            density="compact"
            columns={fit.columns}
            rows={affected.data?.items ?? []}
            getRowId={(row) => String(row.lotId)}
            empty={
              <p className="field-note">
                {affected.isPending ? t.affected.loading : t.affected.none}
              </p>
            }
          />
        </div>
      )}
    </section>
  );
};
