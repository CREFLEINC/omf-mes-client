import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  Skeleton,
  Switch,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useClientPage } from '../../patterns/client-page';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import {
  addRecipients,
  hasInactiveRecipient,
  isApproverEvent,
  noPhoneCount,
  removeRecipient,
  sameDraft,
  toDraft,
  toReplaceBody,
} from './draft';
import {
  alarmRecipientKeys,
  useDepartments,
  useEvents,
  useReplaceSetting,
  useSettingDetail,
  useSettingSummary,
} from './queries';
import { RecipientPicker } from './recipient-picker';
import { RecipientTable } from './recipient-table';
import { SelectField } from './select-field';
import type { NotificationEvent, SettingDraft, SettingSummaryItem } from './types';

const t = messages.alarmRecipientSettings;
const leave = messages.common.unsavedLeave;
const w = t.workspace;
const ZALO_CONNECTION_PATH = '/notification/zalo-connection';

const EMPTY_SUMMARY = { enabled: false, zaloEnabled: false, recipientCount: 0, noPhoneCount: 0 };

const eventLabel = (event: NotificationEvent | undefined, code: string): string =>
  event === undefined || event.eventName.trim() === '' ? code : event.eventName;

const onOffChip = (on: boolean) => (
  <Chip size="sm" status={on ? 'success' : 'idle'}>
    {on ? t.values.on : t.values.off}
  </Chip>
);

const parseId = (value: string | null): number | null =>
  value !== null && /^[1-9][0-9]*$/.test(value) ? Number(value) : null;

interface Move {
  department: string;
  event: string | null;
}

export const AlarmRecipientSettingsScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const enabledId = useId();
  const zaloId = useId();
  const { session } = useSession();
  const canOpenConnection = toWebAccess(session?.permissions).allows(ZALO_CONNECTION_PATH);

  const departments = useDepartments();
  const events = useEvents();
  const departmentId = parseId(searchParams.get('department'));
  const eventParam = searchParams.get('event');
  const isEventCleared = eventParam === '';
  const selectedCode = isEventCleared
    ? null
    : events.data?.some((event) => event.eventCode === eventParam) === true
      ? eventParam
      : (events.data?.[0]?.eventCode ?? null);
  const selectedEvent = events.data?.find((event) => event.eventCode === selectedCode);
  const approver = isApproverEvent(selectedEvent);

  const summary = useSettingSummary(departmentId);
  const detail = useSettingDetail(departmentId, departmentId === null ? null : selectedCode);

  const [draft, setDraft] = useState<SettingDraft | null>(null);
  const [baseline, setBaseline] = useState<SettingDraft | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingMove, setPendingMove] = useState<Move | null>(null);

  const accountDepartmentId = session?.departmentId;
  const defaultDepartmentId =
    accountDepartmentId !== undefined &&
    departments.data?.items.some((item) => item.departmentId === accountDepartmentId) === true
      ? accountDepartmentId
      : null;
  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current || departments.data === undefined) return;
    autoPicked.current = true;
    if (departmentId !== null || accountDepartmentId === undefined) return;
    if (!departments.data.items.some((item) => item.departmentId === accountDepartmentId)) return;
    setSearchParams({ department: String(accountDepartmentId) }, { replace: true });
  }, [accountDepartmentId, departmentId, departments.data, setSearchParams]);

  useEffect(() => {
    if (departmentId === null || selectedCode === null || eventParam === selectedCode) return;
    setSearchParams({ department: String(departmentId), event: selectedCode }, { replace: true });
  }, [departmentId, eventParam, selectedCode, setSearchParams]);

  const seed = (next: SettingDraft): void => {
    setDraft(next);
    setBaseline(next);
    setInlineError(null);
  };

  useEffect(() => {
    if (detail.data === undefined) return;
    seed(toDraft(detail.data));
  }, [detail.data]);

  const replace = useReplaceSetting(departmentId, selectedCode, (saved) => {
    queryClient.setQueryData(alarmRecipientKeys.detail(departmentId, selectedCode), saved);
    seed(toDraft(saved));
    toast.show({ variant: 'success', description: t.state.saved });
  });

  const isDirty = draft !== null && baseline !== null && !sameDraft(draft, baseline);

  const go = (move: Move): void => {
    setInlineError(null);
    replace.reset();
    if (move.event === '') setDraft(baseline);
    if (move.department === '') setSearchParams({});
    else
      setSearchParams(
        move.event === null ? { department: move.department } : { ...move, event: move.event },
      );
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
    if (!approver && hasInactiveRecipient(draft)) {
      setInlineError(t.errors.inactiveRecipient);
      return;
    }
    replace.write(toReplaceBody(draft, approver));
  };

  const reload = (): void => {
    replace.reset();
    void detail.refetch().then((result) => {
      if (result.data !== undefined) seed(toDraft(result.data));
    });
  };

  const summaries = new Map(summary.data?.items.map((item) => [item.eventCode, item]));
  const summaryOf = (eventCode: string): Omit<SettingSummaryItem, 'eventCode'> =>
    summaries.get(eventCode) ?? EMPTY_SUMMARY;

  const eventColumns: Column<NotificationEvent>[] = [
    {
      key: 'event',
      header: t.columns.event,
      render: (event) => (
        <button
          type="button"
          className="users-roles-row-pick handover-type-button"
          aria-current={event.eventCode === selectedCode ? 'true' : undefined}
          onClick={() => {
            if (departmentId === null) return;
            requestMove({
              department: String(departmentId),
              event: event.eventCode === selectedCode ? '' : event.eventCode,
            });
          }}
        >
          {eventLabel(event, event.eventCode)}
        </button>
      ),
    },
    {
      key: 'enabled',
      header: t.columns.enabled,
      align: 'center',
      render: (event) => onOffChip(summaryOf(event.eventCode).enabled),
    },
    {
      key: 'zalo',
      header: t.columns.zalo,
      align: 'center',
      render: (event) => onOffChip(summaryOf(event.eventCode).zaloEnabled),
    },
    {
      key: 'recipients',
      header: t.columns.recipients,
      align: 'end',
      render: (event) => {
        if (isApproverEvent(event)) return t.values.approver;
        const item = summaryOf(event.eventCode);
        return (
          <span className="handover-recipient-count">
            {t.values.recipientCount(item.recipientCount)}
            {item.noPhoneCount > 0 && (
              <Chip size="sm" status="warning">{`⚠${String(item.noPhoneCount)}`}</Chip>
            )}
          </span>
        );
      },
    },
  ];

  const orderedColumns = useColumnOrder(
    'omf-mes:alarm-recipient-settings:columns:order',
    eventColumns,
  );
  const resizable = useColumnWidths('omf-mes:alarm-recipient-settings:columns', orderedColumns);
  const fit = useFitColumns(resizable.columns);
  const eventPage = useClientPage(departmentId === null ? [] : (events.data ?? []));

  const departmentOptions =
    departments.data?.items.map((item) => ({
      value: String(item.departmentId),
      label: `${item.departmentCode} · ${item.departmentName}`,
    })) ?? [];

  const loadError = (error: unknown, onRetry: () => void) => (
    <LoadErrorAlert error={error} onRetry={onRetry} />
  );

  const zaloNotActive = summary.data !== undefined && summary.data.zaloStatus !== 'ACTIVE';

  const settingBody = () => {
    if (detail.isError) return loadError(detail.error, () => void detail.refetch());
    if (detail.isPending || draft === null) return <Skeleton variant="rect" height="14rem" />;

    const missingPhones = noPhoneCount(draft);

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

        <div className="alarm-switches notify-switches">
          <div className="notify-switch-row">
            <label className="notify-switch-label" htmlFor={enabledId}>
              {t.fields.enabled}
            </label>
            <Switch
              id={enabledId}
              checked={draft.enabled}
              onChange={(event) => change({ ...draft, enabled: event.target.checked })}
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

        {approver ? (
          <p className="alarm-approver-notice">{t.state.approverNotice}</p>
        ) : (
          <div className="alarm-recipients">
            <div className="alarm-recipients-heading">
              <h3>{t.fields.recipients(draft.recipients.length)}</h3>
              {missingPhones > 0 && <InfoTip text={t.state.noPhoneNotice(missingPhones)} />}
              <Button variant="outlined" size="sm" onClick={() => setPickerOpen(true)}>
                {`+ ${t.actions.add}`}
              </Button>
            </div>
            <RecipientTable
              storageKey="omf-mes:alarm-recipient-settings:recipients"
              rows={draft.recipients.map((recipient) => ({
                id: String(recipient.appUserId),
                name: recipient.userName,
                departmentName: recipient.departmentName,
                hasPhone: recipient.hasPhone,
                active: recipient.active,
              }))}
              onRemove={(id) => change(removeRecipient(draft, Number(id)))}
            />
          </div>
        )}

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
          existingIds={new Set(draft.recipients.map((recipient) => recipient.appUserId))}
          onClose={() => setPickerOpen(false)}
          onAdd={(picked) => {
            change(addRecipients(draft, picked));
            setPickerOpen(false);
          }}
        />
      </>
    );
  };

  const eventList = () => {
    if (departmentId === null)
      return <ListEmpty icon="apartment" title={t.state.selectDepartment} />;
    if (events.isError || summary.isError) {
      return loadError(events.error ?? summary.error, () => {
        void events.refetch();
        void summary.refetch();
      });
    }
    if (events.isPending || summary.isPending) return <Skeleton variant="rect" height="12rem" />;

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
            rows={eventPage.rows}
            getRowId={(event) => event.eventCode}
            density="compact"
            aria-label={t.panes.events}
            empty={<EmptyState size="sm" title={t.state.noEvents} />}
          />
        </div>
        <PageNav {...eventPage.nav} buttonSize="md" />
      </>
    );
  };

  const settingPane = () => {
    if (departmentId === null || selectedCode === null) {
      return (
        <EmptyState
          size="sm"
          className="users-roles-pick-empty"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="notifications" size={20} />
            </span>
          }
          title={departmentId === null || isEventCleared ? w.selectEventTitle : t.state.noEvents}
          description={w.selectEvent}
        />
      );
    }

    return (
      <>
        <div className="notify-detail-head">
          <h2 className="pane-title">{t.panes.setting(eventLabel(selectedEvent, selectedCode))}</h2>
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
      {departments.isError ? (
        loadError(departments.error, () => void departments.refetch())
      ) : departments.data !== undefined && departments.data.items.length === 0 ? (
        <EmptyState size="sm" title={t.state.noDepartments} />
      ) : (
        <SelectField
          required
          label={t.fields.department}
          options={departmentOptions}
          value={departmentId === null ? '' : String(departmentId)}
          placeholder={t.fields.departmentPlaceholder}
          disabled={departments.isPending}
          onChange={(value) => {
            if (value === String(departmentId)) return;
            requestMove({ department: value, event: selectedCode });
          }}
        />
      )}
      <div className="filter-actions field-cell-unlabeled">
        <Button
          onClick={() => {
            void departments.refetch();
            if (departmentId === null) return;
            void events.refetch();
            void summary.refetch();
          }}
        >
          {w.apply}
        </Button>
        {departments.data !== undefined &&
          hasChangedFilters({ department: defaultDepartmentId }, { department: departmentId }) && (
            <Button
              variant="outlined"
              onClick={() => {
                requestMove({
                  department: defaultDepartmentId === null ? '' : String(defaultDepartmentId),
                  event: null,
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
        storageKey="omf-mes:alarm-recipient-settings"
        filter={{ label: messages.common.paneList.filter, content: listSearch }}
        list={{
          label: w.list,
          title: w.list,
          count: departmentId === null ? undefined : events.data?.length,
          content: eventList(),
        }}
        detail={{
          label:
            departmentId === null || selectedCode === null
              ? w.selectEventTitle
              : t.panes.setting(eventLabel(selectedEvent, selectedCode)),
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
