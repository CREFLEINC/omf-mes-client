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
import { masterName } from '../../patterns/master-name';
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

export type CountTarget =
  | {
      kind: 'location';
      locationId: number;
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
  inventoryCountId: number;
  isBlind: boolean;
  target: CountTarget;
  targetTitle: string | null;
  locationLookup: ReferenceSource;
  knownLotNames: ReadonlyMap<number, string>;
  state: StockCountState;
  isReadOnly?: boolean;
}

const EMPTY_BOOKS: CurrentBooks = new Map();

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

  const books = useMemo(
    () =>
      balances.data === undefined || lines.length === 0
        ? EMPTY_BOOKS
        : toCurrentBooks(lines, balances.data),
    [balances.data, lines],
  );

  return isBlind ? undefined : books;
};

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

  const targetFilter =
    target.kind === 'location' ? { locationId: target.locationId } : { itemId: target.itemId };
  const lineSet = useCountLineSet(inventoryCountId, isReadOnly ? targetFilter : WHOLE_COUNT);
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
  const releasedBooks = new Map(
    [...(currentBooks ?? EMPTY_BOOKS)].filter(([lineId]) => releasedIds.has(lineId)),
  );

  const otherLines = isReadOnly ? [] : loadedLines.filter((line) => !isTargetLine(line));
  const shownLines = [...targetLines, ...otherLines];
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

  const lineItemLabels = new Map<number, string>();
  for (const line of renderedLines) {
    if (line.item !== undefined && !lineItemLabels.has(line.itemId)) {
      lineItemLabels.set(
        line.itemId,
        `${line.item.code} · ${masterName({ nameKo: line.item.nameKo, nameVi: line.item.nameVi }, line.item.name)}`,
      );
    }
  }
  const itemIds = [
    ...new Set(
      renderedLines.map((line) => line.itemId).filter((itemId) => !lineItemLabels.has(itemId)),
    ),
  ];
  const itemNames = useItemNames(itemIds, itemIds.length > 0);
  const uomScales = useUomScales();
  const lineLotNos = new Map<number, string>();
  for (const line of renderedLines) {
    if (line.lotId !== null && line.lotNo != null) lineLotNos.set(line.lotId, line.lotNo);
  }
  const lotNumberOf = useLotNumbers(
    renderedLines.filter(
      (line) =>
        line.lotId !== null && !lineLotNos.has(line.lotId) && !knownLotNames.has(line.lotId),
    ),
  );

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

  const [saveResults, setSaveResults] = useState<LocationSaveResult[]>([]);
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    setSaveResults([]);
    setEditingSaved(false);
    setOtherBudget(OTHER_LINES_PAGE);
  }, [inventoryCountId, targetKey]);

  const locationLabelOf = (locationId: number): string =>
    describeReference(toReference(locationLookup, locationId));
  const itemLabelOf = (itemId: number): string =>
    lineItemLabels.get(itemId) ?? describeReference(itemNames.of(itemId));
  const lotLabelOf = (lotId: number | null): string => {
    if (lotId === null) return messages.stockStatus.values.noLot;

    return (
      knownLotNames.get(lotId) ?? lineLotNos.get(lotId) ?? describeReference(lotNumberOf(lotId))
    );
  };

  const submitSave = async (locationIds: readonly number[]): Promise<void> => {
    if (save.isSaving || locationIds.length === 0) return;

    setSaveResults([]);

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
