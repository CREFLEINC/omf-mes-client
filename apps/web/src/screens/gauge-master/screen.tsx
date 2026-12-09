import { AlertBanner, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import type { LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { toApiError } from '../../patterns/request';
import {
  CODE_GROUPS,
  defaultGaugeFilters,
  ensureOption,
  selectableOptions,
  toCodeLabels,
} from './code-options';
import {
  deactivateAvailability,
  disposeAvailability,
  editAvailability,
  recordAvailability,
} from './asset-actions';
import { CalibrationHistoryPane } from './calibration-history-pane';
import {
  CALIBRATION_HISTORY_TYPE,
  type CalibrationRecordDraft,
  FAIL_RESULT_CODE,
  type RecordErrors,
  addCycle,
  emptyRecordDraft,
  toRecordBody,
  validateRecord,
} from './calibration-record';
import { CalibrationRecordDialog } from './calibration-record-dialog';
import { GaugeDetailPane } from './gauge-detail-pane';
import { GaugeFormDialog } from './gauge-form-dialog';
import { useGaugeListPane } from './gauge-list-pane';
import { GAUGE_FORM_FIELDS, hasRequiredValues, validateGauge } from './gauge-validation';
import { LoadErrorBanner } from './load-error-banner';
import { RetireConfirmDialog } from './retire-confirm-dialog';
import {
  carriedFrom,
  emptyCarriedValues,
  emptyFormValues,
  formValuesFrom,
  toGaugeCreate,
  toGaugeUpdate,
} from './mappers';
import {
  CALIBRATION_PAGE_SIZE,
  gaugeDetailPath,
  gaugeKeys,
  isTruncated,
  useCalibrationHistory,
  useCodeValues,
  useGaugeDetail,
  useGaugeList,
  usePlantLookup,
  useUomLookup,
} from './queries';
import { todayIso } from './today';
import type { CarriedGaugeValues, Equipment, GaugeFilters, GaugeFormValues } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.gaugeMaster;

const NO_ITEMS: never[] = [];

type CalibrationCreate = components['schemas']['CalibrationCreate'];
type Calibration = components['schemas']['Calibration'];

/** 기록 창이 칸 아래에 붙일 수 있는 서버 오류 — 나머지는 창 위 배너로 */
const RECORD_FIELDS = [
  'performedOn',
  'historyTypeCode',
  'resultCode',
  'nextDueOn',
  'agencyName',
  'certificateNo',
  'remarks',
] as const;

/**
 * 검교정 기록 쓰기(2026-12-09 안 B). 이력은 되돌릴 수 없는 쓰기라 멱등 키는 `until-applied` —
 * 끊긴 뒤 다시 눌러도 같은 이력이 두 줄 남지 않는다(W-05-10 과 같다). 계약이 `If-Match` 를 받지 않아 잠금은 없다.
 */
const useRecordWrite = (onDone: (saved: Calibration) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<CalibrationCreate, Calibration>({
    request: (body, headers) =>
      client.POST('/maintenance/calibrations', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    /* 마스터의 최종 · 차기 날짜가 바뀌므로 목록 · 상세도 다시 읽는다. */
    invalidateKeys: [gaugeKeys.all, ['calibrations']],
    knownFields: RECORD_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: onDone,
  });
};

export interface GaugeMasterScreenProps {
  /**
   * 오늘. **인자로 받는다** — 화면이 시각을 직접 읽으면 검교정 판정이 실행 시각에 흔들려
   * 시험이 날짜마다 다른 답을 낸다. 화면을 여는 자리에서는 기본값이 곧 오늘이다.
   */
  today?: string;
}

/**
 * 창이 무엇을 다루는지. 닫혀 있으면 `null`.
 *
 * ⭐ **「수정인데 대상이 없다」를 타입으로 없앤다.** 한 모양으로 두면 그 있을 수 없는 상태를
 * 부르는 자리마다 `?? 0` 같은 **닿지 않는 기본값**으로 막게 되고, 그 값은 틀려도 아무도 모른다.
 */
type DialogState = { mode: 'create' } | { mode: 'edit'; equipmentId: number };

/**
 * 되돌릴 수 없는 자산 조작 하나(사용 중지·폐기)의 쓰기.
 *
 * ⛔ **멱등 키 수명은 기본값(`per-attempt`)이 맞다** — 되돌릴 수 없는 쓰기인데도 그렇다.
 * 부품이 「**본문이 빈 액션**에 `until-applied` 를 쓰지 말라」고 정했다: 보낼 값이 없으면
 * 「값이 바뀌면 새 키」가 성립하지 않아, 다른 화면에서 원인을 고치고 돌아와 다시 눌러도
 * 같은 키가 나가 **영영 성공할 수 없다.**
 */
const useRetireWrite = (
  action: 'deactivate' | 'dispose',
  equipmentId: number | null,
  onDone: () => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, Equipment>({
    request: (_variables, headers) => {
      const params = {
        path: { equipmentId: equipmentId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return action === 'deactivate'
        ? client.POST('/mdm/equipments/{equipmentId}:deactivate', { params })
        : client.POST('/mdm/equipments/{equipmentId}:dispose', { params });
    },
    /* 잠금 토큰은 상세 경로에 보관돼 있다 — 요청 경로(`...:dispose`)로 꺼내면 늘 비어 있다. */
    etagPath: equipmentId === null ? null : gaugeDetailPath(equipmentId),
    invalidateKeys: [gaugeKeys.all],
    // 대응하는 입력칸이 없다 — 필드 오류도 전부 배너로 올린다.
    knownFields: [],
    onSuccess: onDone,
  });
};

/**
 * W-05-11 계측기 마스터 관리.
 *
 * ⭐ **계측기 전용 경로가 없다** — 설비 목록을 `equipmentTypeCode` 로 거른다(스펙 §3-2).
 * ⭐ **「만료」는 저장된 값이 아니다** — 차기 예정일과 오늘을 견줘 화면이 판정한다(§5-2).
 * ⭐ **검교정 주기와 정밀도를 이 화면이 정한다** — 형제 화면(W-05-12)은 읽기만 한다(B-13).
 */
export const GaugeMasterScreen = ({ today = todayIso() }: GaugeMasterScreenProps = {}) => {
  const { client } = useApiClient();
  const toast = useToast();
  const [requestedFilters, setFilters] = useState<GaugeFilters>(defaultGaugeFilters);
  /*
   * 공장은 사용자 데이터 범위(위 줄에서 고른 사업부의 공장)로 정해진다 — 툴 마스터와 같다(#369 사용자 지시).
   * 고를 공장이 하나뿐이면 조회 칸 · 등록 칸을 두지 않고 그 공장으로 조회 · 등록한다.
   */
  const plant = useMasterDataPlant(requestedFilters.plantId);
  const filters = { ...requestedFilters, plantId: plant.picked };
  const plantFixed = plant.options !== null && plant.options.length === 0;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  /** 목록에서 고른 계측기 — 오른쪽 상세에 선다(#369). 수정 창과 따로 간다. */
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /* 사업부를 바꿔 조회 공장이 달라지면 다른 공장에서 고른 계측기를 푼다. */
  useOnMasterDataPlantChange(plant, () => setSelectedId(null));
  const [values, setValues] = useState<GaugeFormValues>(() => emptyFormValues(''));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  /** 검교정 기록 창 — 열려 있으면 그 초안, 닫혀 있으면 `null` */
  const [record, setRecord] = useState<CalibrationRecordDraft | null>(null);
  const [recordErrors, setRecordErrors] = useState<RecordErrors>({});
  /** 확인 창이 떠 있는가. 두 조작이 같은 창을 쓰되 말은 각자 갖는다 */
  const [retiring, setRetiring] = useState<'deactivate' | 'dispose' | null>(null);

  const plants = usePlantLookup();
  const uoms = useUomLookup();
  const statusValues = useCodeValues(CODE_GROUPS.equipmentStatus);
  /* ⭐ 값을 지어내지 않는다 — 설계가 확정한 목록을 서버에서 받아 그대로 쓴다. */
  const typeValues = useCodeValues(CODE_GROUPS.instrumentType);
  /*
   * ⭐ **이 그룹의 값 전부가 「계측기 계열」의 정의다** — 목록 조건이 이것을 통째로 싣는다.
   * 코드에 값을 박지 않으므로 고객이 유형을 늘려도 이 화면은 손대지 않는다.
   */
  const instrumentTypeCodes = useMemo(
    () => (typeValues.data ?? NO_ITEMS).map((value) => value.code),
    [typeValues.data],
  );

  const gauges = useGaugeList(
    { ...filters, plantId: plant.plantId },
    instrumentTypeCodes,
    typeValues.data !== undefined && !plant.isChecking,
  );
  const cycleValues = useCodeValues(CODE_GROUPS.cycleType);
  const historyTypeValues = useCodeValues(CODE_GROUPS.calibrationHistoryType);
  const resultValues = useCodeValues(CODE_GROUPS.calibrationResult);
  const historyTypeOptions = toCodeLabels(historyTypeValues.data ?? NO_ITEMS);
  const resultOptions = toCodeLabels(resultValues.data ?? NO_ITEMS);

  /* 창을 열 때만 상세를 조회한다 — 목록 응답에는 잠금 토큰도 코드 편집 가부도 없다. */
  const editingId = dialog?.mode === 'edit' ? dialog.equipmentId : null;
  const detail = useGaugeDetail(editingId);
  /* 고른 계측기의 상세 · 이력 — 오른쪽 상세 상자 몫. 같은 계측기면 수정 창과 조회를 나눠 쓴다. */
  const selectedDetail = useGaugeDetail(selectedId);
  const selectedHistory = useCalibrationHistory(selectedId);

  const items = gauges.data?.items ?? NO_ITEMS;
  const listTruncated = gauges.data !== undefined && isTruncated(gauges.data.page, items.length);

  const plantSource: LookupSource = {
    entries: plants.plants,
    isError: plants.isError,
    isLoading: plants.isLoading,
  };
  const uomSource: LookupSource = {
    entries: uoms.uoms,
    isError: uoms.isError,
    isLoading: uoms.isLoading,
  };
  /* 등록 창의 공장 선택지 — 범위 공장이 여럿이면 그것만, 범위를 모르면 전체. */
  const plantOptions = plant.options ?? selectableOptions(plantSource, values.plantId);
  const uomOptions = selectableOptions(uomSource, values.precisionUomId);
  const statusOptions = toCodeLabels(statusValues.data ?? NO_ITEMS);
  /*
   * ⭐ 지금 걸려 있는 주기 단위가 코드 목록에 없어도 **칸이 비어 보이면 안 된다.**
   * 공장·단위는 `selectableOptions` 가 같은 일을 한다 — 세 선택칸의 규율을 맞춘다.
   */
  /* 지금 걸려 있는 유형이 목록에 없어도 칸이 비어 보이면 안 된다 — 주기 단위와 같은 규율. */
  const typeOptions = ensureOption(
    toCodeLabels(typeValues.data ?? NO_ITEMS),
    values.equipmentTypeCode,
  );
  const typeOptionsNote = typeValues.isError ? t.optionsLoadFailed : undefined;

  const cycleOptions = ensureOption(
    toCodeLabels(cycleValues.data ?? NO_ITEMS),
    values.calibrationCycleTypeCode,
  );

  /*
   * 둘은 함께 서지 않는다 — 조회가 실패하면 받아 온 목록 자체가 없어 잘림 판정이 거짓이다.
   * 그래서 여기 순서는 우열이 아니라 서술 순서일 뿐이다(뮤테이션 M19 — 순서를 바꿔도 같은 화면).
   */
  const lookupNote = (lookup: { isError: boolean; truncated: boolean }): string | undefined =>
    lookup.isError ? t.optionsLoadFailed : lookup.truncated ? t.optionsTruncated : undefined;

  const optionsNote = lookupNote(plants) ?? lookupNote(uoms);

  /**
   * 이 화면이 소유하지 않는 값. 보이지 않게 고치지 않되 **그대로 되돌려 보낸다**(B-13).
   *
   * ⭐ **목록 행이 아니라 상세에서 뜬다.** 목록은 캐시라 낡을 수 있고, 낡은 소속을 되돌려
   * 보내면 그 사이 설비 마스터가 정한 값을 **덮어쓴다** — 잠금 토큰은 상세에서 온 최신이라
   * 충돌로도 걸리지 않는다.
   */
  const carried: CarriedGaugeValues =
    detail.data === undefined ? emptyCarriedValues() : carriedFrom(detail.data.equipment);

  const isCreate = dialog?.mode === 'create';

  /** 고른 단위가 허용하는 소수 자릿수. 고르지 않았으면 판정하지 않는다. */
  const decimalScale =
    uoms.uoms.find((uom) => uom.value === values.precisionUomId)?.decimalScale ?? null;

  const write = useMasterWrite<GaugeFormValues, Equipment>({
    request: (formValues, headers) =>
      isCreate
        ? // 등록에는 낙관적 잠금이 없다 — 계약이 If-Match를 요구하지 않는다.
          client.POST('/mdm/equipments', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toGaugeCreate(formValues, carried),
          })
        : client.PUT('/mdm/equipments/{equipmentId}', {
            params: {
              path: { equipmentId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toGaugeUpdate(
              formValues,
              carried,
              detail.data?.editability.codeEditable ?? false,
            ),
          }),
    /* 잠금 토큰은 상세 경로에 보관돼 있다. 등록에는 낙관적 잠금이 없다. */
    etagPath: editingId === null ? null : gaugeDetailPath(editingId),
    invalidateKeys: [gaugeKeys.all],
    knownFields: GAUGE_FORM_FIELDS,
    onSuccess: () => {
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  /* 사용 중지 · 폐기는 상세 상자에서 고른 계측기에 건다(#369 사용자 지시 — 수정 창에서 옮겼다). */
  const deactivateWrite = useRetireWrite('deactivate', selectedId, () => {
    /* 상세는 남겨 둔다 — 중지된 계측기도 상세에서 바뀐 상태를 확인한다. */
    void selectedDetail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const disposeWrite = useRetireWrite('dispose', selectedId, () => {
    /* 폐기된 계측기는 기본 목록(운용 중)에서 빠진다 — 고르기도 푼다. */
    setRetiring(null);
    setSelectedId(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  /**
   * **끝난 쓰기만 거둔다.** 나가는 중인 요청을 `reset()` 으로 끊으면 그 요청의 되먹임
   * (성공 뒤 창 닫기, 실패 뒤 오류 표시)이 통째로 사라져, 화면은 아무 일도 없었다고 믿고
   * 서버는 이미 처리한 상태가 된다(client#96 · 조회 도구가 관찰자를 떼면 `onSuccess` 가
   * 영영 오지 않는다).
   *
   * ⚠ **jsdom 에서는 이 가드에 닿는 길이 없다** — 쓰기가 나가는 동안 「취소」와 확인 창의
   * 버튼이 모두 잠기고, 스크림은 막혀 있으며, 목록은 창 뒤에 있다. 그래서 뮤테이션으로 죽지
   * 않는다(P13 · 사용 중지·폐기를 더한 뒤에도 그대로 · S8).
   *
   * **브라우저에서는 Escape 로 닿는다** — native `<dialog>` 의 `cancel` 이 닫기로 이어지고
   * 그것은 잠글 수 없다(브라우저 확인 ② 7항). 즉 실제로는 닿는 길이 있고 jsdom 이 그 사건을
   * 만들지 못하는 것이다. 형제 화면과 같은 모양으로 남겨 둔다.
   */
  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  /** 편집 중이던 것을 통째로 거둔다 — 인라인 오류와 저장 실패 배너. */
  const resetEditing = (): void => {
    resetIfIdle(write);
    resetIfIdle(deactivateWrite);
    resetIfIdle(disposeWrite);
  };

  const openCreate = (): void => {
    resetEditing();
    setLocalErrors({});
    setValues(emptyFormValues(plant.plantId));
    setDialog({ mode: 'create' });
  };

  const openEdit = (gauge: Equipment): void => {
    resetEditing();
    setLocalErrors({});
    setValues(formValuesFrom(gauge));
    setDialog({ mode: 'edit', equipmentId: gauge.equipmentId });
  };

  const closeDialog = (): void => {
    resetEditing();
    setDialog(null);
  };

  const changeValues = (patch: Partial<GaugeFormValues>): void => {
    setValues((current) => ({ ...current, ...patch }));

    /* 고치는 순간 그 칸의 오류는 낡은 말이 된다 — 서버가 준 것도 함께 거둔다. */
    for (const field of Object.keys(patch)) {
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
      write.clearFieldError(field);
    }
  };

  const save = (): void => {
    const errors = validateGauge(values, { isCreate, decimalScale });
    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const listPane = useGaugeListPane({
    items,
    /* 유형 목록을 기다리는 동안도 「불러오는 중」이다 — 조건이 그것을 기다린다. */
    isLoading: gauges.isLoading || typeValues.isPending,
    appliedFilters: filters,
    onApplyFilters: setFilters,
    plantOptions: selectableOptions(plantSource, filters.plantId),
    plant,
    today,
    typeOptions,
    typeOptionsNote,
    isTruncated: listTruncated,
    selectedId,
    onSelect: setSelectedId,
    /*
     * ⛔ **유형 목록을 못 받으면 «목록도» 못 낸다.** 그것이 조회 조건이라 없으면 조건
     * 없이 나가고, 그러면 계측기가 아닌 설비가 이 화면에 선다. 조회를 열지 않는 대신
     * **왜 못 여는지 말하고 다시 시도할 자리를 준다**(G-2 · G-23) — 말하지 않으면
     * 스켈레톤이 영영 돌아 사용자가 기다리기만 한다.
     */
    loadError: typeValues.isError ? (
      <LoadErrorBanner
        error={toApiError(typeValues.error)}
        onRetry={() => void typeValues.refetch()}
      />
    ) : gauges.isError ? (
      <LoadErrorBanner error={toApiError(gauges.error)} onRetry={() => void gauges.refetch()} />
    ) : null,
  });

  const gauge = selectedDetail.data?.equipment ?? null;
  const deactivate = deactivateAvailability(gauge);
  const dispose = disposeAvailability(gauge, statusOptions);
  const retireWriteInFlight = retiring === 'dispose' ? disposeWrite : deactivateWrite;

  const recordWrite = useRecordWrite((saved) => {
    setRecord(null);
    toast.show(
      saved.resultCode === FAIL_RESULT_CODE
        ? { variant: 'warning', description: t.record.savedFail }
        : { variant: 'success', description: t.record.saved },
    );
  });

  /* 교정이면 차기 예정일을 검교정일 + 주기로 미리 채운다 — 사용자가 고칠 수 있다. */
  const dueFrom = (performedOn: string): string =>
    addCycle(performedOn, gauge?.calibrationCycleInterval, gauge?.calibrationCycleTypeCode);

  const openRecord = (): void => {
    resetIfIdle(recordWrite);
    setRecordErrors({});
    const draft = emptyRecordDraft(today);
    setRecord({ ...draft, nextDueOn: dueFrom(draft.performedOn) });
  };

  const changeRecord = (patch: Partial<CalibrationRecordDraft>): void => {
    setRecord((current) => {
      if (current === null) return current;
      const next = { ...current, ...patch };
      /* 검교정일을 바꾸면 차기 예정일을 다시 셈한다 — 손으로 고친 뒤라도 날짜가 바뀌면 새로 맞춘다. */
      if (patch.performedOn !== undefined && next.historyTypeCode === CALIBRATION_HISTORY_TYPE) {
        next.nextDueOn = dueFrom(patch.performedOn);
      }
      return next;
    });
    for (const field of Object.keys(patch)) {
      setRecordErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field as keyof RecordErrors];
        return next;
      });
      recordWrite.clearFieldError(field);
    }
  };

  const saveRecord = (): void => {
    if (record === null || gauge === null) return;
    const errors = validateRecord(record);
    setRecordErrors(errors);
    if (Object.keys(errors).length > 0) return;
    recordWrite.write(toRecordBody(gauge.equipmentId, record));
  };

  const codeLockReason =
    dialog?.mode === 'edit' && detail.data !== undefined
      ? codeLockMessage(detail.data.editability)
      : null;

  return (
    <div className="screen">
      {/* 화면 제목 줄은 두지 않는다 — 조회 조건 · 목록 · 상세 통일 배치(공지 · 생산라인 관리와 같다 · #350). */}
      {optionsNote !== undefined && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{optionsNote}</AlertBanner>
        </div>
      )}

      {listTruncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">
            {t.listTruncated(items.length, gauges.data?.page.total ?? items.length)}
          </AlertBanner>
        </div>
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:gauge-master"
        /* 목록 열이 일곱이라 목록 몫을 넓게 — 「관리」 칸까지 한눈에 보이게(#369). */
        initialRatio={0.6}
        filter={{ label: messages.common.paneList.filter, content: listPane.filter }}
        list={{
          label: t.paneTitle,
          title: t.paneTitle,
          /*
           * 건수는 서버가 센 전체 — 화면이 거르는 라벨(미사용 · 검교정 밀림)이 걸리면 보이는 줄 수다.
           * 실패일 때는 셀 수 없으니 세우지 않는다.
           */
          count: gauges.isError ? undefined : (listPane.visibleCount ?? gauges.data?.page.total),
          /* 등록은 목록 제목 줄 「+ 계측기」(사용자 결정 2026-12-05). */
          add: <ListAddButton label={t.actions.addTarget} onClick={openCreate} />,
          content: listPane.list,
        }}
        detail={{
          label: t.detail.title,
          className: 'gauge-master-detail-pane',
          content: (
            <GaugeDetailPane
              hasSelection={selectedId !== null}
              gauge={selectedDetail.data?.equipment ?? null}
              isError={selectedDetail.isError}
              loadError={
                <LoadErrorBanner
                  error={toApiError(selectedDetail.error)}
                  onRetry={() => void selectedDetail.refetch()}
                />
              }
              today={today}
              typeOptions={typeOptions}
              cycleOptions={cycleOptions}
              uomSource={uomSource}
              edit={editAvailability(gauge)}
              onEdit={() => {
                if (gauge !== null) openEdit(gauge);
              }}
              deactivate={deactivate}
              dispose={dispose}
              isRetiring={deactivateWrite.isSaving || disposeWrite.isSaving}
              onDeactivate={() => {
                resetIfIdle(deactivateWrite);
                setRetiring('deactivate');
              }}
              onDispose={() => {
                resetIfIdle(disposeWrite);
                setRetiring('dispose');
              }}
              history={
                <CalibrationHistoryPane
                  items={selectedHistory.data?.items ?? NO_ITEMS}
                  totalCount={selectedHistory.data?.totalCount ?? null}
                  pageSize={CALIBRATION_PAGE_SIZE}
                  isLoading={selectedHistory.isLoading}
                  isError={selectedHistory.isError}
                  historyTypeOptions={historyTypeOptions}
                  resultOptions={resultOptions}
                  add={recordAvailability(gauge)}
                  onAdd={openRecord}
                />
              }
            />
          ),
        }}
      />

      {dialog !== null && (
        <GaugeFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          typeOptions={typeOptions}
          typeOptionsNote={typeOptionsNote}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          banner={
            /* ⭐ 「최신 불러오기」는 충돌에만 뜻이 있다 — 상세를 다시 읽어야 잠금 토큰이 새로 온다. */
            <SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />
          }
          codeLockReason={codeLockReason}
          plantOptions={plantOptions}
          plantFixed={plantFixed}
          cycleOptions={cycleOptions}
          uomOptions={uomOptions}
          optionsNote={optionsNote}
          isSaving={write.isSaving}
          canSave={hasRequiredValues(values, { isCreate })}
          onClose={closeDialog}
          onSave={save}
        />
      )}

      {record !== null && gauge !== null && (
        <CalibrationRecordDialog
          gaugeCode={gauge.equipmentCode}
          draft={record}
          errors={{ ...recordWrite.fieldErrors, ...recordErrors }}
          historyTypeOptions={ensureOption(historyTypeOptions, record.historyTypeCode)}
          resultOptions={resultOptions}
          banner={<SaveErrorBanner error={recordWrite.error} />}
          isSaving={recordWrite.isSaving}
          onChange={changeRecord}
          onClose={() => {
            resetIfIdle(recordWrite);
            setRecord(null);
          }}
          onSave={saveRecord}
        />
      )}

      {retiring !== null && gauge !== null && (
        <RetireConfirmDialog
          title={retiring === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle}
          iconClass={retiring === 'dispose' ? 'dialog-icon-delete' : 'dialog-icon-block'}
          target={{
            caption: retiring === 'dispose' ? t.retire.disposeCaption : t.retire.deactivateCaption,
            /* 무엇이 이름이고 무엇이 번호인지 밝힌다(#369 사용자 지시). */
            name: t.retire.targetName(gauge.equipmentName),
            meta: t.retire.targetCode(gauge.equipmentCode),
          }}
          question={retiring === 'dispose' ? t.retire.disposeQuestion : t.retire.deactivateQuestion}
          impactNote={retiring === 'dispose' ? t.retire.disposeImpact : t.retire.deactivateImpact}
          reversibilityNote={
            retiring === 'dispose'
              ? t.retire.disposeNotReversible
              : t.retire.deactivateNotReversibleHere
          }
          confirmLabel={
            retiring === 'dispose' ? t.retire.disposeConfirm : t.retire.deactivateConfirm
          }
          isSaving={retireWriteInFlight.isSaving}
          banner={
            <SaveErrorBanner
              error={retireWriteInFlight.error}
              onReload={() => void selectedDetail.refetch()}
            />
          }
          onClose={() => setRetiring(null)}
          onConfirm={() => retireWriteInFlight.write(undefined)}
        />
      )}
    </div>
  );
};
