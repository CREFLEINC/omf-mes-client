import { Button, Chip, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import {
  isVarianceReasonListPending,
  toCodeOptionSets,
  useStocktakingCodeLists,
} from '../stocktaking/code-options';
import { useItemNames } from '../stocktaking/lookups';
import { CountInputTable, type InputGroupAxis } from './count-input-table';
import {
  editedLocationIds,
  hasForeignChange,
  inputBlockReason,
  toInputRows,
  type CountLine,
} from './count-lines';
import {
  useCountLineSet,
  useCountLocationSave,
  useLockedCountLineIds,
  useLotNumbers,
  useUomScales,
  type LocationSaveResult,
} from './count-queries';
import { DetailBlock } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import type { StockCountState } from './use-stock-count';

const t = messages.stocktaking;
const ts = t.inStatus;

/** 정보 탭 「실사 입력」의 대상 — 왼쪽에서 고른 줄(보기마다 다르다 · 명세 1-2) */
export type CountTarget =
  | {
      kind: 'location';
      locationId: number;
      /** 위치별 보기에서 고른 행의 품목 · LOT — 접혀 있어도 그 줄은 펴 둔다. */
      focus: { itemId: number; lotId: number | null } | null;
    }
  | { kind: 'item'; itemId: number }
  | { kind: 'lot'; itemId: number; lotId: number | null };

const EMPTY_LOCKED: ReadonlySet<number> = new Set();

const firstErrorOf = (results: readonly LocationSaveResult[]): ApiError | null =>
  results.find((result) => result.error !== undefined)?.error ?? null;

export interface CountRowInputProps {
  /** 줄 창고의 진행 중 실사 — 왼쪽 「실사」 칸이 쓰는 실사와 같다. */
  inventoryCountId: number;
  isBlind: boolean;
  /**
   * 입력할 줄 — 품목별은 그 창고의 그 품목, LOT별은 그 LOT, 위치별은 그 위치 전부(고른 줄을 맨 앞에 · 사용자 지시
   * 2026-12-03).
   */
  target: CountTarget;
  /** 구획 제목에 붙일 대상 이름(위치 코드 · 품목 코드 · LOT 번호). */
  targetTitle: string | null;
  locationLookup: ReferenceSource;
  knownLotNames: ReadonlyMap<number, string>;
  /** 입력 값(실사 줄 번호마다) — 실사 이력과 같은 곳에 든다(저장 안 한 입력 확인이 함께 걸린다). */
  state: StockCountState;
  /** 현황 관리 권한(W-01-07)이 없으면 센 값만 보이고 저장하지 않는다(QA B4). */
  isReadOnly?: boolean;
}

/**
 * 정보 탭(재고 정보 · LOT 정보)의 「실사 입력」 구획(omf-all-around#393 · 사용자 지시 2026-12-03) — 고른 줄의 실사 줄만 보이고
 * 저장한다. 표 · 검사 · 저장 · 잠김 처리는 옛 「실사 이력 › 실사 입력」 그대로다(저장은 위치 단위 통째 보내기 · 저장하면 실사 요약 · 줄 · 목록을 다시 읽는다).
 */
export const CountRowInput = ({
  inventoryCountId,
  isBlind,
  target,
  targetTitle,
  locationLookup,
  knownLotNames,
  state,
  isReadOnly = false,
}: CountRowInputProps) => {
  const toast = useToast();
  const idRoot = useId();
  const codeLists = useStocktakingCodeLists();
  const codeOptions = toCodeOptionSets(codeLists.values, codeLists.names);

  const lineFilter =
    target.kind === 'location' ? { locationId: target.locationId } : { itemId: target.itemId };
  const lineSet = useCountLineSet(inventoryCountId, lineFilter);
  /* 위치별에서 고른 줄(품목 · LOT 이 없으면 그 품목의 LOT 전부) — 그 위치의 줄 가운데 맨 앞에 두고 강조한다. */
  const isFocusLine = (line: CountLine): boolean =>
    target.kind === 'location' &&
    target.focus !== null &&
    line.itemId === target.focus.itemId &&
    (target.focus.lotId === null || line.lotId === target.focus.lotId);
  const loadedLines = lineSet.data?.items ?? [];
  const targetLines: CountLine[] =
    target.kind === 'lot'
      ? loadedLines.filter((line) => line.lotId === target.lotId)
      : [...loadedLines.filter(isFocusLine), ...loadedLines.filter((line) => !isFocusLine(line))];

  const locked = useLockedCountLineIds(inventoryCountId);
  const lockedIds = locked.data ?? EMPTY_LOCKED;

  const itemIds = [...new Set(targetLines.map((line) => line.itemId))];
  const itemNames = useItemNames(itemIds, itemIds.length > 0);
  const uomScales = useUomScales();
  const lotNumberOf = useLotNumbers(targetLines);

  const inputRows = toInputRows({
    lines: targetLines,
    drafts: state.drafts,
    isBlind,
    lockedLineIds: lockedIds,
    uomOf: uomScales,
  });
  const save = useCountLocationSave(inventoryCountId);
  const blockReason =
    lineSet.data !== undefined && !lineSet.data.isComplete
      ? t.actionReasons.saveTruncated
      : inputBlockReason(inputRows, isVarianceReasonListPending(codeOptions));

  /* 저장 결과는 그 실사 · 대상에 매인 사실이다 — 바뀌면 거둔다. */
  const [saveResults, setSaveResults] = useState<LocationSaveResult[]>([]);
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    setSaveResults([]);
  }, [inventoryCountId, targetKey]);

  const locationLabelOf = (locationId: number): string =>
    describeReference(toReference(locationLookup, locationId));
  const itemLabelOf = (itemId: number): string => describeReference(itemNames.of(itemId));
  const lotLabelOf = (lotId: number | null): string => {
    if (lotId === null) return messages.stockStatus.values.noLot;

    return knownLotNames.get(lotId) ?? describeReference(lotNumberOf(lotId));
  };

  const submitSave = async (locationIds: readonly number[]): Promise<void> => {
    if (save.isSaving || locationIds.length === 0) return;

    setSaveResults([]);

    const outcome = await save.save({
      locationIds,
      drafts: state.drafts,
      isBlind,
      starts: state.starts,
    });

    state.clearDrafts(outcome.savedLineIds);
    setSaveResults(outcome.results);

    if (outcome.results.every((result) => result.ok)) {
      toast.show({ variant: 'success', description: ts.savedToast });
    }
  };

  const failed = saveResults.filter((result) => !result.ok);
  const groupAxis: InputGroupAxis = target.kind === 'location' ? 'item' : 'location';
  const focusIds = new Set(
    targetLines.filter(isFocusLine).map((line) => line.inventoryCountLineId),
  );
  const isFocusMissing =
    target.kind === 'location' && target.focus !== null && focusIds.size === 0;
  const saveReasonId = `${idRoot}-save`;
  const title = targetTitle === null ? ts.inputTitle : ts.inputTitleOf(targetTitle);

  const saveButton: ReactNode = (
    <div className="stock-status-detail-actions">
      <Button
        size="sm"
        leadingIcon={<Icon name="save" size={18} aria-hidden="true" />}
        disabled={blockReason !== null || save.isSaving}
        loading={save.isSaving}
        aria-describedby={blockReason === null ? undefined : saveReasonId}
        onClick={() => {
          void submitSave(editedLocationIds(inputRows));
        }}
      >
        {ts.saveCounted}
      </Button>
      {blockReason !== null && (
        <span id={saveReasonId} className="visually-hidden">
          {blockReason}
        </span>
      )}
    </div>
  );

  return (
    <DetailBlock
      title={title}
      titleInfo={[targetTitle, ts.inputNote].filter((part) => part !== null).join(' · ')}
      divided
      actions={isReadOnly ? undefined : saveButton}
    >
      {lineSet.isError ? (
        <LoadErrorBanner
          error={lineSet.error}
          onRetry={() => {
            void lineSet.refetch();
          }}
        />
      ) : lineSet.data === undefined ? (
        <div role="status" aria-label={t.loading.lines}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          {targetLines.length === 0 || isFocusMissing ? (
            <p className="iqc-inspection-action-note" data-tone="info" role="status">
              <Icon name="info" size={16} aria-hidden />
              {target.kind === 'location' && targetLines.length === 0
                ? ts.noLinesAtLocation
                : ts.arrivedAfterOpen}
            </p>
          ) : null}
          {!lineSet.data.isComplete && (
            <p className="field-error" role="status">
              {t.reasons.linesTruncated}
            </p>
          )}
          {locked.isError && <p className="field-note">{ts.lockedFailed}</p>}
          {targetLines.length > 0 && (
            <CountInputTable
              rows={inputRows}
              groupAxis={groupAxis}
              isSingleLot={target.kind === 'lot'}
              isBlind={isBlind}
              isReadOnly={isReadOnly}
              isLocked={save.isSaving}
              focusLineIds={focusIds}
              itemLabelOf={itemLabelOf}
              locationLabelOf={locationLabelOf}
              lotLabelOf={lotLabelOf}
              reasonOptions={codeOptions.varianceReason}
              onChangeQty={(lineId, text) => {
                const line = targetLines.find((entry) => entry.inventoryCountLineId === lineId);

                if (line !== undefined) state.changeQty(line, text);
              }}
              onChangeReason={(lineId, code) => {
                const line = targetLines.find((entry) => entry.inventoryCountLineId === lineId);

                if (line !== undefined) state.changeReason(line, code);
              }}
            />
          )}
        </>
      )}

      {saveResults.length > 0 && (saveResults.length > 1 || failed.length > 0) && (
        <div role="status" aria-label={ts.saveResultTitle} className="inspection-hub-counts">
          {saveResults.map((result) => (
            <Chip
              key={result.locationId}
              variant="status"
              size="sm"
              status={result.ok ? 'success' : 'error'}
            >
              {result.ok
                ? ts.savedAt(locationLabelOf(result.locationId))
                : `${ts.failedAt(locationLabelOf(result.locationId))}${result.reason === undefined ? '' : ` — ${result.reason}`}`}
            </Chip>
          ))}
        </div>
      )}
      <SaveErrorBanner
        error={firstErrorOf(saveResults)}
        onReload={() => {
          /*
           * 최신 줄을 읽고, 충돌로 못 한 위치에서 남이 바꾼 줄의 입력 · 저장 기준을 거둔다 — 그 줄에는 남의 값이 보이고 다시 친다
           * (안내 문구 「입력한 내용은 사라집니다」 · PR #1881 재리뷰). 다른 줄 · 다른 위치의 입력은 둔다.
           */
          const conflictedLocations = new Set(
            failed.filter((result) => result.error?.kind === 'conflict').map((result) => result.locationId),
          );

          void lineSet.refetch().then((fresh) => {
            if (fresh.data === undefined) return;
            const conflictedIds = fresh.data.items
              .filter(
                (line) =>
                  conflictedLocations.has(line.locationId) &&
                  line.inventoryCountLineId in state.starts &&
                  hasForeignChange(state.starts, [line], [line.inventoryCountLineId]),
              )
              .map((line) => line.inventoryCountLineId);

            state.clearDrafts(conflictedIds);
            setSaveResults([]);
          });
        }}
      />
      {failed.some((result) => result.error?.kind === 'network') && (
        <p className="field-error">{t.notes.saveRecheck}</p>
      )}
      {failed.length > 0 && saveResults.length > 1 && (
        <div className="filter-actions">
          <Button
            variant="outlined"
            size="sm"
            /* 다시 저장도 저장과 같은 화면 검사를 거친다 — 고쳐 넣은 값이 넘치면 막는다(PR #1881 리뷰). */
            disabled={blockReason !== null || save.isSaving}
            aria-describedby={blockReason === null ? undefined : saveReasonId}
            onClick={() => {
              void submitSave(failed.map((result) => result.locationId));
            }}
          >
            {ts.retryFailed}
          </Button>
        </div>
      )}
    </DetailBlock>
  );
};
