import { Button, Chip, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { SaveErrorBanner } from '../../patterns/master';
import {
  isVarianceReasonListPending,
  toCodeOptionSets,
  useStocktakingCodeLists,
} from '../stocktaking/code-options';
import { DiscardConfirmDialog } from '../stocktaking/discard-confirm-dialog';
import { useItemNames } from '../stocktaking/lookups';
import { CountInputTable, type InputGroupAxis } from './count-input-table';
import {
  editedLocationIds,
  hasEditedLine,
  hasForeignChange,
  inputBlockReason,
  OTHER_LINES_PAGE,
  toCurrentBooks,
  toInputRows,
  visibleOtherLines,
  withPrefillDrafts,
  type CountLine,
  type CurrentBooks,
} from './count-lines';
import {
  useCountLineSet,
  useCountLocationSave,
  useLotNumbers,
  usePostedCountLines,
  useUomScales,
  type LocationSaveResult,
} from './count-queries';
import { DetailBlock } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { useAllBalancesWithTruncation } from './queries';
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
const NO_LINES: readonly CountLine[] = [];
const WHOLE_COUNT = { wholeCount: true } as const;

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

const EMPTY_BOOKS: CurrentBooks = new Map();

/**
 * 잠기지 않은 실사 줄의 지금 재고(실사 줄 번호 → 수량 · omf-all-around#451). 서버는 고쳐 보낸 줄의 장부를 지금 재고로 다시
 * 읽어 차이 · 사유를 가르므로(#411) 화면도 고친 줄은 이 값으로 가른다(`judgedBookOf`). 반영된 조정이 걸린 줄은 고치기 전에도
 * 이 값을 장부로 보인다. 창고의 위치별 잔액을 한 번에 읽어(재고 목록과 같은 조회 · 캐시) (위치 · 품목 · LOT · 단위)로 더한다.
 * 블라인드면 부르지 않는다(`undefined` — 저장된 장부로 가른다). 읽는 중이면 빈 표(아직 모른다).
 */
const useCurrentLineBooks = (
  inventoryCountId: number,
  state: StockCountState,
  lines: readonly CountLine[],
  isBlind: boolean,
): CurrentBooks | undefined => {
  const detail = state.column.countId === inventoryCountId ? state.column.detail : undefined;
  const warehouseId = detail?.count.warehouseId ?? 0;
  const balances = useAllBalancesWithTruncation(
    { warehouseId, groupBy: 'LOCATION' },
    { enabled: !isBlind && detail !== undefined && lines.length > 0 },
  );

  /* 창고 잔액(최대 5,000줄)을 줄마다 더하는 일 — 글자 하나 칠 때마다 다시 하지 않는다(성능 점검 상-1). */
  const books = useMemo(
    () =>
      balances.data === undefined || lines.length === 0
        ? EMPTY_BOOKS
        : toCurrentBooks(lines, balances.data),
    [balances.data, lines],
  );

  return isBlind ? undefined : books;
};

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

  /*
   * 입력할 수 있으면 실사 줄은 실사마다 한 번만 읽는다(PR #1893 리뷰) — 실사 전체 줄을 받아 고른 줄을 화면에서 가른다. 왼쪽 행을
   * 바꿔도 조회 키가 같아 다시 부르지 않는다(저장하면 실사 줄 캐시를 거둬 다시 읽는다). 조회만 하는 사용자는 다른 줄을 보이지
   * 않으므로 종전대로 고른 줄의 위치 · 품목만 읽는다.
   */
  const targetFilter =
    target.kind === 'location' ? { locationId: target.locationId } : { itemId: target.itemId };
  const lineSet = useCountLineSet(inventoryCountId, isReadOnly ? targetFilter : WHOLE_COUNT);
  /* 위치별에서 고른 줄(품목 · LOT 이 없으면 그 품목의 LOT 전부) — 그 위치의 줄 가운데 맨 앞에 둔다. */
  const isFocusLine = (line: CountLine): boolean =>
    target.kind === 'location' &&
    target.focus !== null &&
    line.itemId === target.focus.itemId &&
    (target.focus.lotId === null || line.lotId === target.focus.lotId);
  const isTargetLine = (line: CountLine): boolean =>
    target.kind === 'location'
      ? line.locationId === target.locationId
      : line.itemId === target.itemId && (target.kind === 'item' || line.lotId === target.lotId);
  const loadedLines = lineSet.data?.items ?? NO_LINES;
  const matchedLines = loadedLines.filter(isTargetLine);
  const targetLines: CountLine[] = [
    ...matchedLines.filter(isFocusLine),
    ...matchedLines.filter((line) => !isFocusLine(line)),
  ];

  /* 잠김은 서버 판정(`adjustmentLockCode`)만 쓴다 — 결재 상세를 따로 읽지 않는다(상신자 · 승인자가 아니면 못 읽는다). */
  const lockedIds: ReadonlySet<number> = useMemo(
    () =>
      new Set(
        loadedLines
          .filter((line) => line.adjustmentLockCode !== null)
          .map((line) => line.inventoryCountLineId),
      ),
    [loadedLines],
  );
  const unlockedLines = useMemo(
    () => loadedLines.filter((line) => !lockedIds.has(line.inventoryCountLineId)),
    [loadedLines, lockedIds],
  );
  const approvedIds: ReadonlySet<number> = new Set(
    loadedLines
      .filter((line) => line.adjustmentLockCode === 'APPROVED_NOT_POSTED')
      .map((line) => line.inventoryCountLineId),
  );
  const posted = usePostedCountLines(inventoryCountId);
  const releasedIds: ReadonlySet<number> = new Set(
    [...(posted.data ?? EMPTY_LOCKED)].filter((lineId) => !lockedIds.has(lineId)),
  );
  const currentBooks = useCurrentLineBooks(inventoryCountId, state, unlockedLines, isBlind);
  /* 고치기 전에도 지금 재고를 장부로 보이는 줄 — 반영된 조정이 걸린 줄(다시 세면 장부가 지금 재고가 된다). */
  const releasedBooks = new Map(
    [...(currentBooks ?? EMPTY_BOOKS)].filter(([lineId]) => releasedIds.has(lineId)),
  );

  /*
   * 고른 줄 밖의 이 실사의 다른 줄(사용자 결정 · omf-all-around#405) — 같은 자리에서 마저 세어 마감이 막힌 「실사하지 않은 항목」을
   * 풀 수 있게 같은 표 뒤쪽에 둔다. 센 줄도 함께 둬 저장한 뒤에도 줄이 빠지거나 자리를 바꾸지 않는다(순서는 서버 순서 —
   * 위치 · 품목 · LOT). 저장 권한이 없으면 두지 않는다(입력할 수 없다).
   */
  const otherLines = isReadOnly ? [] : loadedLines.filter((line) => !isTargetLine(line));
  const shownLines = [...targetLines, ...otherLines];
  /*
   * 다른 줄은 처음에 100줄 남짓(묶음째)만 그리고 [더 보기]로 더 편다(성능 점검 상-1) — 창고 실사는 수천 줄이다. 저장 · 장부 채움은
   * 종전대로 실사 전체(`shownLines`)를 본다. 품목 이름 · LOT 번호는 그린 줄 것만 부른다.
   */
  const [otherBudget, setOtherBudget] = useState(OTHER_LINES_PAGE);
  const groupAxis: InputGroupAxis = target.kind === 'location' ? 'item' : 'location';
  const renderedOther = visibleOtherLines(
    targetLines,
    otherLines,
    (line) =>
      groupAxis === 'item' ? `item:${String(line.itemId)}` : `loc:${String(line.locationId)}`,
    otherBudget,
  );
  const renderedLines = [...targetLines, ...renderedOther];
  const renderedIds = new Set(renderedOther.map((line) => line.inventoryCountLineId));
  const hiddenOtherCount = otherLines.length - renderedOther.length;

  const itemIds = [...new Set(renderedLines.map((line) => line.itemId))];
  const itemNames = useItemNames(itemIds, itemIds.length > 0);
  const uomScales = useUomScales();
  const lotNumberOf = useLotNumbers(renderedLines);

  /*
   * 저장한 줄은 글자로 보인다 — [수정]을 누르면 이 입력의 저장한 줄이 다시 입력칸이 된다(저장된 값을 채워 둔다). 저장하면 다시
   * 글자로 돌아간다(사용자 결정 · omf-all-around#405). 결재 중 · 승인된 조정이 걸린 줄은 종전대로 잠근 칸으로 둔다(omf-all-around#451).
   */
  const [isEditingSaved, setEditingSaved] = useState(false);
  const savedLines = shownLines.filter(
    (line) => line.counted && !lockedIds.has(line.inventoryCountLineId),
  );
  const savedLineIds: ReadonlySet<number> = isEditingSaved
    ? EMPTY_LOCKED
    : new Set(
        savedLines
          .filter((line) => !(line.inventoryCountLineId in state.drafts))
          .map((line) => line.inventoryCountLineId),
      );
  const discardConfirm = useDeselectConfirm((props) => <DiscardConfirmDialog {...props} />);

  /*
   * 고른 줄(앞) + 이 실사의 다른 줄(뒤)을 한 표에 — 묶음 규칙은 그대로, 줄은 접지 않는다. 미실사 줄은 장부 수량으로 채워 둔다
   * (블라인드 제외 · 사용자 결정 omf-all-around#405).
   */
  const allRows = toInputRows({
    lines: shownLines,
    drafts: state.drafts,
    isBlind,
    lockedLineIds: lockedIds,
    uomOf: uomScales,
    prefillBook: !isReadOnly,
    currentBooks,
  });
  const save = useCountLocationSave(inventoryCountId);
  const blockReason =
    lineSet.data !== undefined && !lineSet.data.isComplete
      ? t.actionReasons.saveTruncated
      : inputBlockReason(allRows, isVarianceReasonListPending(codeOptions));

  /* 저장 결과는 그 실사 · 대상에 매인 사실이다 — 바뀌면 거둔다. */
  const [saveResults, setSaveResults] = useState<LocationSaveResult[]>([]);
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    setSaveResults([]);
    setEditingSaved(false);
    setOtherBudget(OTHER_LINES_PAGE);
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

    /* 장부로 채워 둔 줄도 친 줄과 같이 보낸다 — 화면의 입력 상태(버리기 확인)에는 넣지 않는다. */
    const sending = withPrefillDrafts(allRows, state.drafts, state.starts);
    const outcome = await save.save({
      locationIds,
      drafts: sending.drafts,
      isBlind,
      starts: sending.starts,
      currentBooks,
      warehouseId:
        state.column.countId === inventoryCountId
          ? state.column.detail?.count.warehouseId
          : undefined,
    });

    state.clearDrafts(outcome.savedLineIds);
    setSaveResults(outcome.results);

    if (outcome.results.every((result) => result.ok)) {
      toast.show({ variant: 'success', description: ts.savedToast });
      setEditingSaved(false);
    }
  };

  const failed = saveResults.filter((result) => !result.ok);
  const isFocusMissing =
    target.kind === 'location' && target.focus !== null && !targetLines.some(isFocusLine);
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
          void submitSave(editedLocationIds(allRows));
        }}
      >
        {ts.saveCounted}
      </Button>
      {!isEditingSaved && savedLineIds.size > 0 && (
        <Button
          size="sm"
          variant="outlined"
          leadingIcon={<Icon name="edit" size={18} aria-hidden="true" />}
          disabled={save.isSaving}
          onClick={() => {
            setEditingSaved(true);
          }}
        >
          {ts.editSaved}
        </Button>
      )}
      {isEditingSaved && (
        <Button
          size="sm"
          variant="outlined"
          className="app-button-neutral"
          disabled={save.isSaving}
          onClick={() => {
            /* 고친 값이 있으면 버릴지 묻는다(다른 줄로 옮길 때와 같은 확인). */
            discardConfirm.request(hasEditedLine(state.drafts, savedLines), () => {
              state.clearDrafts(savedLines.map((line) => line.inventoryCountLineId));
              setEditingSaved(false);
            });
          }}
        >
          {ts.cancelEditSaved}
        </Button>
      )}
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
      titleInfo={[
        targetTitle,
        ts.inputNote,
        isBlind || isReadOnly ? null : ts.prefillNote,
        otherLines.length > 0 ? ts.remainingNote : null,
      ]
        .filter((part) => part !== null)
        .join(' · ')}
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
          {shownLines.length > 0 && (
            <CountInputTable
              rows={
                hiddenOtherCount === 0
                  ? allRows
                  : allRows
                      .slice(0, targetLines.length)
                      .concat(
                        allRows
                          .slice(targetLines.length)
                          .filter((row) => renderedIds.has(row.line.inventoryCountLineId)),
                      )
              }
              groupAxis={groupAxis}
              isSingleLot={target.kind === 'lot' && otherLines.length === 0}
              isBlind={isBlind}
              isReadOnly={isReadOnly}
              isLocked={save.isSaving}
              savedLineIds={savedLineIds}
              approvedLineIds={approvedIds}
              currentBooks={releasedBooks}
              itemLabelOf={itemLabelOf}
              locationLabelOf={locationLabelOf}
              lotLabelOf={lotLabelOf}
              reasonOptions={codeOptions.varianceReason}
              onChangeQty={(lineId, text) => {
                const line = shownLines.find((entry) => entry.inventoryCountLineId === lineId);

                if (line !== undefined) state.changeQty(line, text);
              }}
              onChangeReason={(lineId, code) => {
                const line = shownLines.find((entry) => entry.inventoryCountLineId === lineId);

                if (line !== undefined) state.changeReason(line, code);
              }}
            />
          )}
          {hiddenOtherCount > 0 && (
            <div className="filter-actions">
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  setOtherBudget((budget) => budget + OTHER_LINES_PAGE);
                }}
              >
                {ts.moreOtherLines(Math.min(OTHER_LINES_PAGE, hiddenOtherCount), hiddenOtherCount)}
              </Button>
            </div>
          )}
        </>
      )}
      {discardConfirm.dialog}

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
            failed
              .filter((result) => result.error?.kind === 'conflict')
              .map((result) => result.locationId),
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
