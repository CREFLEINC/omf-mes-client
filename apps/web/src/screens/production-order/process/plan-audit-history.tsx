import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { createProposalReadClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { formatPlantDateTime } from '../../../patterns/plant-time';
import { PageNav } from '../../../patterns/page-nav';
import { pageSizesWith } from '../../../patterns/page-nav/page-size-param';
import { AdjustableNativeTable } from './adjustable-table';
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const t = messages.erpWoPlanning.audit;
const eventLabels: Readonly<Record<string, string>> = t.events;
const AUDIT_PAGE_SIZE = 50;
export const ProposalAuditHistory = ({ id, number }: { id: string; number: string }) => {
  const { baseUrl } = useApiClient();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(AUDIT_PAGE_SIZE);
  const query = useQuery({
    queryKey: ['production-order-proposal-audit', id, page, size],
    enabled: open,
    retry: false,
    queryFn: ({ signal }) =>
      runRequest(() =>
        createProposalReadClient(baseUrl).GET(
          '/planning/production-orders/{productionOrderId}/audit-events',
          { params: { path: { productionOrderId: Number(id) }, query: { page, size } }, signal },
        ),
      ),
  });
  return (
    <>
      <Button
        variant="text"
        size="sm"
        leadingIcon={<Icon name="history" size={16} />}
        onClick={() => setOpen(true)}
      >
        {t.button}
      </Button>
      {open && (
        <Dialog
          className="dialog-icon-history"
          open
          title={t.title(number)}
          onClose={() => setOpen(false)}
          footer={
            <Button variant="outlined" onClick={() => setOpen(false)}>
              {messages.erpWoPlanning.common.close}
            </Button>
          }
        >
          {query.isPending ? (
            <p>{t.loading}</p>
          ) : query.isError ? (
            <AlertBanner
              variant="error"
              title={t.loadFailed}
              action={
                <Button onClick={() => void query.refetch()}>
                  {messages.erpWoPlanning.common.retry}
                </Button>
              }
            />
          ) : (
            <>
              <AdjustableNativeTable
                storageKey="proposal-audit-history"
                labels={[...t.columns]}
                widths={[180, 200, 150, 200, 100]}
              >
                <tbody>
                  {query.data.items.map((event) => {
                    const after = object(event.afterValue);
                    const detail = object(after.detail);
                    return (
                      <tr key={event.auditEventId}>
                        <td data-align="center">
                          {formatPlantDateTime(event.occurredAt) ?? event.occurredAt}
                        </td>
                        <td data-align="center">
                          {eventLabels[String(after.eventCode)] ?? t.fallbackEvent}
                        </td>
                        <td>{typeof detail.planNo === 'string' ? detail.planNo : '—'}</td>
                        <td data-align="start">{event.reason ?? '—'}</td>
                        <td>{event.performedBy ?? t.system}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </AdjustableNativeTable>
              {!query.data.items.length && <p>{t.empty}</p>}
              <PageNav
                meta={query.data.page}
                sizes={pageSizesWith(AUDIT_PAGE_SIZE)}
                onChangePage={setPage}
                onChangeSize={(next) => {
                  setSize(next);
                  setPage(1);
                }}
              />
            </>
          )}
        </Dialog>
      )}
    </>
  );
};
