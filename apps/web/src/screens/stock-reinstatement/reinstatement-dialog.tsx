import {
  AlertBanner,
  Button,
  Dialog,
  Icon,
  SkeletonText,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { locationOptionLabel } from '../../patterns/location-label';
import { isStockableLocation } from '../../patterns/location-level';
import { SaveErrorBanner } from '../../patterns/master';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { ConfirmDialog, type ReinstatementSummary } from './confirm-dialog';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type ReinstatementDraft,
} from './form';
import {
  useDecision,
  useItemType,
  useLocations,
  useLookups,
  useLotDetail,
  useLotStatus,
  useNonconformance,
  useOpenHolds,
  useReinstate,
} from './queries';
import {
  expectedWarehouseType,
  isConcession,
  lotLabelOf,
  remainingDays,
  remainingDecisionQty,
  type SelectOption,
} from './types';

const t = messages.stockReinstatement;

/**
 * 409 중 **다시 불러도 안 풀리는** 사유를 그 사유대로 말한다.
 *
 * ⭐ **원인(`cause`)이 아니라 코드(`code`)로 가른다.** 서버는 공용 충돌 봉투를 쓰므로 이
 * 응답에도 `conflictCause`가 늘 실린다(통보 221) — 원인만 보면 「다른 사용자가 먼저
 * 수정했습니다」가 되는데, 이미 재등록이 끝난 건에 그 말을 하면 사용자는 새로고침을
 * 되풀이한다. 경합(`VERSION_CONFLICT`)은 여기서 걸리지 않고 공용 배너가 원인별로 말한다.
 */
const conflictMessage = (error: ApiError | null): string | null => {
  if (error === null || error.kind !== 'conflict') return null;
  switch (error.code) {
    case 'ALREADY_REINSTATED':
      return t.conflict.already;
    case 'HOLD_ALREADY_RELEASED':
      return t.conflict.released;
    case 'DISPOSITION_NOT_REINSTATABLE':
      return t.conflict.notEligible;
    default:
      return null;
  }
};

const ReinstatementErrorBanner = ({ error }: { error: ApiError | null }) => {
  const message = conflictMessage(error);
  return message === null ? (
    <SaveErrorBanner error={error} />
  ) : (
    <div className="banner-slot">
      <AlertBanner variant="error">{message}</AlertBanner>
    </div>
  );
};

const warehouseLabel = (code: string, name: string): string => `${code} · ${name}`;
const formatDateTime = (value: string): string =>
  formatPlantDateTime(value) ?? value.replace('T', ' ').slice(0, 16);

interface SelectFieldProps {
  label: string;
  value: string;
  options: SelectOption[];
  error?: string;
  note?: string;
  /** 흐린 문구 — 칸마다 「OO을 선택하세요」(사용자 지시 2026-12-02). */
  placeholder?: string;
  disabled?: boolean;
  /** 필수 칸 — 이름 옆 빨간 `*`(라벨 밖 · 접근 이름에 섞지 않는다). */
  required?: boolean;
  onChange: (value: string) => void;
}

