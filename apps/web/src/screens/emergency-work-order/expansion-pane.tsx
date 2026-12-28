import { AlertBanner, type Column, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Select } from '../../patterns/select';
import type { ExpansionState } from './expansion';
import type { RoutingOperation } from './types';

export interface ExpansionPaneProps {
  state: ExpansionState;
  orderQtyText: string;
  uomLabel: string;
  onSelectRouting: (routingId: number) => void;
  selectedRoutingId: number | null;
}

export const ExpansionPane = ({
  state,
  orderQtyText,
  uomLabel,
  onSelectRouting,
  selectedRoutingId,
}: ExpansionPaneProps) => {
  const t = messages.emergencyWorkOrder.expansion;

  const columns: Column<RoutingOperation>[] = [
    { key: 'seq', header: t.columns.seq, align: 'center', render: (row) => row.operationSeq },
    {
      key: 'operation',
      header: t.columns.operation,
      align: 'center',
      render: (row) => row.operationName,
    },
    {
      key: 'qty',
      header: t.columns.qty,
      align: 'center',
      render: () => (uomLabel === '' ? orderQtyText : `${orderQtyText} ${uomLabel}`),
    },
  ];

  return (
    <section className="pane emergency-work-order-pane" aria-label={t.title}>
      <h2 className="pane-title">{t.title}</h2>

      {state.kind === 'idle' && <p className="emergency-work-order-empty">{t.selectItem}</p>}
      {state.kind === 'loading' && (
        <p className="emergency-work-order-empty" role="status">
          {t.loading}
        </p>
      )}
      {state.kind === 'error' && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        </div>
      )}

      {state.kind === 'needsRevision' && (
        <>
          {state.routings.length > 1 && (
            <div className="banner-slot">
              <AlertBanner variant="warning">
                {t.revisionMultiple(state.routings.length)}
              </AlertBanner>
            </div>
          )}

          <Select
            aria-label={t.revisionLabel}
            aria-required="true"
            placeholder={t.revisionLabel}
            value={selectedRoutingId === null ? null : String(selectedRoutingId)}
            onChange={(value) => {
              onSelectRouting(Number(value));
            }}
            options={state.routings.map((routing) => ({
              value: String(routing.routingId),
              label: `${routing.routingCode} ${t.revision} ${String(routing.routingVersion)} · ${t.revisionStatus(routing.statusCode)}`,
            }))}
          />

          <p className="field-note">{t.revisionChoiceReason}</p>
        </>
      )}

      {state.kind === 'ready' && (
        <>
          <dl className="emergency-work-order-expansion-summary">
            <div className="field-cell emergency-work-order-expansion-field">
              <dt className="field-label">{t.bom}</dt>
              <dd>{`${state.bom.bomCode} ${t.revision} ${String(state.bom.bomVersion)}`}</dd>
            </div>
            <div className="field-cell emergency-work-order-expansion-field">
              <dt className="field-label">{t.routing}</dt>
              <dd>{`${state.routing.routingCode} ${t.revision} ${String(state.routing.routingVersion)}`}</dd>
            </div>
          </dl>

          <div className="emergency-work-order-table">
            <Table
              density="compact"
              columns={columns}
              rows={state.operations}
              getRowId={(row) => String(row.routingOperationId)}
              caption={t.operations}
            />
          </div>

          <div className="banner-slot">
            <AlertBanner variant="info">{t.lotNotice}</AlertBanner>
          </div>
        </>
      )}
    </section>
  );
};
