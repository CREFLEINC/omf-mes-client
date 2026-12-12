import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  Switch,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import {
  handoverTypeName,
  useHandoverAlertTypes,
  type HandoverAlertCode,
} from '../../patterns/handover-alert-types';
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
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import { RecipientPicker } from '../alarm-recipient-settings/recipient-picker';
import { RecipientTable } from '../alarm-recipient-settings/recipient-table';
import { SelectField } from '../alarm-recipient-settings/select-field';
import {
  addRecipients,
  inactiveCount,
  noPhoneCount,
  removeRecipient,
  sameDraft,
  setEnabled,
  toDraft,
  toReplaceBody,
} from './draft';
import {
  handoverSettingKeys,
  usePlants,
  useReplaceSetting,
  useSettingDetail,
  useSettingSummary,
  type DataScope,
} from './queries';
import {
  MAX_RECIPIENTS,
  type HandoverAlertType,
  type SettingDraft,
  type SettingSummaryItem,
} from './types';

const t = messages.handoverAlertSettings;
const leave = messages.common.unsavedLeave;
const w = t.workspace;
const ZALO_CONNECTION_PATH = '/notification/zalo-connection';
const NO_SCOPES: readonly DataScope[] = [];

const EMPTY_SUMMARY = {
  enabled: false,
  zaloEnabled: false,
  recipientCount: 0,
  noPhoneCount: 0,
  inactiveCount: 0,
};

const onOffChip = (on: boolean) => (
  <Chip size="sm" status={on ? 'success' : 'idle'}>
    {on ? t.values.on : t.values.off}
  </Chip>
);

const parseId = (value: string | null): number | null =>
  value !== null && /^[1-9][0-9]*$/.test(value) ? Number(value) : null;

const guideOf = (code: string): { when: string; where: string } | undefined =>
  code in t.types ? t.types[code as HandoverAlertCode] : undefined;

interface Move {
  plant: string;
  type: string;
  clearSearch?: boolean;
}

const TYPE_CLEARED = 'none';

