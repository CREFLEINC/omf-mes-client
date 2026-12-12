import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import type { LookupSource } from '../../patterns/lookup-display';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { UsageName } from '../../patterns/usage-chip';
import {
  SORT_OPTIONS,
  type CodeOption,
  codeLabel,
  defaultToolFilters,
  selectableOptions,
  toToolSort,
} from './code-options';
import { PmBadge } from './pm-badge';
import { judgePm } from './pm-status';
import { SelectField } from './select-field';
import { availableShots, isOverUsed, type ShotFigure, shotUsage } from './shot-counts';
import { countText, figureText, ratioText } from './shot-text';
import type { Mold, ToolFilters } from './types';

export interface ToolListPaneProps {
  items: Mold[];
  isLoading: boolean;
  appliedFilters: ToolFilters;
  onApplyFilters: (next: ToolFilters) => void;
  plantOptions: CodeOption[];
  plant?: MasterDataPlant;
  typeSource: LookupSource;
  typeNote?: string;
  statusOptions: CodeOption[];
  selectedId: number | null;
  onPick: (tool: Mold) => void;
  onUnpick: () => void;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  onImport: () => void;
  loadError: ReactNode;
}

const t = messages.toolMaster;

interface DraftFilters {
  q: string;
  plantId: string;
  toolTypeCode: string;
}

const draftOf = (filters: ToolFilters): DraftFilters => ({
  q: filters.q,
  plantId: filters.plantId,
  toolTypeCode: filters.toolTypeCode,
});

