import {
  AlertBanner,
  Button,
  Chip,
  Radio,
  RadioGroup,
  SearchInput,
  Skeleton,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useClientPage } from '../../patterns/client-page';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { InfoTip } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { useFitToViewport } from '../../patterns/po-board';
import { useSession } from '../../patterns/session';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { LeaveGuard } from '../routing/leave-guard';
import { usePlants, useSaveWorkingDays, useWorkingDayPolicies, type DataScope } from './queries';
import {
  currentPolicy,
  nextMonday,
  offDays,
  previousWorkingDay,
  todayIn,
  toWorkingDays,
  dayOfWeek,
  type WeeklyWorkingDays,
} from './working-days';

type Plant = components['schemas']['Plant'];

const t = messages.plantWorkingDays;
const w = t.workspace;
const NO_SCOPES: readonly DataScope[] = [];

const monthDay = (iso: string): string => iso.slice(5);
const weekdayOf = (iso: string): string => t.weekdays[dayOfWeek(iso)] ?? '';

interface Row {
  plant: Plant;
  today: string;
  saved: WeeklyWorkingDays;
  since: string | null;
}

export const PlantWorkingDaysScreen = () => {
  const toast = useToast();
  const { session } = useSession();
  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const policies = useWorkingDayPolicies();
  const [edits, setEdits] = useState<ReadonlyMap<number, WeeklyWorkingDays>>(new Map());
  const [search, setSearch] = useState('');
  const searchRef = useFitPlaceholderWidth(w.searchPlaceholder);
  const [keyword, setKeyword] = useState('');

  const save = useSaveWorkingDays(policies.data, () => {
    setEdits(new Map());
    toast.show({ variant: 'success', description: t.state.saved });
  });

  const rows: Row[] =
    plants.data?.map((plant) => {
      const today = todayIn(plant.timezoneCode);
      const policy = currentPolicy(policies.data?.items ?? [], plant.plantId, today);
      return {
        plant,
        today,
        saved: toWorkingDays(policy?.valueNumeric),
        since: policy?.effectiveFrom ?? null,
      };
    }) ?? [];

  const valueOf = (row: Row): WeeklyWorkingDays => edits.get(row.plant.plantId) ?? row.saved;
  const isChanged = (row: Row): boolean => {
    const edit = edits.get(row.plant.plantId);
    return edit !== undefined && edit !== row.saved;
  };
  const isDirty = rows.some(isChanged);
  const { splitRef, aboveRef } = useFitToViewport();

  const choose = (row: Row, days: WeeklyWorkingDays): void => {
    save.reset();
    setEdits((prev) => {
      const next = new Map(prev);
      if (days === row.saved) next.delete(row.plant.plantId);
      else next.set(row.plant.plantId, days);
      return next;
    });
  };

  const revert = (): void => {
    save.reset();
    setEdits(new Map());
  };

  const reload = (): void => {
    revert();
    void policies.refetch();
  };

  const exampleDate = nextMonday(rows[0]?.today ?? todayIn(undefined));

  const columns: Column<Row>[] = [
    {
      key: 'plant',
      width: '180px',
      header: t.columns.plant,
      render: (row) => {
        const dirty = isChanged(row);
        return (
          <span
            className={dirty ? 'plant-working-days-plant is-changed' : 'plant-working-days-plant'}
          >
            <strong>{row.plant.plantName}</strong>
            {dirty && (
              <Chip size="sm" status="warning">
                {t.tags.changed}
              </Chip>
            )}
          </span>
        );
      },
    },
    {
      key: 'days',
      align: 'center',
      width: '340px',
      header: t.columns.days,
      render: (row) => (
        <RadioGroup
          name={`working-days-${String(row.plant.plantId)}`}
          orientation="horizontal"
          value={String(valueOf(row))}
          onChange={(value) => choose(row, value === '6' ? 6 : 5)}
          aria-label={t.groupLabel(row.plant.plantName)}
        >
          <Radio value="5">{t.options.five}</Radio>
          <Radio value="6">{t.options.six}</Radio>
        </RadioGroup>
      ),
    },
    {
      key: 'off',
      align: 'center',
      width: '110px',
      header: t.columns.off,
      render: (row) =>
        offDays(valueOf(row))
          .map((day) => t.weekdays[day])
          .join(', '),
    },
    {
      key: 'example',
      align: 'center',
      header: t.columns.example,
      render: (row) => {
        const { date, skipped } = previousWorkingDay(exampleDate, valueOf(row));
        return (
          <span className="plant-working-days-example">
            <span>{t.values.example(monthDay(date), weekdayOf(date))}</span>
            {skipped.length > 0 && (
              <span className="plant-working-days-skipped">
                {t.values.skipped([...skipped].reverse().map(weekdayOf).join('·'))}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: 'lastChanged',
      align: 'center',
      width: '140px',
      header: t.columns.lastChanged,
      render: (row) => row.since ?? t.values.none,
    },
  ];

  const orderedColumns = useColumnOrder('omf-mes:plant-working-days:columns:order', columns);
  const resizable = useColumnWidths('omf-mes:plant-working-days:columns', orderedColumns);
  const fit = useFitColumns(resizable.columns);
  const needle = keyword.trim().toLowerCase();
  const shownRows = rows.filter(
    (row) => needle === '' || row.plant.plantName.toLowerCase().includes(needle),
  );
  const plantPage = useClientPage(shownRows);

  const loadError = (error: unknown, onRetry: () => void) => (
    <LoadErrorAlert error={error} onRetry={onRetry} />
  );

  const body = () => {
    if (plants.isError) return loadError(plants.error, () => void plants.refetch());
    if (policies.isError) return loadError(policies.error, () => void policies.refetch());
    if (plants.isPending || policies.isPending) return <Skeleton variant="rect" height="12rem" />;

    return (
      <>
        {save.error?.kind === 'conflict' ? (
          <div className="banner-slot">
            <AlertBanner
              variant="error"
              action={
                <Button variant="outlined" size="sm" onClick={reload}>
                  {t.actions.reload}
                </Button>
              }
            >
              {t.state.conflict}
            </AlertBanner>
          </div>
        ) : (
          <SaveErrorBanner error={save.error} />
        )}
        <div
          ref={fit.ref}
          className="inspection-queue-table plant-working-days-list"
          style={resizable.style}
        >
          <Table
            columns={fit.columns}
            rows={plantPage.rows}
            getRowId={(row) => String(row.plant.plantId)}
            className="plant-working-days-table"
            aria-label={t.tableLabel}
            empty={<ListEmpty title={rows.length === 0 ? t.state.noPlants : w.empty} />}
          />
        </div>
        <PageNav {...plantPage.nav} buttonSize="md" />
      </>
    );
  };

  const canSave =
    !plants.isError &&
    !policies.isError &&
    !plants.isPending &&
    !policies.isPending &&
    rows.length > 0;

  return (
    <div className="plant-working-days-workspace">
      <LeaveGuard
        when={isDirty}
        discardTitle={t.discard.title}
        discardBody={t.discard.body}
        stayLabel={t.discard.keep}
        leaveLabel={t.discard.confirm}
        showCloseButton={false}
        size="sm"
      />
      <section
        ref={aboveRef}
        className="pane po-board-filter list-detail-filter"
        aria-label={w.filter}
      >
        <div className="filter-bar notify-filter-row">
          <SearchInput
            containerClassName={`notify-search-input ${FIT_PLACEHOLDER_CLASS}`}
            label={w.search}
            value={search}
            placeholder={w.searchPlaceholder}
            ref={searchRef}
            onChange={(event) => setSearch(event.target.value)}
            onSearch={(value) => setKeyword(value)}
            clearLabel={messages.common.clear}
          />
          <div className="filter-actions field-cell-unlabeled">
            <Button onClick={() => setKeyword(search)}>{w.apply}</Button>
            {hasChangedFilters({ q: '' }, { q: search }, { q: keyword }) && (
              <Button
                variant="outlined"
                onClick={() => {
                  setSearch('');
                  setKeyword('');
                }}
              >
                {w.clear}
              </Button>
            )}
          </div>
        </div>
      </section>

      <section ref={splitRef} className="pane plant-working-days-pane" aria-label={w.list}>
        <div className="po-board-list-head plant-working-days-head">
          <h2 className="pane-title info-label">
            {w.list}
            <InfoTip
              text={`${t.exampleNote.lead(monthDay(exampleDate), weekdayOf(exampleDate))}\n${t.description}`}
            />
          </h2>
          {canSave && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(shownRows.length)}
            </span>
          )}
          {canSave && (
            <div className="form-actions plant-working-days-actions">
              <Button variant="outlined" disabled={!isDirty || save.isSaving} onClick={revert}>
                {t.actions.revert}
              </Button>
              <Button
                disabled={!isDirty || save.isSaving}
                loading={save.isSaving}
                onClick={() =>
                  save.write(
                    rows.filter(isChanged).map((row) => ({
                      plantId: row.plant.plantId,
                      days: valueOf(row),
                      today: row.today,
                    })),
                  )
                }
              >
                {t.actions.save}
              </Button>
            </div>
          )}
        </div>
        {body()}
      </section>
    </div>
  );
};
