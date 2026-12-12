import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  Table,
  TextField,
  type Column,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  HANDOVER_ALERT_ORDER,
  handoverTypeName,
  useHandoverAlertTypes,
} from '../../patterns/handover-alert-types';
import { useClientPage } from '../../patterns/client-page';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { hasChangedFilters } from '../../patterns/filter-more';
import { SaveErrorBanner } from '../../patterns/master';
import { InfoTip } from '../../patterns/info-tip';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  rebaseHandover,
  sameHandover,
  toHandoverBody,
  toHandoverValues,
  validateHandover,
  withHandoverSection,
  type HandoverTemplateValues,
} from './handover-templates';
import { useConnection, useEventNames, useReplaceConnection, zaloConnectionKeys } from './queries';
import { handoverParamsOf, paramsOf } from './template-params';
import type { Connection, ConnectionFormValues, SaveSection } from './types';
import {
  rebaseValues,
  sameValues,
  toFormValues,
  toReplaceBody,
  validateConnection,
  withSection,
} from './validation';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { LeaveGuard } from '../routing/leave-guard';

const t = messages.zaloConnection;
const w = t.workspace;
const leave = messages.common.unsavedLeave;

const SEARCH_ID = 'zalo-template-search';
const TEMPLATE_ID_HELP = 'zalo-template-id-help';

type SecretField = 'secretKey' | 'refreshToken';

type FeedbackArea = 'connection' | 'template';
type PlainField = 'appId' | 'paramMaxLength';

const CONNECTION_SECTION: SaveSection = { kind: 'connection' };

const areaOf = (section: SaveSection): FeedbackArea =>
  section.kind === 'connection' ? 'connection' : 'template';

interface TemplateRow {
  key: string;
  kind: 'event' | 'handover';
  code: string;
  name: string;
}

