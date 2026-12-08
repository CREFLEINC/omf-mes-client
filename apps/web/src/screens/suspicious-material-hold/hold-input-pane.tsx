import { type Column, Icon, Radio, RadioGroup, Table, TextField } from '@crefle/web-ui';
import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { LotHistoryDialog } from '../lot-status-history/lot-detail-pane';
import { useLotStatusOptions } from '../lot-status-history/options';
import type { SelectedLotSnapshot } from './candidate-model';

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
  /** 등록을 막는 까닭 문장들 — 카드 제목 줄 오른쪽에 보인다(사용자 2026-11-02). */
  onNoticesChange?: (notices: string[]) => void;
}
const EMPTY_DRAFT: HoldDraft = {
  mode: 'FULL',
  holdQty: '',
  reasonCode: '',
  releaseCondition: '',
  remarks: '',
};

/** 일부 보류 상한 — 보류 가능 수량(보유 − 이미 보류), 없으면 보유 수량(리뷰 2026-11-02). */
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
      /* 보유 수량을 넘는 보류는 서버가 거절한다 — 화면에서 먼저 막는다(점검 2026-11-02). */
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

const fetchReasons = (client: ApiClient['client']) =>
  runRequest(() =>
    client.GET('/mdm/code-values', {
      params: { query: { codeGroupCode: 'LOT_HOLD_REASON', page: 1, size: 100 } },
    }),
  );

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
    queryFn: () => fetchReasons(client),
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
          /* 표시명은 고른 언어의 다국어 컬럼이 먼저, 기본 이름이 fallback(G-33). */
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
  /*
   * 위치 · 단위를 못 푼 LOT 은 막는다 — 다만 재고 기록이 아예 없는 LOT(창고 없음)은 막을 위치가 없을 뿐이라 전량 보류는
   * 받는다(서버도 전량 보류에 위치 · 단위를 받지 않는다 · 사용자 2026-11-02). 일부 보류는 수량 · 단위가 있어야 한다.
   */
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

  /*
   * 다른 LOT 을 고르면 입력을 비운다 — 다만 목록을 다시 받는 동안 선택이 잠깐 빈 것으로 오는 때(확인 창 [취소] 뒤 등)는
   * 비우지 않는다. 같은 LOT 으로 돌아오면 넣던 사유 · 해제 조건 · 비고가 그대로 남는다(사용자 2026-11-02).
   */
  const lastOwner = useRef(owner);
  useEffect(() => {
    onBodyChange(null);
    if (owner === '' || owner === lastOwner.current) return;
    lastOwner.current = owner;
    setDraft(EMPTY_DRAFT);
  }, [onBodyChange, owner]);
  useEffect(() => onBodyChange(body), [body, onBodyChange]);
  /* 막힌 까닭은 이 구획 안이 아니라 카드 제목 줄에 — 부르는 쪽에 넘기고, 사라질 때 비운다. */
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
  /* 단위 이름은 「코드 · 이름」 — 칸 안에는 코드만(예: EA). */
  const unitCode = selection[0]?.uomLabel?.split(' · ')[0] ?? null;
  /* 일부 보류 수량이 보유 수량을 넘으면 칸 아래에 바로 알린다(등록 단추는 잠긴다). */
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

  /*
   * 「의심자재 보류 등록」 카드의 첫 구획 — 보류 범위 · 사유 · 해제 조건 · 비고, 그 아래 보류 영향(사용자 시안 2026-11-02).
   * 카드 자체는 screen.tsx 가 세운다.
   */
  return (
    <div className="suspicious-material-hold-section" role="group" aria-label={t.pane}>
      {/* 보류 범위 · 사유 한 줄, 해제 조건 · 비고 한 줄(사용자 지시 · #360) — 좁으면 한 칸씩 쌓는다. */}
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
          {/* 보류 수량은 범위 칸 안 단추 아래 — 범위 · 사유 / 해제 조건 · 비고 두 줄 짝을 깨지 않는다(#360). */}
          {draft.mode === 'PARTIAL' && selection.length === 1 && (
            /*
             * 보류 수량 — 숫자 몇 자리만큼만 좁게, 칸 오른쪽 안에 LOT 단위(코드)를 붙인다(사용자 2026-11-02). 단위를 못 받았으면
             * 붙이지 않는다(위 안내가 막힌 까닭을 알린다).
             */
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
            {/* 보류 사유 · 해제 조건은 등록을 막는 필수 칸이다 — 이름 옆 빨간 *(라벨 밖 · 화면 규칙). */}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonId}
            value={draft.reasonCode || null}
            options={activeReasons.map(({ code, label }) => ({ value: code, label }))}
            placeholder={t.reasonPlaceholder}
            /* 필수 칸이 비면 빨간 테두리(사용자 2026-11-02). */
            invalid={!isLocked && !reasonUnavailable && draft.reasonCode === ''}
            disabled={isLocked || reasonUnavailable}
            onChange={(value) => {
              update('reasonCode', value);
              /* 사유를 고르면 바로 해제 조건 칸으로(사용자 2026-11-02) — 목록이 닫힌 뒤 옮긴다. */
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

/**
 * 고른 LOT 표 — 카드 맨 위, 탭(보류 · 불량 기록 · 연관 생산 LOT) 위에 한 번만 선다(사용자 결정 2026-12-08 안 B). 줄마다 번호 ·
 * LOT No. · 수량 · 위치, 못 받은 값은 「미확인」. 출고 · 출하 · 피킹 제한 안내는 보류 탭의 띠가 한 번 말한다.
 * LOT No. 를 누르면 그 LOT 의 상세 · 상태 이력 팝업(LOT 상태 이력의 팝업을 그대로 · 사용자 2026-11-02).
 */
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
      align: 'end',
      width: '112px',
      render: ({ lot }) => {
        /* 재고 기록이 없는 LOT 은 「미확인」이 아니라 「재고 없음」(사용자 2026-11-02). */
        if (lot.warehouseId === undefined) return t.noStock;
        /* 수량은 단위를 붙여 한 덩어리(570 EA) — 단위가 따로 떨어져 보이지 않게(점검 2026-11-02). */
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

/** 못 받은 값 — (!) 아이콘과 「수량 미확인」 같은 짧은 글. */
const Unknown = ({ name }: { name: string }) => (
  <span className="suspicious-material-hold-impact-unknown">
    <Icon name="error" size={16} aria-hidden />
    {t.unknownFacts(name)}
  </span>
);

/**
 * 보류 탭 맨 위 띠 — 보류하면 무엇이 막히는지 한 번만(LOT 마다 되풀이하지 않는다 · 사용자 결정 2026-12-08 안 B).
 * 생김새는 검사 조회 판정 띠(입하/입고 작업 기록 마감 점검 줄)와 같은 결.
 */
export const SuspiciousMaterialHoldBand = ({ count }: { count: number }) => (
  <p className="suspicious-material-hold-band">
    <strong>{t.impactRestriction}</strong>
    <span className="suspicious-material-hold-band-text">{t.bandText(count)}</span>
  </p>
);