export const HandoverAlertSettingsScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const enabledId = useId();
  const zaloId = useId();
  const { session } = useSession();
  const canOpenConnection = toWebAccess(session?.permissions).allows(ZALO_CONNECTION_PATH);

  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const types = useHandoverAlertTypes();

  const plantParam = parseId(searchParams.get('plant'));
  const plantId =
    plants.data?.some((plant) => plant.plantId === plantParam) === true
      ? plantParam
      : (plants.data?.[0]?.plantId ?? null);
  const defaultPlantId = plants.data?.[0]?.plantId ?? null;
  const typeParam = searchParams.get('type');
  const selectedCode =
    typeParam === TYPE_CLEARED
      ? null
      : types.data?.some((type) => type.alertTypeCode === typeParam) === true
        ? typeParam
        : (types.data?.[0]?.alertTypeCode ?? null);
  const selectedType = types.data?.find((type) => type.alertTypeCode === selectedCode);

  const summary = useSettingSummary(plantId);
  const detail = useSettingDetail(plantId, selectedCode);

  const [draft, setDraft] = useState<SettingDraft | null>(null);
  const [baseline, setBaseline] = useState<SettingDraft | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [search, setSearch] = useState('');
  const searchRef = useFitPlaceholderWidth(w.searchPlaceholder);
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (plantId === null || selectedCode === null) return;
    if (plantParam === plantId && typeParam === selectedCode) return;
    setSearchParams({ plant: String(plantId), type: selectedCode }, { replace: true });
  }, [plantId, plantParam, selectedCode, typeParam, setSearchParams]);

  const seed = (next: SettingDraft): void => {
    setDraft(next);
    setBaseline(next);
    setInlineError(null);
  };

  useEffect(() => {
    if (detail.data === undefined) return;
    seed(toDraft(detail.data));
  }, [detail.data]);

  const replace = useReplaceSetting(plantId, selectedCode, (saved) => {
    queryClient.setQueryData(handoverSettingKeys.detail(plantId, selectedCode), saved);
    seed(toDraft(saved));
    toast.show({ variant: 'success', description: t.state.saved });
  });

  const isDirty = draft !== null && baseline !== null && !sameDraft(draft, baseline);

  const go = (move: Move): void => {
    setInlineError(null);
    replace.reset();
    if (move.clearSearch === true) {
      setSearch('');
      setKeyword('');
    }
    setSearchParams({ plant: move.plant, type: move.type });
  };

  const requestMove = (move: Move): void => {
    if (isDirty) setPendingMove(move);
    else go(move);
  };

  const change = (next: SettingDraft): void => {
    setDraft(next);
    setInlineError(null);
    replace.reset();
  };

  const save = (): void => {
    if (draft === null) return;
    const inactive = inactiveCount(draft);
    if (inactive > 0) {
      setInlineError(t.errors.inactiveRecipients(inactive));
      return;
    }
    replace.write(toReplaceBody(draft));
  };

  const reload = (): void => {
    replace.reset();
    void detail.refetch().then((result) => {
      if (result.data !== undefined) seed(toDraft(result.data));
    });
  };

  const summaries = new Map(summary.data?.items.map((item) => [item.alertTypeCode, item]));
  const summaryOf = (code: string): Omit<SettingSummaryItem, 'alertTypeCode'> =>
    summaries.get(code) ?? EMPTY_SUMMARY;
  const typeName = (type: HandoverAlertType | undefined): string =>
    handoverTypeName(type, type?.alertTypeCode ?? selectedCode ?? '');

  const typeColumns: Column<HandoverAlertType>[] = [
    {
      key: 'type',
      header: t.columns.type,
      render: (type) => (
        <button
          type="button"
          className="users-roles-row-pick handover-type-button"
          aria-current={type.alertTypeCode === selectedCode ? 'true' : undefined}
          onClick={() => {
            if (plantId === null) return;
            requestMove({
              plant: String(plantId),
              type: type.alertTypeCode === selectedCode ? TYPE_CLEARED : type.alertTypeCode,
            });
          }}
        >
          {typeName(type)}
        </button>
      ),
    },
    {
      key: 'enabled',
      header: t.columns.enabled,
      align: 'center',
      render: (type) => onOffChip(summaryOf(type.alertTypeCode).enabled),
    },
    {
      key: 'zalo',
      header: t.columns.zalo,
      align: 'center',
      render: (type) => onOffChip(summaryOf(type.alertTypeCode).zaloEnabled),
    },
    {
      key: 'recipients',
      header: t.columns.recipients,
      align: 'end',
      render: (type) => {
        const item = summaryOf(type.alertTypeCode);
        return (
          <span className="handover-recipient-count">
            {t.values.recipientCount(item.recipientCount)}
            {item.noPhoneCount > 0 && (
              <Chip
                size="sm"
                status="warning"
                aria-label={t.values.noPhoneCount(item.noPhoneCount)}
              >
                {`⚠${String(item.noPhoneCount)}`}
              </Chip>
            )}
            {item.inactiveCount > 0 && (
              <Chip size="sm" status="error">
                {`${t.values.inactive} ${String(item.inactiveCount)}`}
              </Chip>
            )}
          </span>
        );
      },
    },
  ];

  const orderedColumns = useColumnOrder(
    'omf-mes:handover-alert-settings:columns:order',
    typeColumns,
  );
  const resizable = useColumnWidths('omf-mes:handover-alert-settings:columns', orderedColumns);
  const fit = useFitColumns(resizable.columns);
  const needle = keyword.trim().toLowerCase();
  const shownTypes =
    plantId === null
      ? []
      : (types.data ?? []).filter(
          (type) => needle === '' || typeName(type).toLowerCase().includes(needle),
        );
  const typePage = useClientPage(shownTypes);

  const plantOptions =
    plants.data?.map((plant) => ({
      value: String(plant.plantId),
      label: `${plant.plantCode} ${plant.plantName}`,
    })) ?? [];

  const loadError = (error: unknown, onRetry: () => void) => (
    <LoadErrorAlert error={error} onRetry={onRetry} />
  );

  const zaloNotActive =
    summary.data?.zaloStatus !== undefined && summary.data.zaloStatus !== 'ACTIVE';

  const settingBody = () => {
    if (detail.isError) return loadError(detail.error, () => void detail.refetch());
    if (detail.isPending || draft === null) return <Skeleton variant="rect" height="14rem" />;

    const missingPhones = noPhoneCount(draft);
    const full = draft.recipients.length >= MAX_RECIPIENTS;
    const guide = selectedCode === null ? undefined : guideOf(selectedCode);

    return (
      <>
        {replace.error?.kind === 'conflict' ? (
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
          <SaveErrorBanner error={replace.error} />
        )}
        {inlineError !== null && (
          <div className="banner-slot">
            <AlertBanner variant="error">{inlineError}</AlertBanner>
          </div>
        )}

        {guide !== undefined && (
          <dl className="handover-guide">
            <dt>{t.fields.when}</dt>
            <dd>{guide.when}</dd>
            <dt>{t.fields.where}</dt>
            <dd>{guide.where}</dd>
          </dl>
        )}

        <div className="alarm-switches notify-switches">
          <div className="notify-switch-row">
            <label className="notify-switch-label" htmlFor={enabledId}>
              {t.fields.enabled}
            </label>
            <Switch
              id={enabledId}
              checked={draft.enabled}
              onChange={(event) => change(setEnabled(draft, event.target.checked))}
            />
          </div>
          <div className="notify-switch-row">
            <span className="notify-switch-label">
              <label htmlFor={zaloId}>{t.fields.zalo}</label>
              <InfoTip text={t.state.zaloQuota} />
              {zaloNotActive && (
                <Chip size="sm" status="warning">
                  {t.values.notConnected}
                </Chip>
              )}
              {zaloNotActive && canOpenConnection && (
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => void navigate(ZALO_CONNECTION_PATH)}
                >
                  {t.actions.openConnection}
                </Button>
              )}
            </span>
            <Switch
              id={zaloId}
              checked={draft.zaloEnabled}
              disabled={!draft.enabled}
              onChange={(event) => change({ ...draft, zaloEnabled: event.target.checked })}
            />
          </div>
        </div>

        <div className="alarm-recipients">
          <div className="alarm-recipients-heading">
            <h3>{t.fields.recipients(draft.recipients.length)}</h3>
            {missingPhones > 0 && <InfoTip text={t.state.noPhoneNotice(missingPhones)} />}
            <Button
              variant="outlined"
              size="sm"
              disabled={full}
              onClick={() => setPickerOpen(true)}
            >
              {`+ ${t.actions.add}`}
            </Button>
          </div>
          {full && (
            <AlertBanner variant="warning">{t.state.limitReached(MAX_RECIPIENTS)}</AlertBanner>
          )}
          <RecipientTable
            storageKey="omf-mes:handover-alert-settings:recipients"
            rows={draft.recipients.map((recipient) => ({
              id: String(recipient.userId),
              name: recipient.name,
              departmentName: recipient.departmentName,
              hasPhone: recipient.hasPhone,
              active: recipient.active,
            }))}
            onRemove={(id) => change(removeRecipient(draft, Number(id)))}
          />
        </div>

        <div className="form-actions">
          <Button
            variant="outlined"
            disabled={!isDirty}
            onClick={() => {
              if (baseline !== null) change(baseline);
            }}
          >
            {t.actions.revert}
          </Button>
          <Button disabled={!isDirty || replace.isSaving} loading={replace.isSaving} onClick={save}>
            {t.actions.save}
          </Button>
        </div>

        <RecipientPicker
          open={pickerOpen}
          max={MAX_RECIPIENTS}
          existingIds={new Set(draft.recipients.map((recipient) => recipient.userId))}
          onClose={() => setPickerOpen(false)}
          onAdd={(picked) => {
            change(addRecipients(draft, picked));
            setPickerOpen(false);
          }}
        />
      </>
    );
  };

  const typeList = () => {
    if (plants.isError) return loadError(plants.error, () => void plants.refetch());
    if (plants.isPending) return <Skeleton variant="rect" height="12rem" />;
    if (plantId === null) return <ListEmpty icon="factory" title={t.state.noPlants} />;
    if (types.isError || summary.isError) {
      return loadError(types.error ?? summary.error, () => {
        void types.refetch();
        void summary.refetch();
      });
    }
    if (types.isPending || summary.isPending) return <Skeleton variant="rect" height="12rem" />;

    return (
      <>
        <div
          ref={fit.ref}
          className="inspection-queue-table notify-list-table notify-list-centered"
          style={resizable.style}
          onClick={(event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (target.closest('button, a, input, select, textarea') !== null) return;
            target.closest('tbody tr')?.querySelector<HTMLButtonElement>('td button')?.click();
          }}
        >
          <Table
            columns={fit.columns}
            rows={typePage.rows}
            getRowId={(type) => type.alertTypeCode}
            density="compact"
            className="handover-type-table"
            aria-label={t.panes.types}
            empty={<EmptyState size="sm" title={t.state.noTypes} />}
          />
        </div>
        <PageNav {...typePage.nav} buttonSize="md" />
      </>
    );
  };

  const settingPane = () => {
    if (plantId === null || selectedCode === null) {
      return (
        <EmptyState
          size="sm"
          className="users-roles-pick-empty"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="notifications" size={20} />
            </span>
          }
          title={w.selectTypeTitle}
          description={w.selectType}
        />
      );
    }

    return (
      <>
        <div className="notify-detail-head">
          <h2 className="pane-title">{t.panes.setting(typeName(selectedType))}</h2>
          {isDirty && (
            <Chip size="sm" status="warning">
              {t.state.unsaved}
            </Chip>
          )}
        </div>
        {settingBody()}
      </>
    );
  };

  const listSearch = (
    <div className="filter-bar notify-list-search">
      {(plants.data?.length ?? 0) > 1 && (
        <SelectField
          label={t.fields.plant}
          options={plantOptions}
          value={plantId === null ? '' : String(plantId)}
          placeholder={t.fields.plantPlaceholder}
          onChange={(value) => {
            if (value === String(plantId)) return;
            if (selectedCode === null && typeParam !== TYPE_CLEARED) return;
            requestMove({ plant: value, type: selectedCode ?? TYPE_CLEARED });
          }}
        />
      )}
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
        {hasChangedFilters(
          { plant: defaultPlantId, q: '' },
          { plant: plantId, q: search },
          { plant: plantId, q: keyword },
        ) && (
          <Button
            variant="outlined"
            onClick={() => {
              if (plantId === defaultPlantId || defaultPlantId === null) {
                setSearch('');
                setKeyword('');
                return;
              }
              requestMove({
                plant: String(defaultPlantId),
                type: selectedCode ?? typeParam ?? '',
                clearSearch: true,
              });
            }}
          >
            {w.clear}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:handover-alert-settings"
        filter={{ label: messages.common.paneList.filter, content: listSearch }}
        list={{
          label: w.list,
          title: w.list,
          count: plantId === null || types.data === undefined ? undefined : shownTypes.length,
          content: typeList(),
        }}
        detail={{
          label:
            plantId === null || selectedCode === null
              ? w.selectTypeTitle
              : t.panes.setting(typeName(selectedType)),
          content: settingPane(),
        }}
      />

      <LeaveGuard
        when={isDirty}
        discardTitle={leave.title}
        discardBody={leave.body}
        stayLabel={leave.keep}
        leaveLabel={leave.confirm}
        showCloseButton={false}
        size="sm"
      />

      {pendingMove !== null && (
        <DiscardDialog
          title={leave.title}
          body={leave.body}
          stayLabel={leave.keep}
          leaveLabel={leave.confirm}
          showCloseButton={false}
          size="sm"
          onStay={() => setPendingMove(null)}
          onLeave={() => {
            go(pendingMove);
            setPendingMove(null);
          }}
        />
      )}
    </>
  );
};
