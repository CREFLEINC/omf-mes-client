import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { SaveErrorBanner } from '../../patterns/master';
import { useSession } from '../../patterns/session';
import { Select } from '../../patterns/select';
import { useProcessTypeOptions } from '../routing/queries';
import { EditDialog } from './edit-dialog';
import { usePlants, useShiftDetail, useShifts, useToggleShift, type Shift } from './queries';
import { breakSeconds } from './shift-time';
import { ListAddButton } from '../../patterns/po-board';

type SessionScope = components['schemas']['SessionScope'];

const t = messages.shiftManagement;
const NO_SCOPES: readonly SessionScope[] = [];
const PAGE_SIZES = [10, 20, 50, 100] as const;
type ShiftPageSize = (typeof PAGE_SIZES)[number];

const hhmm = (time: string): string => time.slice(0, 5);

export const ShiftManagementScreen = () => {
  const toast = useToast();
  const plantFieldId = useId();
  const { session } = useSession();
  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const [pickedPlant, setPickedPlant] = useState<number | null>(null);
  const modePlant = useMasterDataPlant(pickedPlant === null ? '' : String(pickedPlant));
  const decided = modePlant.plantIds !== null;
  const designated =
    decided || (session?.scopes ?? NO_SCOPES).some((scope) => scope.plantId !== undefined);
  const plantOptions = (plants.data ?? []).filter(
    (each) => modePlant.plantIds === null || modePlant.plantIds.has(each.plantId),
  );
  const plant =
    plantOptions.find((each) => each.plantId === pickedPlant) ??
    (designated ? (plantOptions[0] ?? null) : null);
  const showAll = !designated && plant === null;
  const plantId = plant?.plantId ?? null;
  const list = useShifts(
    modePlant.isChecking ? null : showAll ? (plants.data === undefined ? null : 'all') : plantId,
  );
  const plantName = new Map(plantOptions.map((each) => [each.plantId, each.plantName]));
  const processTypes = useProcessTypeOptions();
  const processTypeName = new Map(
    (processTypes.data ?? []).map((option) => [option.value, option.label]),
  );
  const defaultPlant = plant ?? plantOptions[0] ?? null;
  const [searchDraft, setSearchDraft] = useState('');
  const [query, setQuery] = useState('');
  const isChanged = searchDraft !== '' || query !== '' || pickedPlant !== null;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<ShiftPageSize>(100);
  const [conditionKey, setConditionKey] = useState('');
  const currentKey = `${String(plantId)}|${query}`;
  if (conditionKey !== currentKey) {
    setConditionKey(currentKey);
    setPage(1);
  }

  const [editing, setEditing] = useState<Shift | 'new' | null>(null);
  const [toggling, setToggling] = useState<{ shift: Shift; to: 'on' | 'off' } | null>(null);
  const retiring = toggling?.shift ?? null;
  const turningOn = toggling?.to === 'on';
  const toggleText = turningOn ? t.activateDialog : t.deactivateDialog;
  const retiringDetail = useShiftDetail(retiring?.shiftId ?? null);

  const deactivate = useToggleShift(retiring?.shiftId ?? null, toggling?.to ?? 'off', () => {
    setToggling(null);
    toast.show({
      variant: 'success',
      description: turningOn ? t.toast.activated : t.toast.deactivated,
    });
  });
  const openToggle = (shift: Shift, to: 'on' | 'off') => {
    deactivate.reset();
    setToggling({ shift, to });
  };

  const columns: Column<Shift>[] = [
    ...(showAll
      ? [
          {
            key: 'plant',
            header: t.columns.plant,
            width: '120px',
            align: 'center' as const,
            render: (row: Shift) => {
              const name = plantName.get(row.plantId) ?? '';
              return (
                <CutHint className="cut-hint-text" text={name}>
                  {name}
                </CutHint>
              );
            },
          },
        ]
      : []),
    {
      key: 'code',
      header: t.columns.code,
      width: '136px',
      align: 'center',
      render: (row) => row.shiftCode,
    },
    {
      key: 'name',
      header: t.columns.name,
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.shiftName}>
          {row.shiftName}
        </CutHint>
      ),
    },
    {
      key: 'processType',
      header: t.columns.processType,
      width: '120px',
      align: 'center',
      render: (row) =>
        row.processTypeCode === null ? (
          <span className="shift-management-muted">{t.values.commonShift}</span>
        ) : (
          (processTypeName.get(row.processTypeCode) ?? row.processTypeCode)
        ),
    },
    {
      key: 'start',
      header: t.columns.start,
      align: 'center',
      width: '96px',
      render: (row) => hhmm(row.startTime),
    },
    {
      key: 'end',
      header: t.columns.end,
      align: 'center',
      width: '120px',
      render: (row) =>
        row.crossesMidnight ? t.values.nextDayEnd(hhmm(row.endTime)) : hhmm(row.endTime),
    },
    {
      key: 'breaks',
      header: t.columns.breaks,
      align: 'center',
      width: '104px',
      render: (row) => {
        const minutes = Math.round(breakSeconds(row) / 60);
        return minutes > 0 ? (
          t.values.breakTotal(Math.floor(minutes / 60), minutes % 60)
        ) : (
          <span className="shift-management-muted">{t.values.noBreak}</span>
        );
      },
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '96px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.chips.active : t.chips.inactive}
        </Chip>
      ),
    },
    {
      key: 'actions',
      header: t.columns.actions,
      align: 'center',
      width: '240px',
      render: (row) =>
        !row.isActive ? (
          <span className="shift-management-row-actions">
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="restart_alt" size={18} aria-hidden />}
              aria-label={t.activateRow(row.shiftName)}
              onClick={() => openToggle(row, 'on')}
            >
              {t.activate}
            </Button>
          </span>
        ) : (
          <span className="shift-management-row-actions">
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="edit" size={18} aria-hidden />}
              aria-label={t.editRow(row.shiftName)}
              onClick={() => setEditing(row)}
            >
              {t.edit}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="block" size={18} aria-hidden />}
              aria-label={t.deactivateRow(row.shiftName)}
              onClick={() => openToggle(row, 'off')}
            >
              {t.deactivate}
            </Button>
          </span>
        ),
    },
  ];
  const plantRows = (list.data ?? []).filter((row) => plantName.has(row.plantId));
  const needle = query.trim().toLowerCase();
  const rows =
    needle === ''
      ? plantRows
      : plantRows.filter(
          (row) =>
            row.shiftCode.toLowerCase().includes(needle) ||
            row.shiftName.toLowerCase().includes(needle),
        );
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const shownPage = Math.min(page, lastPage);
  const pageRows = rows.slice((shownPage - 1) * pageSize, shownPage * pageSize);

  const listBody = (): ReactNode => {
    if (plants.isError)
      return <LoadErrorAlert error={plants.error} onRetry={() => void plants.refetch()} />;
    if (plants.isPending) return <Skeleton variant="rect" height="12rem" />;
    if (defaultPlant === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (list.isError)
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    if (list.isPending) return <Skeleton variant="rect" height="12rem" />;
    return (
      <ListTable
        label={t.tableLabel}
        storageKey="omf-mes:shift-management:columns:v3"
        orderKey="omf-mes:shift-management:columns:order"
        columns={columns}
        rows={pageRows}
        getRowId={(row) => String(row.shiftId)}
        empty={<EmptyState size="sm" title={needle === '' ? t.empty : t.emptyFiltered} />}
      />
    );
  };

  return (
    <>
      <section
        className="pane users-roles-search filter-field-surface"
        aria-label={t.filters.label}
      >
        <div className="filter-bar users-roles-filter-row shift-management-filter">
          {!(decided && plantOptions.length <= 1) && (
            <div className="field-cell shift-management-plant">
              <span className="field-label">
                <label htmlFor={plantFieldId}>{t.filters.plant}</label>
              </span>
              <Select
                id={plantFieldId}
                searchable
                searchPlaceholder={t.filters.plantSearchPlaceholder}
                value={plantId === null ? '' : String(plantId)}
                options={[
                  ...(designated ? [] : [{ value: '', label: t.filters.all }]),
                  ...plantOptions.map((each) => ({
                    value: String(each.plantId),
                    label: each.plantName,
                  })),
                ]}
                onChange={(value) => {
                  setPickedPlant(value === '' ? null : Number(value));
                }}
              />
            </div>
          )}
          <SearchInput
            containerClassName="shift-management-search"
            label={t.filters.search}
            value={searchDraft}
            placeholder={t.filters.searchPlaceholder}
            onChange={(event) => setSearchDraft(event.target.value)}
            onSearch={(value) => {
              setQuery(value);
            }}
            clearLabel={messages.common.clear}
          />
          <div className="filter-actions field-cell-unlabeled">
            <Button
              onClick={() => {
                setQuery(searchDraft);
              }}
            >
              {t.filters.apply}
            </Button>
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setSearchDraft('');
                  setQuery('');
                  setPickedPlant(null);
                }}
              >
                {t.filters.clear}
              </Button>
            )}
          </div>
        </div>
      </section>
      <section className="pane shift-management-list-pane" aria-label={t.tableLabel}>
        <div className="po-board-list-head">
          <h2 className="pane-title">{t.tableLabel}</h2>
          {list.data !== undefined && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(rows.length)}
            </span>
          )}
          <InfoTip text={t.intro} />
          {defaultPlant !== null && (
            <div className="po-board-list-action">
              <ListAddButton label={t.addTarget} onClick={() => setEditing('new')} />
            </div>
          )}
        </div>
        {listBody()}
        {list.data !== undefined && (
          <PageNav<ShiftPageSize>
            meta={{ page: shownPage, size: pageSize, total: rows.length }}
            sizes={PAGE_SIZES}
            buttonSize="md"
            onChangePage={setPage}
            onChangeSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </section>
      {editing !== null && defaultPlant !== null && (
        <EditDialog
          plants={editing === 'new' && showAll ? plantOptions : []}
          plant={
            editing === 'new'
              ? defaultPlant
              : {
                  plantId: editing.plantId,
                  plantName: plantName.get(editing.plantId) ?? '',
                }
          }
          shift={editing === 'new' ? null : editing}
          existingShifts={plantRows}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.show({ variant: 'success', description: t.toast.saved });
          }}
        />
      )}
      <Dialog
        className={turningOn ? 'dialog-icon-restart' : 'dialog-icon-block'}
        open={retiring !== null}
        onClose={() => setToggling(null)}
        title={toggleText.title}
        size="md"
        showCloseButton={false}
        footer={
          <>
            <Button variant="outlined" onClick={() => setToggling(null)}>
              {toggleText.cancel}
            </Button>
            <Button
              loading={deactivate.isSaving}
              disabled={retiringDetail.data === undefined}
              onClick={() => deactivate.write()}
            >
              {toggleText.confirm}
            </Button>
          </>
        }
      >
        {retiring !== null && (
          <div className="users-roles-worker-dialog">
            <div className="users-roles-worker-block">
              <span className="users-roles-worker-block-caption">{toggleText.caption}</span>
              <strong>{retiring.shiftName}</strong>
              <span>{retiring.shiftCode}</span>
            </div>
            <p>{toggleText.question}</p>
            <p
              className="iqc-inspection-action-note users-roles-dialog-note"
              data-tone={turningOn ? 'info' : 'warning'}
            >
              <Icon name={turningOn ? 'info' : 'warning'} size={16} aria-hidden />
              {toggleText.body(retiring.shiftName)}
            </p>
          </div>
        )}
        {retiringDetail.isError && (
          <LoadErrorAlert
            error={retiringDetail.error}
            onRetry={() => void retiringDetail.refetch()}
          />
        )}
        {deactivate.error !== null && (
          <SaveErrorBanner
            error={deactivate.error}
            onReload={() => {
              deactivate.reset();
              void retiringDetail.refetch();
            }}
          />
        )}
      </Dialog>
    </>
  );
};
