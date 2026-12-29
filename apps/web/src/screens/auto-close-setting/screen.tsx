import {
  AlertBanner,
  Button,
  Chip,
  Radio,
  RadioGroup,
  SearchInput,
  Skeleton,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { Link } from 'react-router';

import { useClientPage } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { DatePicker } from '../../patterns/date-picker';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { useFitToViewport } from '../../patterns/po-board';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { useSession } from '../../patterns/session';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { LeaveGuard } from '../routing/leave-guard';
import { usePlants, type DataScope } from '../plant-working-days/queries';
import { todayIn } from '../plant-working-days/working-days';
import { plantPolicies, settingOf } from './policy-plan';
import {
  useAutoClosePolicies,
  useManualCloseCounts,
  useSaveAutoClose,
  type AutoCloseChange,
} from './queries';
import { changedAtOf, INBOUND_POLICY_CODE, WORK_ORDER_POLICY_CODE } from './server-contract';

type Plant = components['schemas']['Plant'];

const t = messages.autoCloseSetting;
const w = t.workspace;
const NO_SCOPES: readonly DataScope[] = [];

interface Setting {
  inbound: boolean;
  inboundStart: string;
  workOrder: boolean;
}

interface Row {
  plant: Plant;
  today: string;
  saved: Setting;
  isInboundStarted: boolean;
  changedAt: string | null;
}

const isSame = (left: Setting, right: Setting): boolean =>
  left.inbound === right.inbound &&
  left.workOrder === right.workOrder &&
  (!left.inbound || left.inboundStart === right.inboundStart);

const changesOf = (row: Row, next: Setting): AutoCloseChange[] => {
  const base = { plantId: row.plant.plantId, today: row.today };
  const isInboundChanged =
    next.inbound !== row.saved.inbound ||
    (next.inbound && next.inboundStart !== row.saved.inboundStart);
  return [
    ...(isInboundChanged
      ? [
          {
            ...base,
            policyCode: INBOUND_POLICY_CODE,
            enabled: next.inbound,
            startDate: next.inboundStart,
          },
        ]
      : []),
    ...(next.workOrder !== row.saved.workOrder
      ? [
          {
            ...base,
            policyCode: WORK_ORDER_POLICY_CODE,
            enabled: next.workOrder,
            startDate: row.today,
          },
        ]
      : []),
  ];
};

export const AutoCloseSettingScreen = () => {
  const toast = useToast();
  const { session } = useSession();
  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const policies = useAutoClosePolicies();
  const [edits, setEdits] = useState<ReadonlyMap<number, Setting>>(new Map());
  const [search, setSearch] = useState('');
  const searchRef = useFitPlaceholderWidth(w.searchPlaceholder);
  const [keyword, setKeyword] = useState('');

  const save = useSaveAutoClose(policies.data, () => {
    setEdits(new Map());
    toast.show({ variant: 'success', description: t.state.saved });
  });

  const rows: Row[] =
    plants.data?.map((plant) => {
      const today = todayIn(plant.timezoneCode);
      const items = policies.data?.items ?? [];
      const [inboundPolicy] = plantPolicies(items, INBOUND_POLICY_CODE, plant.plantId);
      const [workOrderPolicy] = plantPolicies(items, WORK_ORDER_POLICY_CODE, plant.plantId);
      const inbound = settingOf(inboundPolicy, false);
      return {
        plant,
        today,
        saved: {
          inbound: inbound.enabled,
          inboundStart: inbound.startDate ?? today,
          workOrder: settingOf(workOrderPolicy, true).enabled,
        },
        isInboundStarted: inbound.startDate !== null && inbound.startDate < today,
        changedAt:
          [inboundPolicy, workOrderPolicy]
            .flatMap((policy) => changedAtOf(policy) ?? [])
            .sort()
            .at(-1) ?? null,
      };
    }) ?? [];

  const manualCloseCounts = useManualCloseCounts(rows.map((row) => row.plant.plantId));

  const valueOf = (row: Row): Setting => edits.get(row.plant.plantId) ?? row.saved;
  const isChanged = (row: Row): boolean => {
    const edit = edits.get(row.plant.plantId);
    return edit !== undefined && !isSame(edit, row.saved);
  };
  const isDirty = rows.some(isChanged);
  const { splitRef, aboveRef } = useFitToViewport();

  const choose = (row: Row, patch: Partial<Setting>): void => {
    save.reset();
    setEdits((prev) => {
      const value = { ...(prev.get(row.plant.plantId) ?? row.saved), ...patch };
      const next = new Map(prev);
      if (isSame(value, row.saved)) next.delete(row.plant.plantId);
      else next.set(row.plant.plantId, value);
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

  const usage = (
    row: Row,
    name: string,
    label: string,
    enabled: boolean,
    onChange: (enabled: boolean) => void,
  ) => (
    <RadioGroup
      name={`${name}-${String(row.plant.plantId)}`}
      orientation="horizontal"
      value={enabled ? 'on' : 'off'}
      onChange={(value) => onChange(value === 'on')}
      aria-label={t.groupLabel(row.plant.plantName, label)}
    >
      <Radio value="on">{t.options.on}</Radio>
      <Radio value="off">{t.options.off}</Radio>
    </RadioGroup>
  );

  const columns: Column<Row>[] = [
    {
      key: 'plant',
      width: '18%',
      header: t.columns.plant,
      render: (row) => {
        const dirty = isChanged(row);
        return (
          <span
            className={dirty ? 'plant-working-days-plant is-changed' : 'plant-working-days-plant'}
          >
            <CutHint className="cut-hint-text" text={row.plant.plantName}>
              <strong>{row.plant.plantName}</strong>
            </CutHint>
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
      key: 'inbound',
      align: 'center',
      width: '22%',
      header: t.columns.inbound,
      render: (row) =>
        usage(row, 'inbound', t.columns.inbound, valueOf(row).inbound, (inbound) =>
          choose(row, { inbound, inboundStart: row.saved.inboundStart }),
        ),
    },
    {
      key: 'inboundStart',
      align: 'center',
      width: '17%',
      header: t.columns.inboundStart,
      render: (row) => {
        const value = valueOf(row);
        if (!value.inbound) return null;
        if (row.isInboundStarted) return value.inboundStart;
        return (
          <DatePicker
            size="sm"
            aria-label={t.groupLabel(row.plant.plantName, t.columns.inboundStart)}
            min={row.today}
            value={value.inboundStart}
            onChange={(date) => {
              if (date !== null) choose(row, { inboundStart: date });
            }}
          />
        );
      },
    },
    {
      key: 'manualClose',
      align: 'center',
      width: '14%',
      header: t.columns.manualClose,
      render: (row) => {
        const count = manualCloseCounts.get(row.plant.plantId);
        return count === undefined || count === 0 ? null : (
          <Link className="work-order-progress-link" to="/logistics/inbound-work-record?view=ready">
            {t.values.count(count)}
          </Link>
        );
      },
    },
    {
      key: 'workOrder',
      align: 'center',
      width: '18%',
      header: t.columns.workOrder,
      render: (row) =>
        usage(row, 'work-order', t.columns.workOrder, valueOf(row).workOrder, (workOrder) =>
          choose(row, { workOrder }),
        ),
    },
    {
      key: 'lastChanged',
      align: 'center',
      header: t.columns.lastChanged,
      render: (row) => toPlantDateTimeParts(row.changedAt)?.date,
    },
  ];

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
        <ListTable
          label={t.tableLabel}
          storageKey="omf-mes:auto-close-setting:columns"
          scrollX={false}
          orderKey="omf-mes:auto-close-setting:columns:order"
          className="plant-working-days-table"
          columns={columns}
          rows={plantPage.rows}
          getRowId={(row) => String(row.plant.plantId)}
          empty={<ListEmpty title={rows.length === 0 ? t.state.noPlants : w.empty} />}
        />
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
          <h2 className="pane-title">{w.list}</h2>
          {canSave && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(shownRows.length)}
            </span>
          )}
        </div>
        {body()}
        {canSave && (
          <div className="form-actions detail-foot-actions">
            <Button variant="outlined" disabled={!isDirty || save.isSaving} onClick={revert}>
              {t.actions.revert}
            </Button>
            <Button
              disabled={!isDirty || save.isSaving}
              loading={save.isSaving}
              onClick={() =>
                save.write(rows.filter(isChanged).flatMap((row) => changesOf(row, valueOf(row))))
              }
            >
              {t.actions.save}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
};