const SelectField = ({
  label,
  value,
  options,
  error,
  note,
  placeholder = t.form.selectPlaceholder,
  disabled,
  required = false,
  onChange,
}: SelectFieldProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  const noteId = `${id}-note`;
  const hasEmptyOption = options.some((option) => option.value === '');
  return (
    <div className="field-cell">
      <span className="field-label">
        <label htmlFor={id}>{label}</label>
        {required && (
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        )}
      </span>
      <Select
        id={id}
        value={value === '' && !hasEmptyOption ? null : value}
        options={options}
        placeholder={placeholder}
        invalid={error !== undefined}
        disabled={disabled}
        aria-describedby={
          [error === undefined ? null : errorId, note === undefined ? null : noteId]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={onChange}
      />
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};

export interface ReinstatementDialogProps {
  /** 재등록할 처분 판정. `null` 이면 닫혀 있다. */
  decisionId: number | null;
  onClose: () => void;
  /** 재등록이 저장된 뒤 — 부른 화면이 목록을 다시 부른다. */
  onDone: () => void;
}

/**
 * 재등록 입력 창(omf-all-around#375) — 반품·클레임 「재고 재등록」 탭의 입력을 그대로 옮겼다. 자재 · 제품 현황 관리의
 * [재등록] 단추가 고른 LOT 의 처분 판정으로 연다. [재등록 확인] 뒤 확인 창이 한 번 더 묻는 흐름도 그대로다.
 *
 * 바뀐 것 — 이동 위치는 품목유형에 맞는 창고만(자재는 자재창고 · 명세 3장)이고, 해제할 보류가 있을 때만
 * 고를 수 있다(사용자 지시 2026-12-02).
 */
export const ReinstatementDialog = ({ decisionId, onClose, onDone }: ReinstatementDialogProps) => {
  const decision = useDecision(decisionId);
  const selected = decision.data ?? null;
  const concession = selected !== null && isConcession(selected);
  const lotId = selected?.lotId ?? null;
  const nonconformance = useNonconformance(selected?.nonconformanceId ?? null);
  const resolvedItemId = selected?.itemId ?? nonconformance.data?.itemId ?? null;
  const lookups = useLookups();
  const lot = useLotDetail(lotId);
  const lotLabel = lotLabelOf(lot.data?.lot.lotTypeCode, t.fields);
  const lotStatus = useLotStatus(lotId, resolvedItemId, selected?.lotNo ?? null);
  const itemType = useItemType(resolvedItemId);
  /* 특채는 보류를 고르지 않는다 — 적용이 보류를 이미 닫았다(#207). */
  const holds = useOpenHolds(concession ? null : lotId);

  const [draft, setDraft] = useState<ReinstatementDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [confirming, setConfirming] = useState(false);
  const toast = useToast();
  const selectedWarehouse = lookups.data?.warehouses.find(
    (warehouse) => String(warehouse.warehouseId) === draft.toWarehouseId,
  );
  /*
   * 도착 위치는 서버 규칙(P-153)을 따른다 — 재고를 둘 수 있는 위치(활성 · 적치 대기 아님 · 켜진 하위 없음)가
   * 하나면 서버가 그 위치로 넣고, 둘 이상이면 사람이 고르고, 없으면 그 창고로는 넣을 수 없다.
   * 그래서 창고를 고르면 위치를 먼저 읽고, 수를 알기 전에는 확정을 막는다.
   */
  const locations = useLocations(selectedWarehouse?.warehouseId ?? null);
  /* 출발 위치 — 서버는 그 LOT 의 보류 재고(불량창고 잔액)에서 꺼낸다. 위치 이름을 붙이려고 그 창고의 위치를 읽는다. */
  const sourceLocations = useLocations(lotStatus.data?.warehouseId ?? null);
  const stockableLocations = (locations.data ?? []).filter(isStockableLocation);
  const stockableLocationCount =
    selectedWarehouse === undefined || locations.data === undefined
      ? null
      : stockableLocations.length;
  const locationRequired = stockableLocationCount !== null && stockableLocationCount >= 2;
  const locationsLoading = selectedWarehouse !== undefined && locations.isPending;
  const noStockableLocationError =
    stockableLocationCount === 0 ? t.form.noStockableLocation : undefined;
  /*
   * 넣을 수 있는 수량은 보유와 판정 잔량 중 작은 쪽 — 서버는 판정 수량을 넘는 재등록을 400 으로 막는다
   * (assertWithinDecision). 보유만 보면 기본값(보유 전부)이 판정보다 커 확정이 늘 실패한다.
   */
  const remainingQty = selected === null ? null : remainingDecisionQty(selected);
  const onHandQty = lotStatus.data?.onHandQty ?? null;
  const maxQty =
    onHandQty === null
      ? remainingQty
      : remainingQty === null
        ? onHandQty
        : Math.min(onHandQty, remainingQty);
  const onlyHold = holds.data?.length === 1 ? holds.data[0] : undefined;
  const relatedReadError =
    lookups.isError ||
    decision.isError ||
    nonconformance.isError ||
    lot.isError ||
    lotStatus.isError ||
    holds.isError ||
    itemType.isError ||
    locations.isError;

  useEffect(() => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setConfirming(false);
  }, [decisionId]);
  useEffect(() => {
    if (onlyHold !== undefined) {
      setDraft((current) =>
        current.lotHoldId === '' ? { ...current, lotHoldId: String(onlyHold.lotHoldId) } : current,
      );
    }
  }, [onlyHold]);
  /*
   * 보유 수량을 읽은 «뒤»에 채운다 — 판정 수량으로 먼저 채우면 일부 특채(판정 수량 = 나눈 뒤 남은 수량 전체)에서
   * 보유보다 큰 값이 남는다(#207). 채우는 값은 보유와 판정 잔량 중 작은 쪽(maxQty)이다.
   */
  const heldQty = lotStatus.data === undefined ? null : maxQty;
  useEffect(() => {
    if (heldQty !== null && draft.qty === '')
      setDraft((current) => ({ ...current, qty: String(heldQty) }));
  }, [draft.qty, heldQty]);

  const reinstate = useReinstate((result) => {
    setConfirming(false);
    setDraft(EMPTY_DRAFT);
    setErrors({});
    toast.show({ variant: 'success', description: t.success(result.reinstatedQty) });
    onDone();
  });

  useEffect(() => {
    const error = reinstate.error;
    if (error === null) return;
    if (error.kind === 'conflict' || (error.kind === 'http' && error.status === 409)) {
      void decision.refetch();
      void lotStatus.refetch();
      void holds.refetch();
    }
  }, [reinstate.error]);

  const requestConfirm = (): void => {
    const nextErrors = validateDraft({
      draft,
      maxQty,
      stockableLocationCount,
      releaseReasonsReady: (lookups.data?.releaseReasons.length ?? 0) > 0,
      concession,
      text: t.form,
    });
    setErrors(nextErrors);
    if (!hasErrors(nextErrors)) setConfirming(true);
  };

  const confirm = (): void => {
    if (
      selected === null ||
      lotId === null ||
      lotStatus.data === null ||
      lotStatus.data === undefined
    )
      return;
    reinstate.write(
      toCreateBody({
        draft,
        dispositionDecisionId: selected.dispositionDecisionId,
        lotId,
        versionNo: lotStatus.data.versionNo,
        uomId: lotStatus.data.uomId ?? selected.uomId,
        concession,
        now: new Date(),
      }),
    );
  };

  const close = (): void => {
    if (reinstate.isSaving) return;
    reinstate.reset();
    onClose();
  };

  const uom =
    lookups.data?.uoms.find(
      (option) => option.value === String(lotStatus.data?.uomId ?? selected?.uomId),
    )?.label ?? '';
  const currentWarehouse = lookups.data?.warehouses.find(
    (warehouse) => warehouse.warehouseId === lotStatus.data?.warehouseId,
  );
  /*
   * 대상 창고는 품목유형에 맞는 창고만(omf-all-around#375 · 명세 3장) — 원자재 · 부자재는 자재창고, 제품은 제품창고,
   * 상품 · 반제품은 불량창고만 아니면 어디든. 특채도 같은 규칙이다(종전에는 특채면 어디든, 아니면 제품창고뿐이라
   * 자재 LOT 에 제품창고만 보였다). 서버도 저장할 때 같은 규칙으로 확인한다.
   */
  const wantedType = itemType.data === undefined ? undefined : expectedWarehouseType(itemType.data);
  /*
   * 이동 위치는 해제할 보류가 있을 때만 내놓는다(사용자 지시 2026-12-02) — 보류가 없으면 재등록을 확정할 수 없다.
   * 특채는 보류를 고르지 않으므로(#207) 이 조건을 두지 않는다.
   */
  const noReleasableHold = !concession && holds.isSuccess && (holds.data ?? []).length === 0;
  const targetWarehouses =
    wantedType === undefined || noReleasableHold
      ? []
      : (lookups.data?.warehouses ?? [])
          .filter(
            (warehouse) =>
              warehouse.isActive &&
              !warehouse.isDefect &&
              (wantedType === null || warehouse.warehouseTypeCode === wantedType),
          )
          .map((warehouse) => ({
            value: String(warehouse.warehouseId),
            label: warehouseLabel(warehouse.warehouseCode, warehouse.warehouseName),
          }));
  const noTargetWarehouse =
    wantedType !== undefined &&
    lookups.data !== undefined &&
    !noReleasableHold &&
    targetWarehouses.length === 0;
  const locationOptions = stockableLocations.map((location) => ({
    value: String(location.locationId),
    label: locationOptionLabel(location),
  }));
  const sourceLocation = sourceLocations.data?.find(
    (location) => location.locationId === lotStatus.data?.locationId,
  );
  const sourceText =
    currentWarehouse === undefined
      ? t.values.empty
      : [
          warehouseLabel(currentWarehouse.warehouseCode, currentWarehouse.warehouseName),
          ...(sourceLocation === undefined ? [] : [locationOptionLabel(sourceLocation)]),
        ].join(' · ');
  const holdOptions = (holds.data ?? []).map((hold) => ({
    value: String(hold.lotHoldId),
    label: `${hold.reasonCode} · ${formatDateTime(hold.heldAt)}`,
  }));
  const days = remainingDays(lot.data?.lot.expiryDate ?? null, new Date());
  const targetName =
    selectedWarehouse === undefined ? t.fields.targetWarehouse : selectedWarehouse.warehouseName;

  const stockTarget =
    wantedType === undefined || wantedType === null ? targetName : t.warning.targetType[wantedType];

  // 위치가 하나뿐이면 본문에 싣지 않아도 서버가 그 위치로 넣으므로, 확인 창에는 그 위치를 보여 준다.
  const toLocation =
    stockableLocationCount === 1
      ? stockableLocations[0]
      : stockableLocations.find((location) => String(location.locationId) === draft.toLocationId);
  const summary: ReinstatementSummary = {
    lotNo: selected?.lotNo ?? t.values.empty,
    qty: Number(draft.qty),
    uom,
    fromWarehouse:
      currentWarehouse === undefined
        ? t.values.empty
        : warehouseLabel(currentWarehouse.warehouseCode, currentWarehouse.warehouseName),
    toWarehouse:
      selectedWarehouse === undefined
        ? t.values.empty
        : warehouseLabel(selectedWarehouse.warehouseCode, selectedWarehouse.warehouseName),
    toLocation: toLocation === undefined ? null : locationOptionLabel(toLocation),
  };

  const body =
    decision.isPending && decisionId !== null ? (
      <div role="status" aria-label={t.empty.selectionLoading}>
        <SkeletonText lines={5} />
      </div>
    ) : selected === null ? (
      <AlertBanner variant="error">{t.empty.selectionLoadError}</AlertBanner>
    ) : (
      <>
        {relatedReadError && <AlertBanner variant="error">{t.empty.relatedLoadError}</AlertBanner>}
        <div className="form-grid stock-reinstatement-form">
          <div className="field-cell">
            <TextField label={t.fields.sourceLocation} value={sourceText} readOnly fullWidth />
          </div>
          <SelectField
            label={t.fields.targetWarehouse}
            placeholder={t.form.placeholders.targetWarehouse}
            required
            value={draft.toWarehouseId}
            options={targetWarehouses}
            error={
              errors.toWarehouseId ??
              reinstate.fieldErrors.toWarehouseId ??
              noStockableLocationError ??
              (noTargetWarehouse ? t.form.noTargetWarehouse : undefined)
            }
            onChange={(value) => {
              setDraft((current) => ({ ...current, toWarehouseId: value, toLocationId: '' }));
              setErrors((current) => ({
                ...current,
                toWarehouseId: undefined,
                toLocationId: undefined,
              }));
              reinstate.reset();
            }}
          />
          {/* 재고를 둘 위치가 둘 이상일 때만 묻는다 — 하나면 서버가 그 위치로 넣는다. */}
          {locationRequired && (
            <SelectField
              label={t.fields.targetLocation}
              placeholder={t.form.placeholders.targetLocation}
              required
              value={draft.toLocationId}
              options={locationOptions}
              error={errors.toLocationId ?? reinstate.fieldErrors.toLocationId}
              onChange={(value) => setDraft((current) => ({ ...current, toLocationId: value }))}
            />
          )}
          {!concession && (
            <SelectField
              label={t.fields.hold}
              required
              value={draft.lotHoldId}
              options={holdOptions}
              placeholder={t.form.placeholders.hold}
              error={errors.lotHoldId ?? reinstate.fieldErrors.lotHoldId}
              onChange={(value) => setDraft((current) => ({ ...current, lotHoldId: value }))}
            />
          )}
          <div className="field-cell">
            <TextField
              label={t.fields.qty}
              required
              type="number"
              min={1}
              max={maxQty ?? undefined}
              value={draft.qty}
              placeholder={t.form.placeholders.qty}
              error={errors.qty ?? reinstate.fieldErrors.qty}
              fullWidth
              onChange={(event) => setDraft((current) => ({ ...current, qty: event.target.value }))}
            />
          </div>
          {!concession && (
            <SelectField
              label={t.fields.releaseReason}
              required
              value={draft.releaseReasonCode}
              options={lookups.data?.releaseReasons ?? []}
              placeholder={t.form.placeholders.releaseReason}
              note={lookups.isPending ? t.form.releaseReasonUnavailable : undefined}
              error={errors.releaseReasonCode ?? reinstate.fieldErrors.releaseReasonCode}
              onChange={(value) =>
                setDraft((current) => ({ ...current, releaseReasonCode: value }))
              }
            />
          )}
          <SelectField
            label={t.fields.reason}
            value={draft.reasonCode}
            options={lookups.data?.reinstatementReasons ?? []}
            placeholder={t.form.placeholders.reason}
            onChange={(value) => setDraft((current) => ({ ...current, reasonCode: value }))}
          />
          <div className="field-cell stock-reinstatement-remarks">
            <TextField
              label={t.fields.remarks}
              value={draft.remarks}
              placeholder={t.form.placeholders.remarks}
              fullWidth
              onChange={(event) =>
                setDraft((current) => ({ ...current, remarks: event.target.value }))
              }
            />
          </div>
        </div>
        {concession && <p className="field-note">{t.values.concessionNote}</p>}
        {days !== null && days < 180 && (
          <AlertBanner variant="warning">{t.warning.shelfLife(days)}</AlertBanner>
        )}
        {/*
         * 확정하면 바뀌는 것은 주의 줄로 — 다른 팝업의 주의 안내 줄과 같은 모양(관리웹 팝업 모양 통일 omf-all-around#378 ·
         * 보류 해제 창과 같다). 큰 주의 상자를 두지 않는다.
         */}
        <p
          className="iqc-inspection-action-note users-roles-dialog-note stock-reinstatement-caution"
          data-tone="warning"
          role="note"
          aria-label={concession ? t.warning.concessionTitle : t.warning.title}
        >
          <Icon name="warning" size={16} aria-hidden />
          <span>
            <strong>{concession ? t.warning.concessionTitle : t.warning.title}</strong>
            <span className="stock-reinstatement-caution-line">
              {concession
                ? t.warning.concessionStock(Number(draft.qty) || 0)
                : t.warning.stock(stockTarget, Number(draft.qty) || 0, uom)}
            </span>
            <span className="stock-reinstatement-caution-line">{t.warning.noUndo}</span>
          </span>
        </p>
      </>
    );

  return (
    <>
      <Dialog
        className="dialog-icon-edit"
        size="lg"
        open={decisionId !== null && !confirming}
        onClose={close}
        title={
          <span className="info-label">
            {t.panes.form}
            <InfoTip text={t.scopeNotice} />
          </span>
        }
        closeOnBackdropClick={false}
        footer={
          <>
            <Button variant="outlined" disabled={reinstate.isSaving} onClick={close}>
              {t.actions.close}
            </Button>
            <Button
              disabled={
                selected === null ||
                lotStatus.data === null ||
                lotStatus.data === undefined ||
                relatedReadError ||
                locationsLoading ||
                noTargetWarehouse ||
                reinstate.isSaving
              }
              onClick={requestConfirm}
            >
              {t.actions.confirm}
            </Button>
          </>
        }
      >
        {body}
      </Dialog>
      <ConfirmDialog
        open={decisionId !== null && confirming}
        summary={summary}
        lotLabel={lotLabel}
        isSaving={reinstate.isSaving}
        error={<ReinstatementErrorBanner error={reinstate.error} />}
        onConfirm={confirm}
        onClose={() => {
          if (!reinstate.isSaving) setConfirming(false);
        }}
      />
    </>
  );
};
