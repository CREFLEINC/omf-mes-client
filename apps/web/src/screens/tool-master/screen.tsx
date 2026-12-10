import { AlertBanner, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import {
  deactivateAvailability,
  disposeAvailability,
  labelNote,
  referenceNote,
} from './asset-actions';
import {
  CODE_GROUPS,
  codeLabel,
  codeOptionsNote,
  defaultToolFilters,
  selectableOptions,
  toCodeLabels,
  toLookupEntries,
} from './code-options';
import type { BatchResult } from './import-result';
import { LoadErrorBanner } from './load-error-banner';
import { RetireConfirmDialog } from './retire-confirm-dialog';
import { emptyFormValues, formValuesFrom, toToolCreate, toToolUpdate } from './mappers';
import { ToolDetailEmpty, ToolDetailPane } from './tool-detail-pane';
import { ToolFormDialog } from './tool-form-dialog';
import { ToolImportDialog } from './tool-import-dialog';
import { useToolListPane } from './tool-list-pane';
import { TOOL_FORM_FIELDS, validateTool } from './tool-validation';
import './layout.css';
import {
  type ToolPaging,
  toolDetailPath,
  toolKeys,
  useCodeValues,
  usePlantLookup,
  useToolDetail,
  useToolList,
} from './queries';
import type { Mold, ToolFilters, ToolFormValues } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.toolMaster;
const hub = messages.common.inspectionHub;

/** 처음 쪽 크기 — 다른 목록 · 상세 화면과 같다. */
const FIRST_PAGING: ToolPaging = { page: 1, size: 20 };

/**
 * 샷 환산 화면이 미리보기용 툴 목록을 제 키로 들고 있다 — 툴 쓰기 뒤 함께 무효화한다(omf-all-around#388).
 * 소유: screens/shot-conversion/queries.ts `useToolLookup`
 */
const SHOT_CONVERSION_MOLDS_KEY = ['lookups', 'molds'] as const;
const TOOL_WRITE_KEYS = [toolKeys.all, SHOT_CONVERSION_MOLDS_KEY] as const;

const NO_ITEMS: never[] = [];

/**
 * 창이 무엇을 다루는지. 닫혀 있으면 `null`.
 *
 * ⭐ **「수정인데 대상이 없다」를 타입으로 없앤다.** 한 모양으로 두면 그 있을 수 없는 상태를
 * 부르는 자리마다 `?? 0` 같은 **닿지 않는 기본값**으로 막게 되고, 그 값은 틀려도 아무도 모른다.
 */
type DialogState = { mode: 'create' } | { mode: 'edit'; moldId: number };

/**
 * 엑셀 올리기 본문.
 *
 * ⚠ **생성된 타입이 `file: string` 이다** — openapi-typescript 가 `format: binary` 를 문자열로
 * 옮기기 때문이고, 실제로 보내야 하는 것은 `File` 이다. 계약이 틀린 것이 아니라 **옮기는
 * 도구의 한계**라 형 단언이 필요하고, 그 단언을 **여기 한 곳에 가둔다.**
 *
 * `FormData` 를 그대로 넘기면 계약 클라이언트가 직렬화하지 않고 `Content-Type` 도 붙이지
 * 않는다 — 경계 문자열은 브라우저가 정해야 한다.
 */
interface ToolImportInput {
  file: File;
  plantId: number;
}

const toImportBody = ({ file, plantId }: ToolImportInput): { file: string; plantId: number } => {
  const form = new FormData();

  form.append('file', file);
  form.append('plantId', String(plantId));

  return form as unknown as { file: string; plantId: number };
};

/**
 * 엑셀 올리기 쓰기.
 *
 * ⛔ **멱등 키 수명을 `until-applied` 로 두면 안 된다.** 그 수명은 「보낼 값이 바뀌면 새 키」로
 * 성립하는데, 부품이 값의 지문을 `JSON.stringify` 로 만들고 **`File` 은 그것으로 `{}` 가 된다** —
 * 다른 파일을 골라도 같은 지문이라 같은 키가 나가고, 서버는 앞 파일의 결과를 되돌려 준다.
 * 기본값(`per-attempt`)이 맞다.
 *
 * ⚠ 그 대신 **통째로 되돌리지 않는다는 사실을 창이 올리기 전에 말한다** — 실패한 뒤 다시
 * 올리는 것이 중복 등록이 될 수 있음을 사용자가 알고 눌러야 한다.
 */
const useToolImport = (onDone: (result: BatchResult) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<ToolImportInput, BatchResult>({
    request: (input, headers) =>
      client.POST('/mdm/molds:import', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toImportBody(input),
      }),
    /* 올리기에는 낙관적 잠금이 없다 — 계약이 If-Match 를 요구하지 않는다. */
    etagPath: null,
    invalidateKeys: TOOL_WRITE_KEYS,
    // 대응하는 입력칸이 없다 — 필드 오류도 전부 배너로 올린다.
    knownFields: [],
    onSuccess: onDone,
  });
};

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
  moldId: number | null,
  onDone: () => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, Mold>({
    request: (_variables, headers) => {
      const params = {
        path: { moldId: moldId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return action === 'deactivate'
        ? client.POST('/mdm/molds/{moldId}:deactivate', { params })
        : client.POST('/mdm/molds/{moldId}:dispose', { params });
    },
    /* 잠금 토큰은 상세 경로에 보관돼 있다 — 요청 경로(`...:dispose`)로 꺼내면 늘 비어 있다. */
    etagPath: moldId === null ? null : toolDetailPath(moldId),
    invalidateKeys: TOOL_WRITE_KEYS,
    // 대응하는 입력칸이 없다 — 필드 오류도 전부 배너로 올린다.
    knownFields: [],
    onSuccess: onDone,
  });
};

/**
 * W-05-13 툴/금형/지그 마스터 관리.
 *
 * ⭐ **테이블 이름은 금형이지만 담는 것은 모든 도구다** — `toolTypeCode` 가 가른다(스펙 §3).
 * ⭐ **예방보전 도래도 사용 가능 타수도 서버가 셈한다** — 축이 둘이고 타발수는 화면이 가진
 * 값이 아니다. 화면이 다시 세면 서버와 다른 답을 낸다.
 * ⛔ **누계 타발수는 이 화면이 고치지 않는다** — 더하는 것은 툴 사용실적 입력이고 되돌리는
 * 것은 툴 예방보전 실적 등록이다(공유계약 B-13).
 */
export const ToolMasterScreen = () => {
  const { client } = useApiClient();
  const toast = useToast();
  const [requestedFilters, setRequestedFilters] = useState<ToolFilters>(defaultToolFilters);
  /** 목록의 쪽 — 조건을 바꾸면 첫 쪽으로 돌아간다. */
  const [paging, setPaging] = useState<ToolPaging>(FIRST_PAGING);
  const plant = useMasterDataPlant(requestedFilters.plantId);
  const filters = { ...requestedFilters, plantId: plant.picked };
  const setFilters = (next: ToolFilters): void => {
    setRequestedFilters(next);
    setPaging((current) => ({ ...current, page: 1 }));
  };
  const [dialog, setDialog] = useState<DialogState | null>(null);
  /**
   * 목록에서 고른 줄(파랑) — 오른쪽 상세 구획이 이 툴을 보인다(입고 관리 짜임 · 사용자 지시 2026-12-11). 같은 줄을 다시
   * 누르면 푼다(#360). 수정 창은 상세 위 [수정]이 연다.
   */
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [values, setValues] = useState<ToolFormValues>(() => emptyFormValues(''));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  /** 확인 창이 떠 있는가. 두 조작이 같은 창을 쓰되 말은 각자 갖는다 */
  const [retiring, setRetiring] = useState<'deactivate' | 'dispose' | null>(null);
  /** 엑셀 올리기 창이 떠 있는가 */
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPlantId, setImportPlantId] = useState('');
  /** 서버가 돌려준 올리기 결과. 아직 안 올렸으면 `null` */
  const [importResult, setImportResult] = useState<BatchResult | null>(null);

  const tools = useToolList({ ...filters, plantId: plant.plantId }, paging, !plant.isChecking);
  const plants = usePlantLookup();
  const statusValues = useCodeValues(CODE_GROUPS.assetStatus);
  const typeValues = useCodeValues(CODE_GROUPS.toolType);

  /*
   * 고른 툴의 상세 — 오른쪽 구획이 그린다. 목록 응답에는 잠금 토큰도 코드 편집 가부도 라벨 회차도 없어 따로 받는다.
   * 수정 창 · 사용 중지 · 폐기도 이 상세(잠금 토큰)로 나간다.
   */
  const editingId = dialog?.mode === 'edit' ? dialog.moldId : null;
  const detail = useToolDetail(pickedId);

  const items = tools.data?.items ?? NO_ITEMS;
  const statusOptions = toCodeLabels(statusValues.data ?? NO_ITEMS);
  const plantSource: LookupSource = {
    entries: plants.plants,
    isError: plants.isError,
    isLoading: plants.isLoading,
  };
  /*
   * ⭐ 도구 유형은 **서버 공통코드가 정본**이다. 한 출처를 「고를 목록」과 「이름표」 양쪽에
   *   쓴다 — 고를 때는 사용 중인 것만, 읽을 때는 사용 중지된 코드까지 푼다.
   */
  const typeSource: LookupSource = {
    entries: toLookupEntries(typeValues.data ?? NO_ITEMS),
    isError: typeValues.isError,
    isLoading: typeValues.isPending,
  };
  const typeNote = codeOptionsNote(typeSource, t.typeOptionsEmpty, t.optionsLoadFailed);

  /*
   * 조회 실패와 잘림은 함께 서지 않는다 — 실패하면 받아 온 목록 자체가 없다.
   * 그래서 여기 순서는 우열이 아니라 서술 순서일 뿐이다.
   */
  const optionsNote = plants.isError
    ? t.optionsLoadFailed
    : plants.truncated
      ? t.optionsTruncated
      : undefined;

  const isCreate = dialog?.mode === 'create';
  const tool = detail.data?.mold ?? null;

  const write = useMasterWrite<ToolFormValues, Mold>({
    request: (formValues, headers) =>
      isCreate
        ? // 등록에는 낙관적 잠금이 없다 — 계약이 If-Match를 요구하지 않는다.
          client.POST('/mdm/molds', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toToolCreate(formValues),
          })
        : client.PUT('/mdm/molds/{moldId}', {
            params: {
              path: { moldId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toToolUpdate(formValues, detail.data?.editability.codeEditable ?? false),
          }),
    /* 잠금 토큰은 상세 경로에 보관돼 있다. 등록에는 낙관적 잠금이 없다. */
    etagPath: editingId === null ? null : toolDetailPath(editingId),
    invalidateKeys: TOOL_WRITE_KEYS,
    knownFields: TOOL_FORM_FIELDS,
    onSuccess: (saved) => {
      /* 새로 만든 툴은 곧바로 골라 상세에 세운다 — 무엇이 생겼는지 바로 보인다. */
      if (isCreate) setPickedId(saved.moldId);
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  /* 사용 중지 · 폐기는 상세 위 단추가 부른다 — 대상은 고른 툴이다. 성공하면 상세를 다시 읽어 바뀐 상태를 보인다. */
  const deactivateWrite = useRetireWrite('deactivate', pickedId, () => {
    void detail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const disposeWrite = useRetireWrite('dispose', pickedId, () => {
    void detail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const importWrite = useToolImport((result) => {
    /* ⭐ **창을 닫지 않는다** — 성공한 행과 실패한 행을 사용자가 봐야 다음 판단을 한다. */
    setImportResult(result);
  });

  /**
   * **끝난 쓰기만 거둔다.** 나가는 중인 요청을 `reset()` 으로 끊으면 그 요청의 되먹임
   * (성공 뒤 창 닫기, 실패 뒤 오류 표시)이 통째로 사라져, 화면은 아무 일도 없었다고 믿고
   * 서버는 이미 처리한 상태가 된다(client#96).
   *
   * ⚠ **jsdom 에서는 이 가드에 닿는 길이 없다** — 쓰기가 나가는 동안 「취소」가 잠기고
   * 스크림은 막혀 있으며 목록은 창 뒤에 있다. **브라우저에서는 Escape 로 닿는다**:
   * native `<dialog>` 의 `cancel` 은 잠글 수 없다. 형제 화면과 같은 모양으로 남겨 둔다.
   */
  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  /** 편집 중이던 것을 통째로 거둔다 — 인라인 오류와 저장 실패 배너 셋. */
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

  /**
   * 상세가 준 툴로 폼을 채운다 — 상세 구획에 보이는 값과 같은 값이고, 잠금 토큰도 같은 응답에서 왔다.
   */
  const openEdit = (target: Mold): void => {
    resetEditing();
    setLocalErrors({});
    setValues(formValuesFrom(target));
    setDialog({ mode: 'edit', moldId: target.moldId });
  };

  const closeDialog = (): void => {
    resetEditing();
    setRetiring(null);
    setDialog(null);
  };

  const changeValues = (patch: Partial<ToolFormValues>): void => {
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
    const errors = validateTool(values, { isCreate });
    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const deactivate = deactivateAvailability(tool);
  const dispose = disposeAvailability(tool, statusOptions);
  const retireWriteInFlight = retiring === 'dispose' ? disposeWrite : deactivateWrite;

  const codeLockReason =
    dialog?.mode === 'edit' && detail.data !== undefined
      ? codeLockMessage(detail.data.editability)
      : null;

  const toolPane = useToolListPane({
    items,
    isLoading: tools.isPending,
    appliedFilters: filters,
    onApplyFilters: setFilters,
    plantOptions: selectableOptions(plantSource, filters.plantId),
    plant,
    typeSource,
    typeNote,
    statusOptions,
    selectedId: pickedId,
    onPick: (row) => setPickedId(row.moldId),
    onUnpick: () => setPickedId(null),
    pageMeta: tools.data !== undefined && !tools.isError ? tools.data.page : null,
    onChangePage: (page) => setPaging((current) => ({ ...current, page })),
    onChangePageSize: (size) => setPaging({ page: 1, size }),
    onImport: () => {
      resetIfIdle(importWrite);
      setImportFile(null);
      setImportPlantId(plant.plantId);
      setImportResult(null);
      setImporting(true);
    },
    loadError: tools.isError ? (
      <LoadErrorBanner error={toApiError(tools.error)} onRetry={() => void tools.refetch()} />
    ) : null,
  });

  const detailPane = (): ReactNode => {
    if (pickedId === null) return <ToolDetailEmpty />;
    if (tool === null) {
      if (detail.isError) {
        return (
          <LoadErrorBanner error={toApiError(detail.error)} onRetry={() => void detail.refetch()} />
        );
      }
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <ToolDetailPane
        tool={tool}
        plantName={lookupDisplayLabel(plantSource, String(tool.plantId))}
        typeLabel={codeLabel(tool.toolTypeCode, typeSource.entries)}
        statusLabel={codeLabel(tool.statusCode, statusOptions)}
        labelIssueCount={detail.data?.labelIssueCount ?? null}
        deactivate={deactivate}
        dispose={dispose}
        onEdit={() => openEdit(tool)}
        onDeactivate={() => {
          resetIfIdle(deactivateWrite);
          setRetiring('deactivate');
        }}
        onDispose={() => {
          resetIfIdle(disposeWrite);
          setRetiring('dispose');
        }}
      />
    );
  };

  return (
    <>
      {/*
       * 입고 관리 짜임(사용자 지시 2026-12-11) — 위 조회 조건, 왼쪽 툴 목록(쪽 이동) | 오른쪽 툴 상세.
       * 등록 · 수정은 창(`ToolFormDialog`)에서 한다 — 등록은 목록 제목 줄 「+ 툴」, 수정은 상세 위 [수정].
       */}
      <BoardFrame
        splitKey="omf-mes:tool-master:split"
        initialRatio={0.55}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: messages.common.paneList.filter,
          content: (
            <>
              {optionsNote !== undefined && (
                <div className="banner-slot">
                  <AlertBanner variant="warning">{optionsNote}</AlertBanner>
                </div>
              )}
              <div className="pane po-board-filter tool-master-filter-box">{toolPane.filter}</div>
            </>
          ),
        }}
        list={{
          label: t.paneTitle,
          /* 건수는 서버가 센 전체다 — 불러오는 중 · 실패일 때는 셀 수 없으니 세우지 않는다. */
          count: tools.data !== undefined && !tools.isError ? tools.data.page.total : undefined,
          action: <ListAddButton label={t.actions.addToolTarget} onClick={openCreate} />,
          content: toolPane.list,
        }}
        detail={{
          label: t.detail.title,
          content: detailPane(),
          openKey: pickedId === null ? null : String(pickedId),
        }}
      />

      {dialog !== null && (
        <ToolFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          banner={
            /* ⭐ 「최신 불러오기」는 충돌에만 뜻이 있다 — 상세를 다시 읽어야 잠금 토큰이 새로 온다. */
            <SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />
          }
          codeLockReason={codeLockReason}
          plantOptions={selectableOptions(plantSource, values.plantId)}
          typeSource={typeSource}
          typeNote={typeNote}
          optionsNote={optionsNote}
          isSaving={write.isSaving}
          onClose={closeDialog}
          onSave={save}
        />
      )}

      {retiring !== null && tool !== null && (
        <RetireConfirmDialog
          title={retiring === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle}
          iconClass={retiring === 'dispose' ? 'dialog-icon-delete' : 'dialog-icon-block'}
          target={{
            caption: retiring === 'dispose' ? t.retire.disposeCaption : t.retire.deactivateCaption,
            name: tool.moldName,
            meta: tool.moldCode,
          }}
          question={retiring === 'dispose' ? t.retire.disposeQuestion : t.retire.deactivateQuestion}
          referenceNote={referenceNote(detail.data?.editability.referenceCount)}
          outsideNote={labelNote(detail.data?.labelIssueCount ?? null)}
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
              onReload={() => void detail.refetch()}
            />
          }
          onClose={() => setRetiring(null)}
          onConfirm={() => retireWriteInFlight.write(undefined)}
        />
      )}
      {importing && (
        <ToolImportDialog
          plantId={importPlantId}
          plantOptions={selectableOptions(plantSource, importPlantId)}
          onSelectPlant={setImportPlantId}
          file={importFile}
          onSelectFile={(file) => {
            setImportFile(file);
            /*
             * ⭐ **앞 결과를 거둔다.** 그 결과는 방금 고른 파일을 설명하지 않는다 —
             * 남겨 두면 새 파일의 결과로 읽혀, 실패한 줄을 이미 고친 줄로 착각한다.
             */
            setImportResult(null);
            resetIfIdle(importWrite);
          }}
          result={importResult}
          /* 「최신 불러오기」를 주지 않는다 — 올리기에는 다시 읽어 풀릴 잠금 토큰이 없다(G-23). */
          banner={<SaveErrorBanner error={importWrite.error} />}
          isSaving={importWrite.isSaving}
          onClose={() => {
            resetIfIdle(importWrite);
            setImporting(false);
          }}
          onSubmit={() => {
            if (importFile === null || importPlantId === '') return;

            /*
             * ⭐ **앞 결과를 먼저 거둔다.** 나가는 중에 옛 결과가 남아 있으면 사용자가 그것을
             * 방금 올린 결과로 읽는다 — 같은 파일을 다시 올릴 때 특히 그렇다.
             */
            setImportResult(null);
            importWrite.write({ file: importFile, plantId: Number(importPlantId) });
          }}
        />
      )}
    </>
  );
};