export const ZaloConnectionScreen = () => {
  const queryClient = useQueryClient();
  const connection = useConnection();
  const events = useEventNames();
  const handoverTypes = useHandoverAlertTypes();
  const [values, setValues] = useState<ConnectionFormValues | null>(null);
  const [baseline, setBaseline] = useState<ConnectionFormValues | null>(null);
  const [handover, setHandover] = useState<HandoverTemplateValues>({});
  const [handoverBaseline, setHandoverBaseline] = useState<HandoverTemplateValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [feedbackAt, setFeedbackAt] = useState<FeedbackArea | null>(null);
  const pendingRef = useRef<{
    section: SaveSection;
    before: ConnectionFormValues;
    handoverBefore: HandoverTemplateValues;
  } | null>(null);
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [errorDetailOpen, setErrorDetailOpen] = useState(false);
  const [editing, setEditing] = useState<ReadonlySet<PlainField>>(new Set());
  const [editingRows, setEditingRows] = useState<ReadonlySet<string>>(new Set());

  const seed = (data: Connection): void => {
    const next = toFormValues(data);
    const nextHandover = toHandoverValues(data, HANDOVER_ALERT_ORDER);
    setValues(next);
    setBaseline(next);
    setHandover(nextHandover);
    setHandoverBaseline(nextHandover);
    setErrors({});
    setEditing(new Set());
    setEditingRows(new Set());
  };

  useEffect(() => {
    if (connection.data !== undefined && baseline === null) seed(connection.data);
  }, [connection.data]);

  const replace = useReplaceConnection((saved) => {
    queryClient.setQueryData(zaloConnectionKeys.connection, saved);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending === null) {
      seed(saved);
    } else {
      const next = toFormValues(saved);
      const nextHandover = toHandoverValues(saved, HANDOVER_ALERT_ORDER);
      setValues((current) =>
        current === null ? next : rebaseValues(current, pending.before, next, pending.section),
      );
      setHandover((current) =>
        rebaseHandover(current, pending.handoverBefore, nextHandover, pending.section),
      );
      setBaseline(next);
      setHandoverBaseline(nextHandover);
      setErrors({});
      if (pending.section.kind === 'connection') setEditing(new Set());
      else closeRow(sectionKey(pending.section));
    }
    setFlash(t.state.saved);
  });

  const touched = (): void => {
    setErrors({});
    setFlash(null);
    replace.reset();
  };

  const change = (patch: Partial<ConnectionFormValues>): void => {
    setValues((current) => (current === null ? current : { ...current, ...patch }));
    touched();
  };

  const changeHandover = (code: string, templateId: string): void => {
    setHandover((current) => ({ ...current, [code]: templateId }));
    touched();
  };

  const handoverName = (code: string): string =>
    handoverTypeName(
      handoverTypes.data?.find((type) => type.alertTypeCode === code),
      code,
    );

  const eventOrder = connection.data?.templates.map((item) => item.eventCode) ?? [];
  const eventName = (code: string): string => {
    const name = events.data?.find((event) => event.eventCode === code)?.eventName ?? '';
    return name.trim() === '' ? code : name;
  };

  const sectionKey = (section: SaveSection): string =>
    section.kind === 'event' || section.kind === 'handover'
      ? `${section.kind}:${section.code}`
      : '';
  const sectionOf = (row: TemplateRow): SaveSection =>
    row.kind === 'event' ? { kind: 'event', code: row.code } : { kind: 'handover', code: row.code };
  const closeRow = (key: string): void =>
    setEditingRows((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });

  const save = (section: SaveSection): void => {
    if (values === null || baseline === null) return;
    const body = withSection(baseline, values, section);
    const handoverBody = withHandoverSection(handoverBaseline, handover, section);
    const found = { ...validateConnection(body), ...validateHandover(handoverBody) };
    setErrors(found);
    setFeedbackAt(areaOf(section));
    if (Object.keys(found).length > 0) return;
    pendingRef.current = { section, before: baseline, handoverBefore: handoverBaseline };
    replace.write({
      ...toReplaceBody(body, eventOrder),
      handoverTemplates: toHandoverBody(handoverBody, HANDOVER_ALERT_ORDER),
    });
  };

  const reload = (): void => {
    replace.reset();
    void connection.refetch().then((result) => {
      if (result.data !== undefined) seed(result.data);
    });
  };

  const toast = useToast();
  const copy = async (params: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(params);
      toast.show({ variant: 'success', description: t.state.copied });
    } catch {
    }
  };

  const isDirty = (section: SaveSection): boolean =>
    values !== null &&
    baseline !== null &&
    (!sameValues(withSection(baseline, values, section), baseline) ||
      !sameHandover(withHandoverSection(handoverBaseline, handover, section), handoverBaseline));

  const revert = (section: SaveSection): void => {
    if (baseline === null) return;
    setValues((current) => (current === null ? current : withSection(current, baseline, section)));
    setHandover((current) => withHandoverSection(current, handoverBaseline, section));
    if (section.kind === 'connection') setEditing(new Set());
    else closeRow(sectionKey(section));
    touched();
  };

  const sectionActions = (section: SaveSection): ReactNode => {
    const dirty = isDirty(section);
    const missingRequired =
      section.kind === 'connection' &&
      values !== null &&
      (values.secretKey?.trim() === '' ||
        values.refreshToken?.trim() === '' ||
        values.paramMaxLength.trim() === '');
    return (
      <div className="form-actions">
        <Button variant="outlined" disabled={!dirty} onClick={() => revert(section)}>
          {t.actions.revert}
        </Button>
        <Button
          disabled={!dirty || missingRequired || replace.isSaving}
          loading={replace.isSaving && feedbackAt === areaOf(section)}
          onClick={() => save(section)}
        >
          {t.actions.save}
        </Button>
      </div>
    );
  };

  const feedback = (area: FeedbackArea): ReactNode => {
    if (feedbackAt !== area) return null;
    return (
      <>
        {replace.error?.kind === 'conflict' ? (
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
        ) : (
          <SaveErrorBanner error={replace.error} />
        )}
        {flash !== null && <AlertBanner variant="success">{flash}</AlertBanner>}
      </>
    );
  };

  const fieldError = (key: string): string | undefined => errors[key] ?? replace.fieldErrors[key];

  const fieldRow = (
    label: string,
    value: ReactNode,
    required = false,
    note: ReactNode = null,
  ): ReactNode => (
    <div className="zalo-field-row">
      <span className="field-label">
        {label}
        {required && (
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <div className="zalo-field-value">{value}</div>
      {note}
    </div>
  );

  const plainRow = (
    field: PlainField,
    label: string,
    input: ReactNode,
    shown: string,
    required: boolean,
  ): ReactNode => {
    if (!editing.has(field)) {
      const isSet = shown !== '';
      const action = isSet ? t.actions.change : t.actions.register;
      return fieldRow(
        label,
        <div className="zalo-secret">
          {isSet ? (
            <span>{shown}</span>
          ) : (
            <Chip size="sm" status="idle">
              {t.values.notRegistered}
            </Chip>
          )}
          <Button
            variant="outlined"
            size="sm"
            aria-label={`${label} ${action}`}
            leadingIcon={<Icon name={isSet ? 'edit' : 'add'} size={16} aria-hidden />}
            onClick={() => setEditing((current) => new Set(current).add(field))}
          >
            {action}
          </Button>
        </div>,
        false,
      );
    }
    return fieldRow(label, <div className="zalo-secret">{input}</div>, required);
  };

  const secretRow = (
    field: SecretField,
    label: string,
    isSet: boolean,
    note: ReactNode = null,
  ): ReactNode => {
    const value = values?.[field] ?? null;
    if (value === null) {
      const action = isSet ? t.actions.change : t.actions.register;
      return fieldRow(
        label,
        <div className="zalo-secret">
          <Chip size="sm" status={isSet ? 'success' : 'idle'}>
            {isSet ? t.values.registered : t.values.notRegistered}
          </Chip>
          <Button
            variant="outlined"
            size="sm"
            aria-label={`${label} ${action}`}
            leadingIcon={<Icon name={isSet ? 'edit' : 'add'} size={16} aria-hidden />}
            onClick={() => change({ [field]: '' })}
          >
            {action}
          </Button>
        </div>,
        false,
        note,
      );
    }

    return fieldRow(
      label,
      <div className="zalo-secret">
        <TextField
          aria-label={label}
          required
          containerClassName={value.trim() === '' ? 'zalo-required-empty' : undefined}
          type="password"
          autoComplete="new-password"
          value={value}
          onChange={(event) => change({ [field]: event.target.value })}
          error={fieldError(field)}
        />
      </div>,
      true,
      note,
    );
  };

  const allTemplates: TemplateRow[] = [
    ...eventOrder.map((code) => ({
      key: `event:${code}`,
      kind: 'event' as const,
      code,
      name: eventName(code),
    })),
    ...HANDOVER_ALERT_ORDER.map((code) => ({
      key: `handover:${code}`,
      kind: 'handover' as const,
      code,
      name: handoverName(code),
    })),
  ];
  const needle = keyword.trim().toLowerCase();
  const paramsOfRow = (row: TemplateRow): string =>
    row.kind === 'event' ? paramsOf(row.code) : handoverParamsOf(row.code);
  const savedTemplateIdOf = (row: TemplateRow): string =>
    row.kind === 'event'
      ? (baseline?.templates[row.code] ?? '')
      : (handoverBaseline[row.code] ?? '');
  const matches = (row: TemplateRow): boolean =>
    needle === '' ||
    row.name.toLowerCase().includes(needle) ||
    paramsOfRow(row).toLowerCase().includes(needle) ||
    savedTemplateIdOf(row).toLowerCase().includes(needle);
  const shownTemplates = allTemplates.filter(matches);
  const templatePage = useClientPage(shownTemplates);

  const templateIdOf = (row: TemplateRow): string =>
    row.kind === 'event' ? (values?.templates[row.code] ?? '') : (handover[row.code] ?? '');
  const templateErrorOf = (row: TemplateRow): string | undefined =>
    fieldError(row.kind === 'event' ? `templates.${row.code}` : `handoverTemplates.${row.code}`);

  const templateColumns: Column<TemplateRow>[] = [
    {
      key: 'kind',
      align: 'center',
      header: w.kind,
      width: '110px',
      render: (row) => w.kinds[row.kind],
    },
    {
      key: 'name',
      header: w.name,
      render: (row) => row.name,
    },
    {
      key: 'params',
      header: t.fields.params,
      width: '420px',
      render: (row) => (
        <span className="zalo-row-actions zalo-params-cell">
          <span className="zalo-params-text">{paramsOfRow(row)}</span>
          <Button
            variant="outlined"
            size="sm"
            aria-label={
              row.kind === 'event' ? t.actions.copyFor(row.name) : t.handover.copyFor(row.name)
            }
            leadingIcon={<Icon name="content_copy" size={16} aria-hidden />}
            onClick={() => void copy(paramsOfRow(row))}
          >
            {t.actions.copy}
          </Button>
        </span>
      ),
    },
    {
      key: 'templateId',
      header: w.templateId,
      width: '360px',
      render: (row) => {
        const section = sectionOf(row);
        if (editingRows.has(row.key)) {
          const dirty = isDirty(section);
          return (
            <span className="zalo-row-actions zalo-template-id-cell">
              <TextField
                aria-label={t.fields.templateIdFor(row.name)}
                aria-describedby={TEMPLATE_ID_HELP}
                value={templateIdOf(row)}
                onChange={(event) => {
                  if (row.kind === 'event') {
                    change({
                      templates: { ...(values?.templates ?? {}), [row.code]: event.target.value },
                    });
                  } else {
                    changeHandover(row.code, event.target.value);
                  }
                }}
                error={templateErrorOf(row)}
              />
              <Button
                variant="outlined"
                size="sm"
                aria-label={`${row.name} ${t.actions.revert}`}
                onClick={() => revert(section)}
              >
                {t.actions.revert}
              </Button>
              <Button
                size="sm"
                aria-label={`${row.name} ${t.actions.save}`}
                disabled={!dirty || replace.isSaving}
                loading={
                  replace.isSaving &&
                  pendingRef.current !== null &&
                  sectionKey(pendingRef.current.section) === row.key
                }
                onClick={() => save(section)}
              >
                {t.actions.save}
              </Button>
            </span>
          );
        }
        const id = templateIdOf(row).trim();
        return (
          <span className="zalo-row-actions zalo-template-id-cell">
            <span>{id === '' ? t.values.none : id}</span>
            <Button
              variant="outlined"
              size="sm"
              aria-label={`${row.name} ${t.actions.change}`}
              leadingIcon={<Icon name="edit" size={16} aria-hidden />}
              onClick={() => setEditingRows((current) => new Set(current).add(row.key))}
            >
              {t.actions.change}
            </Button>
          </span>
        );
      },
    },
  ];
  const orderedColumns = useColumnOrder('omf-mes:zalo-connection:columns:order', templateColumns);
  const resizable = useColumnWidths('omf-mes:zalo-connection:columns:v3', orderedColumns);
  const fit = useFitColumns(resizable.columns);

  const connectionBox = (): ReactNode => {
    if (connection.isError) {
      return <LoadErrorAlert error={connection.error} onRetry={() => void connection.refetch()} />;
    }
    if (connection.isPending || values === null) return <Skeleton variant="rect" height="10rem" />;

    const data = connection.data;
    const hasConnectionError = data.status === 'REAUTH_REQUIRED' || data.lastErrorCode !== null;
    const tokenTimes = [
      { label: t.fields.expiresAt, value: data.accessTokenExpiresAt },
      { label: t.fields.refreshedAt, value: data.lastRefreshedAt },
    ].flatMap((item) =>
      item.value === null
        ? []
        : [{ label: item.label, value: formatPlantDateTime(item.value) ?? item.value }],
    );

    return (
      <>
        <div className="zalo-connection-head">
          <h2 className="pane-title">{t.panes.connection}</h2>
          {(hasConnectionError || !data.deliveryEnabled) && (
            <div className="zalo-status" role="group" aria-label={t.panes.status}>
              {hasConnectionError && (
                <Chip size="sm" status="warning">
                  {t.chips.connectionError}
                </Chip>
              )}
              {!data.deliveryEnabled && (
                <Chip size="sm" status="idle">
                  {t.chips.deliveryOff}
                </Chip>
              )}
            </div>
          )}
        </div>
        {data.status === 'REAUTH_REQUIRED' && data.lastErrorCode === null && (
          <AlertBanner variant="error">{t.state.reauth}</AlertBanner>
        )}
        {data.lastErrorCode !== null && (
          <AlertBanner variant="error">
            <div className="zalo-error-line">
              <span>
                {t.state.lastError(data.lastErrorCode)}
                {data.status === 'REAUTH_REQUIRED' && <> {t.state.reauth}</>}
              </span>
              <Button
                variant="outlined"
                size="sm"
                className="zalo-error-toggle"
                aria-expanded={errorDetailOpen}
                trailingIcon={<Icon name="chevron_right" size={16} aria-hidden />}
                onClick={() => setErrorDetailOpen((open) => !open)}
              >
                {t.actions.errorDetail}
              </Button>
            </div>
            {errorDetailOpen && (
              <dl className="zalo-error-detail-list">
                <dt>{t.fields.errorCode}</dt>
                <dd>{data.lastErrorCode}</dd>
                <dt>{t.fields.errorMessage}</dt>
                <dd>{data.lastErrorMessage ?? t.values.none}</dd>
              </dl>
            )}
          </AlertBanner>
        )}
        {feedback('connection')}

        <div className="zalo-form">
          {plainRow(
            'appId',
            t.fields.appId,
            <TextField
              aria-label={t.fields.appId}
              inputMode="numeric"
              value={values.appId}
              onChange={(event) => change({ appId: event.target.value })}
              error={fieldError('appId')}
            />,
            baseline?.appId ?? '',
            false,
          )}
          {secretRow('secretKey', t.fields.secretKey, data.secretKeySet)}
          {secretRow(
            'refreshToken',
            t.fields.refreshToken,
            data.refreshTokenSet,
            tokenTimes.length > 0 ? (
              <dl className="zalo-token-times">
                {tokenTimes.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null,
          )}
          {plainRow(
            'paramMaxLength',
            t.fields.paramMaxLength,
            <div className="zalo-param-max">
              <TextField
                aria-label={t.fields.paramMaxLength}
                required
                containerClassName={
                  values.paramMaxLength.trim() === '' ? 'zalo-required-empty' : undefined
                }
                inputMode="numeric"
                value={values.paramMaxLength}
                onChange={(event) => change({ paramMaxLength: event.target.value })}
                error={fieldError('paramMaxLength')}
              />
              <span className="zalo-param-unit">{t.values.charUnit}</span>
            </div>,
            baseline === null || baseline.paramMaxLength === ''
              ? ''
              : `${baseline.paramMaxLength}${t.values.charUnit}`,
            true,
          )}
        </div>
        <div className="zalo-connection-foot">{sectionActions(CONNECTION_SECTION)}</div>
      </>
    );
  };

  const templateList = (): ReactNode => {
    if (connection.isError) return null;
    if (connection.isPending || values === null) return <Skeleton variant="rect" height="12rem" />;

    return (
      <>
        {feedback('template')}
        <div
          ref={fit.ref}
          className="inspection-queue-table notify-list-table notify-list-centered zalo-template-table"
          style={resizable.style}
        >
          <Table
            density="compact"
            columns={fit.columns}
            rows={templatePage.rows}
            getRowId={(row) => row.key}
            aria-label={w.list}
            empty={<EmptyState size="sm" live title={w.empty} />}
          />
        </div>
        <PageNav {...templatePage.nav} buttonSize="md" />
      </>
    );
  };

  const listSearch = (
    <div className="filter-bar zalo-template-search">
      <div className="field-cell zalo-search-cell">
        <label className="field-label" htmlFor={SEARCH_ID}>
          {w.search}
        </label>
        <SearchInput
          id={SEARCH_ID}
          containerClassName="zalo-search-input"
          value={search}
          placeholder={w.searchPlaceholder}
          onChange={(event) => setSearch(event.target.value)}
          onSearch={(value) => setKeyword(value)}
          clearLabel={messages.common.clear}
        />
      </div>
      <div className="filter-actions field-cell-unlabeled zalo-search-actions">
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
  );

  const hasUnsavedChanges =
    values !== null &&
    baseline !== null &&
    (!sameValues(values, baseline) || !sameHandover(handover, handoverBaseline));

  return (
    <div className="list-detail-workspace zalo-workspace">
      <LeaveGuard
        when={hasUnsavedChanges}
        discardTitle={leave.title}
        discardBody={leave.body}
        stayLabel={leave.keep}
        leaveLabel={leave.confirm}
        showCloseButton={false}
        size="sm"
      />

      <section className="pane zalo-template-box" aria-label={t.panes.templates}>
        {listSearch}
      </section>

      <section className="pane zalo-pane zalo-connection-box" aria-label={t.panes.connection}>
        {connectionBox()}
      </section>

      <section className="pane list-detail-list zalo-template-list" aria-label={w.list}>
        <div className="po-board-list-head">
          <h2 className="pane-title">{w.list}</h2>
          {connection.data !== undefined && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(shownTemplates.length)}
            </span>
          )}
          <InfoTip text={t.handover.templateIdHelp} />
          <span id={TEMPLATE_ID_HELP} className="visually-hidden">
            {t.handover.templateIdHelp}
          </span>
        </div>
        {templateList()}
      </section>
    </div>
  );
};
