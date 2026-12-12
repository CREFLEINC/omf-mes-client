import {
  Breadcrumb,
  Button,
  Chip,
  Dialog,
  EmptyState,
  PageHeader,
  Skeleton,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { ScreenHeader } from '../../patterns/screen-header';
import { statusWord } from '../../patterns/status-words';
import { LoadErrorBanner } from './load-error-banner';
import {
  lookupNote,
  useEquipmentOptions,
  useInspectionItemOptions,
  useUserOptions,
} from './lookups';
import {
  derivedTypeLabel,
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type OrderDraft,
} from './order-draft';
import { OrderForm } from './order-form';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import {
  useBreakdownCandidates,
  useInspectionCandidates,
  useOrderCancel,
  useOrderCreate,
  useOrderDetail,
  useOrderList,
  type OrderListQuery,
} from './queries';
import { TriggerPicker } from './trigger-picker';
import {
  ISSUED_STATUS,
  ORDER_STATUS_WORDS,
  orderStatusLabel,
  type OrderView,
  type SelectOption,
  type TriggerDraft,
} from './types';

const t = messages.maintenanceOrder;

const LIST_PAGE_SIZE = 50;

const EMPTY_ORDERS: OrderView[] = [];
const EMPTY_TRIGGERS: TriggerDraft[] = [];

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.list.notAvailable : value;

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

export const MaintenanceOrderScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);

  const statusFilter = searchParams.get('status') ?? '';
  const page = isPositiveInteger(searchParams.get('page') ?? '')
    ? Number(searchParams.get('page'))
    : 1;

  const listQuery = useMemo<OrderListQuery>(
    () => ({
      ...(statusFilter === '' ? {} : { statusCode: statusFilter }),
      ...(page > 1 ? { page } : {}),
      ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
    }),
    [statusFilter, page, pageSize],
  );

  const [draft, setDraft] = useState<OrderDraft>(EMPTY_DRAFT);
  const [triggers, setTriggers] = useState<TriggerDraft[]>(EMPTY_TRIGGERS);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [isConfirming, setConfirming] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<number | null>(null);

  const breakdowns = useBreakdownCandidates();
  const inspections = useInspectionCandidates();
  const orders = useOrderList(listQuery);
  const cancelDetail = useOrderDetail(cancelTarget);

  const equipments = useEquipmentOptions();
  const users = useUserOptions();
  const items = useInspectionItemOptions();

  const create = useOrderCreate(() => {
    setDraft(EMPTY_DRAFT);
    setTriggers(EMPTY_TRIGGERS);
    setErrors({});
    setConfirming(false);
  });

  const cancel = useOrderCancel(cancelTarget, () => {
    setCancelTarget(null);
  });

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  const rows = orders.data?.items ?? EMPTY_ORDERS;
  const pageView = toPageView(orders.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const toggleTrigger = (trigger: TriggerDraft): void => {
    setTriggers((current) => {
      const exists = current.some((item) => item.key === trigger.key);
      const next = exists
        ? current.filter((item) => item.key !== trigger.key)
        : [...current, trigger];

      setDraft((prev) => ({
        ...prev,
        target: next.length === 0 ? '' : String(next[0]?.equipmentId ?? ''),
      }));

      return next;
    });
  };

  const removeTrigger = (key: string): void => {
    setTriggers((current) => {
      const next = current.filter((item) => item.key !== key);

      setDraft((prev) => ({
        ...prev,
        target: next.length === 0 ? '' : String(next[0]?.equipmentId ?? ''),
      }));

      return next;
    });
  };

  const requestSubmit = (): void => {
    const nextErrors = validateDraft(draft, triggers);

    setErrors(nextErrors);

    if (hasErrors(nextErrors)) return;

    setConfirming(true);
  };

  const listColumns: Column<OrderView>[] = [
    {
      key: 'order',
      header: t.list.orderNo,
      render: (row) => (
        <span className="stacked-cell">
          <span>{optional(row.maintenanceOrderNo)}</span>
          <span>{optional(row.targetCode)}</span>
        </span>
      ),
    },
    {
      key: 'plannedDate',
      header: t.list.plannedDate,
      align: 'center',
      width: '104px',
      render: (row) => row.plannedDate,
    },
    {
      key: 'statusCode',
      header: t.list.status,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Chip size="sm">
          {statusWord(ORDER_STATUS_WORDS, row.statusCode, orderStatusLabel(row.statusCode))}
        </Chip>
      ),
    },
    {
      key: 'cancel',
      header: '',
      align: 'center',
      width: '80px',
      render: (row) => (
        <Button
          size="sm"
          variant="text"
          disabled={row.statusCode !== ISSUED_STATUS}
          onClick={() => {
            setCancelTarget(row.maintenanceOrderId);
          }}
        >
          {t.list.cancel}
        </Button>
      ),
    },
  ];

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />

      {(breakdowns.isError || inspections.isError) && (
        <LoadErrorBanner
          error={breakdowns.error ?? inspections.error}
          onRetry={() => {
            void breakdowns.refetch();
            void inspections.refetch();
          }}
        />
      )}

      <div className="maintenance-order-workspace">
        <ListDetailWorkspace
          storageKey="omf-mes:maintenance-order"
          list={{
            label: t.panes.triggers,
            title: t.triggers.heading,
            className: 'maintenance-order-pane',
            content: (
              <TriggerPicker
                breakdowns={breakdowns.data ?? []}
                inspections={inspections.data ?? []}
                isLoading={breakdowns.isPending || inspections.isPending}
                selected={triggers}
                equipmentOptions={toOptions(equipments.entries)}
                onToggle={toggleTrigger}
                onRemove={removeTrigger}
              />
            ),
          }}
          detail={{
            label: t.panes.form,
            className: 'maintenance-order-pane',
            content: (
              <>
                <h2 className="pane-title">{t.panes.form}</h2>
                <SaveErrorBanner error={create.error} />
                <OrderForm
                  draft={draft}
                  triggers={triggers}
                  errors={{ ...errors, ...create.fieldErrors }}
                  equipmentOptions={toOptions(equipments.entries)}
                  userOptions={toOptions(users.entries)}
                  itemOptions={toOptions(items.entries)}
                  equipmentNote={lookupNote(equipments, t.form.equipmentLookupFailed)}
                  userNote={lookupNote(users, t.form.userLookupFailed)}
                  itemNote={lookupNote(items, t.form.itemLookupFailed)}
                  isSaving={create.isSaving}
                  onChange={setDraft}
                  onSubmit={requestSubmit}
                  onReset={() => {
                    setDraft(EMPTY_DRAFT);
                    setTriggers(EMPTY_TRIGGERS);
                    setErrors({});
                    create.reset();
                  }}
                />
              </>
            ),
          }}
        />

        <section className="pane maintenance-order-pane" aria-label={t.panes.list}>
          <h2 className="pane-title">{t.panes.list}</h2>
          <SaveErrorBanner error={cancel.error} />
          {orders.isError ? (
            <LoadErrorBanner
              error={orders.error}
              onRetry={() => {
                void orders.refetch();
              }}
            />
          ) : orders.isPending ? (
            <Skeleton variant="rect" height="10rem" />
          ) : (
            <>
              <ListTable
                label={t.panes.list}
                storageKey="omf-mes:maintenance-order:columns:orders"
                className="maintenance-order-list-table"
                columns={listColumns}
                rows={rows}
                getRowId={(row) => String(row.maintenanceOrderId)}
                empty={
                  <EmptyState size="sm" live title={t.list.emptyTitle} description={t.list.empty} />
                }
              />
              <PageNav
                view={pageView}
                onChange={(nextPage) => {
                  const params = new URLSearchParams();

                  if (statusFilter !== '') params.set('status', statusFilter);
                  if (nextPage > 1) params.set('page', String(nextPage));
                  setSearchParams(params);
                }}
                sizes={PAGE_SIZES}
                onChangeSize={changePageSize}
              />
            </>
          )}
          <p className="pane-lead">{t.list.cancelLockedStatus}</p>
        </section>
      </div>

      <Dialog
        className="dialog-icon-send"
        open={isConfirming}
        onClose={() => {
          setConfirming(false);
        }}
        title={t.confirm.title}
        closeOnBackdropClick={false}
        footer={
          <>
            <Button
              variant="outlined"
              onClick={() => {
                setConfirming(false);
              }}
              disabled={create.isSaving}
            >
              {t.confirm.cancel}
            </Button>
            <Button
              onClick={() => {
                create.write(toCreateBody(draft, triggers));
              }}
              disabled={create.isSaving}
            >
              {t.confirm.submit}
            </Button>
          </>
        }
      >
        <p className="dialog-lead">
          <strong>
            {[
              derivedTypeLabel(triggers),
              t.confirm.triggerCount(triggers.length),
              t.confirm.itemCount(draft.itemIds.length),
              draft.plannedDate,
            ]
              .filter((part) => part !== '')
              .join(' · ')}
          </strong>
        </p>
      </Dialog>

      <Dialog
        className="dialog-icon-cancel"
        open={cancelTarget !== null}
        onClose={() => {
          setCancelTarget(null);
        }}
        title={t.list.cancelConfirmTitle}
        closeOnBackdropClick={false}
        footer={
          <>
            <Button
              variant="outlined"
              onClick={() => {
                setCancelTarget(null);
              }}
              disabled={cancel.isSaving}
            >
              {t.confirm.cancel}
            </Button>
            <Button
              onClick={() => {
                cancel.write(undefined);
              }}
              disabled={cancel.isSaving || cancelDetail.isPending}
            >
              {t.confirm.submit}
            </Button>
          </>
        }
      >
        <p className="dialog-lead">{t.list.cancelConfirm}</p>
      </Dialog>
    </>
  );
};