const hasAnyFilter = (filters: ToolFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.toolTypeCode !== '' ||
  filters.guaranteedShotCountMissing ||
  filters.pmDueOnly ||
  filters.includeInactive;

type HiddenFlag = 'guaranteedShotCountMissing' | 'pmDueOnly' | 'includeInactive';

export const useToolListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  typeSource,
  typeNote,
  statusOptions,
  selectedId,
  onPick,
  onUnpick,
  pageMeta,
  onChangePage,
  onChangePageSize,
  onImport,
  loadError,
}: ToolListPaneProps): { filter: ReactNode; list: ReactNode } => {
  const extraLabelId = useId();
  const more = useFilterMore();
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId, toolTypeCode: appliedType } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId, toolTypeCode: appliedType });
  }, [appliedQ, appliedPlantId, appliedType]);

  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(draftOf(defaultToolFilters));
    onApplyFilters(defaultToolFilters);
  };

  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(appliedFilters.guaranteedShotCountMissing
      ? [
          {
            key: 'guaranteedShotCountMissing' as const,
            label: t.filters.guaranteedMissingOnly,
            removeLabel: t.filters.chipRemoveGuaranteedMissing,
          },
        ]
      : []),
    ...(appliedFilters.pmDueOnly
      ? [
          {
            key: 'pmDueOnly' as const,
            label: t.filters.pmDueOnly,
            removeLabel: t.filters.chipRemovePmDue,
          },
        ]
      : []),
    ...(appliedFilters.includeInactive
      ? [
          {
            key: 'includeInactive' as const,
            label: messages.common.includeInactive,
            removeLabel: t.filters.chipRemoveIncludeInactive,
          },
        ]
      : []),
  ];

  const isChanged = hasChangedFilters(
    defaultToolFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  const nameCell = (row: Mold): ReactNode => (
    <UsageName isActive={row.isActive}>
      <CutHint className="cut-hint-text" text={row.moldName}>
        {row.moldName}
      </CutHint>
    </UsageName>
  );

  const figureCell = (figure: ShotFigure, format: (value: number) => string): ReactNode => {
    const text = figureText(figure, format);

    return figure.kind === 'value' ? (
      text
    ) : (
      <span className="tool-master-figure-missing">{text}</span>
    );
  };

  const usageCell = (row: Mold): ReactNode => {
    const figure = shotUsage(row);

    return isOverUsed(figure) ? (
      <span className="figure-alert">{figureText(figure, ratioText)}</span>
    ) : (
      figureCell(figure, ratioText)
    );
  };

  const columns: Column<Mold>[] = [
    {
      key: 'moldCode',
      header: t.fields.toolCode,
      width: '140px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.moldCode}>
          {row.moldCode}
        </CutHint>
      ),
    },
    { key: 'moldName', header: t.fields.toolName, width: '180px', render: nameCell },
    {
      key: 'toolTypeCode',
      header: t.fields.toolType,
      align: 'center',
      width: '120px',
      render: (row) => codeLabel(row.toolTypeCode, typeSource.entries),
    },
    {
      key: 'pm',
      header: t.fields.pm,
      align: 'center',
      width: '140px',
      render: (row) => <PmBadge judgment={judgePm(row)} />,
    },
    {
      key: 'availableShotCount',
      header: t.fields.availableShotCount,
      align: 'end',
      width: '150px',
      render: (row) => figureCell(availableShots(row), countText),
    },
    {
      key: 'shotUsageRatio',
      header: t.fields.shotUsageRatio,
      align: 'end',
      width: '130px',
      render: usageCell,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '140px',
      render: (row) =>
        statusWord(
          SERVER_STATUS_WORDS.EQUIPMENT_STATUS,
          row.statusCode,
          codeLabel(row.statusCode, statusOptions),
        ),
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.noMatchTitle}
      description={t.empty.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.tools}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (items.length === 0) return <div className="tool-master-list-empty">{emptySlot}</div>;

    return (
      <>
        <ListTable
          label={t.paneTitle}
          storageKey="omf-mes:tool-master:columns:v1"
          className="tool-master-list"
          scrollX={false}
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.moldId)}
          pick={{
            columnKey: 'moldCode',
            label: (row) => row.moldCode,
            currentId: selectedId === null ? null : String(selectedId),
            onPick,
            onUnpick,
          }}
          empty={emptySlot}
        />
        {pageMeta !== null && (
          <PageNav
            meta={pageMeta}
            buttonSize="md"
            onChangePage={onChangePage}
            onChangeSize={onChangePageSize}
          />
        )}
      </>
    );
  };

  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);

  const filter = (
    <>
      <div className={`filter-bar tool-master-filter${plantSelect === null ? ' is-no-plant' : ''}`}>
        <SearchInput
          label={t.filters.searchLabel}
          placeholder={t.filters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        {plantSelect !== null && (
          <SelectField
            label={t.fields.plant}
            options={plantSelect.options}
            value={plantSelect.value}
            onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
          />
        )}
        <SelectField
          label={t.fields.toolType}
          options={[
            { value: '', label: t.filters.typeAll },
            ...selectableOptions(typeSource, draft.toolTypeCode),
          ]}
          value={draft.toolTypeCode}
          onChange={(value) => setDraft((prev) => ({ ...prev, toolTypeCode: value }))}
        />
        <div className="filter-actions tool-master-search-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={resetAll}>
              {messages.common.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          <span className="inspection-standard-filter-divider" aria-hidden />
          <div className="tool-master-manage-actions">
            <Button
              variant="outlined"
              leadingIcon={<Icon name="upload" size={18} />}
              onClick={onImport}
            >
              {t.actions.importTools}
            </Button>
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar tool-master-filter-more">
          <SelectField
            label={t.filters.sortLabel}
            options={[...SORT_OPTIONS]}
            value={appliedFilters.sort}
            onChange={(value) => onApplyFilters({ ...appliedFilters, sort: toToolSort(value) })}
          />
          <div className="field-cell tool-master-extra">
            <span id={extraLabelId} className="field-label">
              {t.filters.extraLabel}
            </span>
            <div className="check-group" role="group" aria-labelledby={extraLabelId}>
              <Checkbox
                checked={appliedFilters.guaranteedShotCountMissing}
                onChange={(event) =>
                  onApplyFilters({
                    ...appliedFilters,
                    guaranteedShotCountMissing: event.target.checked,
                  })
                }
              >
                {t.filters.guaranteedMissingOnly}
              </Checkbox>
              <Checkbox
                checked={appliedFilters.pmDueOnly}
                onChange={(event) =>
                  onApplyFilters({ ...appliedFilters, pmDueOnly: event.target.checked })
                }
              >
                {t.filters.pmDueOnly}
              </Checkbox>
              <Checkbox
                checked={appliedFilters.includeInactive}
                onChange={(event) =>
                  onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
                }
              >
                {messages.common.includeInactive}
              </Checkbox>
            </div>
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onApplyFilters({ ...appliedFilters, [key]: false })}
      />
    </>
  );

  const list = (
    <>
      {typeNote !== undefined && <p className="tool-master-type-note">{typeNote}</p>}
      {listSlot()}
    </>
  );

  return { filter, list };
};
