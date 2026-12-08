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
/* 이 화면 시안 글자(사용자 2026-11-02) — POP 자재 불량 화면과 같이 쓰는 기본 문구는 그대로 둔다. */
const tHere = messages.suspiciousMaterialHold.defect;

type AffectedRow = AffectedProductionLots['items'][number];

/* 상태는 코드가 아니라 공통코드 이름으로 보인다(다른 LOT 화면과 같은 조회). 열 이름 · 가운데 정렬은 이 화면 시안(2026-11-02). */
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
  /** 보낼 수 있게 다 적은 LOT 수 — 탭 이름 옆 건수(사용자 결정 2026-12-08 안 B). */
  onPendingChange?: (count: number) => void;
}

/** LOT 한 줄의 입력 — 불량 유형(· 상세) · 수량 · 내용. */
interface RowInput {
  code: DefectCodeDraft;
  qty: string;
  description: string;
}

const EMPTY_ROW: RowInput = { code: EMPTY_DEFECT_CODE, qty: '', description: '' };

/** 보내는 한 LOT 의 내용 — 확인 창 글자와 보낼 본문. */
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

/**
 * W-03-03 의 「불량 기록」 탭(omf-all-around#108 · 서버 선행 P-52).
 *
 * 고른 LOT 마다 한 줄 — 팝업 없이 줄에서 불량 유형 · 수량 · 내용을 바로 적고, 아래 [불량 등록] 한 번으로 적은 LOT 을 모두
 * 등록한다(확인 창은 둔다 · 사용자 결정 2026-12-08 안 B). 비운 줄은 보내지 않는다. 불량 기록 API 가 LOT 하나씩 받으므로 LOT 마다
 * 따로 보낸다.
 * ⚠ 보류는 보류 탭이 한다 — 기록과 보류를 한 단추로 묶지 않는다(불량 기록 API 에 보류를 넣지 않기로 했다 · 사용자 결정 2026-10-16).
 */
export const MaterialDefectPane = ({
  selection,
  isLocked,
  onPendingChange,
}: MaterialDefectPaneProps) => {
  const navigate = useNavigate();
  const toast = useToast();
  const uomCodeOf = useUomCodeOf();
  /* 등록되면 오른쪽 아래에 「등록되었습니다.」(사용자 2026-11-02) — 한 번에 보낸 묶음이 끝날 때 한 번. */
  const notifyRegistered = (): void => {
    toast.show({ variant: 'success', description: messages.suspiciousMaterialHold.registered });
  };
  const batchOk = useRef(0);
  const batchLeft = useRef<Set<number>>(new Set());
  const codes = useDefectCodes(selection.length > 0);
  const [inputs, setInputs] = useState<ReadonlyMap<number, RowInput>>(new Map());
  /* 목록에 단위가 없는 LOT 은 LOT 상세의 단위로 기록한다 — 줄마다 받아 온 단위(null = 받아 봐도 없음). */
  const [detailUoms, setDetailUoms] = useState<ReadonlyMap<number, number | null>>(new Map());
  /* 이 화면에서 등록한 건수 — 줄 끝 「등록 완료 · N건」. */
  const [recorded, setRecorded] = useState<ReadonlyMap<number, number>>(new Map());
  /* 보낸(또는 보내다 실패한) 내용 — 같은 입력으로 다시 보내면 같은 발견 시각 · 같은 멱등 키를 쓴다(리뷰 2026-11-02). */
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

  /** 줄 하나 — 비었으면 보내지 않고, 덜 적었으면 까닭, 다 적었으면 보낼 내용. */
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

  /*
   * 보내는 도중 목록에서 선택을 풀면 그 줄의 쓰기 칸이 사라져 결과를 받지 못한다 — 남은 묶음에서 빼서 단추가 잠긴 채로
   * 남지 않게 한다(리뷰 2026-11-02).
   */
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
    /* 등록된 줄은 비운다 — 같은 입력으로 다시 누를 수 없다. 실패한 줄만 입력이 남는다. */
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
                /* 상세가 없는 유형이면 바로 그 줄 수량 칸으로(사용자 2026-11-02). */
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
  /* 등록 열은 이 화면에서 등록했거나 보내는 중인 LOT 이 있을 때만 — 좁은 창에서 입력 칸 자리를 지킨다. */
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
      {/* 안내 줄 — 코드 없음 · 못 받음 알약(있을 때만). */}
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
      {/* 목록에 단위가 없는 LOT — LOT 상세의 단위를 받아 온다(재고 기록이 아직 없는 생산 LOT 등 · 사용자 2026-11-02). */}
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
      {/* 보낸 줄 — 실패하면 그 LOT 번호와 함께 까닭을 표 아래에 보인다. */}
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
      {/* 바닥 줄 — 왼쪽 [불량 코드 등록](없는 유형을 만들러), 오른쪽 [불량 등록]. */}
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
                  /* 이번에 보낼 줄만 남긴다 — 앞서 실패하고 비운 줄이 다시 가지 않게. */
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
          {/* LOT 마다 번호, 아래 줄에 흐린 코드 · 진한 수량(· 내용), 사이는 가는 선(사용자 시안 2026-11-02). */}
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

/** 목록에 단위가 없는 LOT 의 단위를 LOT 상세에서 받아 알린다(받아 봐도 없으면 null). 화면에는 아무것도 그리지 않는다. */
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

/**
 * 한 LOT 의 등록을 맡는 칸 — [불량 등록]이 `runToken` 을 올리면 한 번 보낸다. LOT 마다 따로 두어 다시 보낼 때 같은 멱등 키를
 * 쓴다(같은 불량이 두 번 기록되지 않게). 실패하면 LOT 번호와 함께 까닭을 보인다.
 */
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

/**
 * 연관 생산 LOT 탭 — 고른 LOT 하나가 들어간 생산 LOT(작업지시 · 계보 기준 추정 · #166). LOT 을 하나 골랐을 때만 탭이 선다.
 */
export const AffectedProductionLotsSection = ({
  selection,
}: {
  selection: SelectedLotSnapshot[];
}) => {
  const lot = selection.length === 1 ? (selection[0] ?? null) : null;
  const affected = useAffectedProductionLots(lot?.lotId ?? null);
  const statuses = useLotStatusLabels();
  /* 표는 다른 목록과 같이 열 폭을 끌어 바꾸고 순서를 옮길 수 있다 — 바꾼 값은 브라우저에 남는다(사용자 2026-11-02). */
  const ordered = useColumnOrder(
    'omf-mes:suspicious-material-hold:affected:order',
    columnsOf(statuses.describe),
  );
  const resizable = useColumnWidths('omf-mes:suspicious-material-hold:affected', ordered, {
    fitContent: true,
  });
  /*
   * 좁아지면 표를 칸 폭에 맞춰 줄인다(가로로 밀지 않는다) — 표가 늘 칸 안 가운데에 다 보이게(사용자 2026-11-02). 앞선
   * 넓은 배치에서 늘어난 폭이 좁은 배치에 남아 표가 넘치던 것도 막는다.
   */
  const fit = useFitColumns(resizable.columns);
  if (lot === null) return null;
  const basisNote =
    affected.data?.basis === 'LOT_GENEALOGY_ESTIMATE' ? t.affected.genealogy : tHere.estimateNote;

  return (
    <section className="suspicious-material-hold-tab-body" aria-label={tHere.affectedHeading}>
      {/* 제목 · 건수는 탭 이름이 말한다(안 B) — 조회 근거 알약만, 보일 LOT 이 있을 때(0건이면 빈 표 안내로 충분 · 사용자 2026-11-02). */}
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
