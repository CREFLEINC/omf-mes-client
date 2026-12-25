import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../../patterns/button';
import { FailureBanner } from '../../../patterns/failure-banner';
import { useLoadFailure } from '../../../patterns/load-failure';
import { plantShortDateTime } from '../../../patterns/plant-time';
import { qtyText } from '../lot-table';
import type { useOpenRequests } from './queries';
import { canCancel, stageOf, type IssueRequest } from './request';
import './panel.css';
import '../../../patterns/list-box.css';
import '../../../patterns/pda-table.css';

const t = messages.stockInquiry.request.ongoing;

export const requestedAtText = ({ releasedAt }: IssueRequest): string =>
  releasedAt ? plantShortDateTime(releasedAt) : '—';

interface OngoingRequestsProps {
  requests: ReturnType<typeof useOpenRequests>;
  qtyOf: (request: IssueRequest) => number | null;
  uomCode: string;
  disabled: boolean;
  onCancel: (request: IssueRequest) => void;
}

export const OngoingRequests = ({
  requests,
  qtyOf,
  uomCode,
  disabled,
  onCancel,
}: OngoingRequestsProps) => {
  const failureText = useLoadFailure();
  const rows = requests.data ?? [];

  return (
    <section className="stock-inquiry__section" aria-label={t.legend}>
      <h2 className="stock-inquiry__title">
        {t.legend}
        {rows.length === 0 ? null : <span className="stock-inquiry__count">{rows.length}</span>}
      </h2>
      {requests.isPending ? (
        <p role="status" className="stock-inquiry__none">
          {t.loading}
        </p>
      ) : null}
      {requests.isError ? (
        <FailureBanner
          variant="warning"
          title={failureText(requests.error, t.loadFailed)}
          action={
            <Button
              variant="text"
              onClick={() => {
                void requests.refetch();
              }}
            >
              {messages.stockInquiry.retry}
            </Button>
          }
        />
      ) : null}
      {requests.isSuccess && rows.length === 0 ? (
        <p className="stock-inquiry__none">{t.none}</p>
      ) : null}
      {rows.length === 0 ? null : (
        <div className="list-box">
          <table className="pda-table material-request__ongoing">
            <thead>
              <tr>
                <th scope="col">{t.columns.at}</th>
                <th scope="col" className="pda-table__num">
                  {t.columns.qty}
                </th>
                <th scope="col" className="material-request__stage">
                  {t.columns.stage}
                </th>
                <th scope="col" className="material-request__cancel">
                  {t.columns.cancel}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((request) => {
                const stage = stageOf(request);
                const qty = qtyOf(request);
                const shownQty = qty === null ? '—' : qtyText(qty);

                return (
                  <tr key={request.materialIssueRequestId}>
                    <td>{requestedAtText(request)}</td>
                    <td className="pda-table__num">
                      <span>{shownQty}</span>
                      {qty === null ? null : <small>{uomCode}</small>}
                    </td>
                    <td className="material-request__stage">
                      {stage === null ? null : t.stage[stage]}
                    </td>
                    <td className="material-request__cancel">
                      {canCancel(request) ? (
                        <button
                          type="button"
                          className="material-request__x"
                          aria-label={t.cancelLabel(
                            requestedAtText(request),
                            `${shownQty} ${uomCode}`.trim(),
                          )}
                          disabled={disabled}
                          onClick={() => {
                            onCancel(request);
                          }}
                        >
                          <Icon name="close" size={20} />
                        </button>
                      ) : request.replenishmentOriginCode === 'AUTO' ? (
                        <small>{t.auto}</small>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
