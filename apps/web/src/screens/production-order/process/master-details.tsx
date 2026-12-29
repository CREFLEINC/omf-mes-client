import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { messages } from '@omf-mes/i18n';
import { AdjustableLayout } from './adjustable-layout';
import { BomTable, RoutingTable } from './revision-tables';

const t = messages.erpWoMaster.master;

const readableRevision = (label: string) => label.replace(/\bRev\.?\s*/g, t.revisionPrefix);

export const MissingNotice = ({ title, action }: { title: string; action?: ReactNode }) => (
  <div className="erp-wo-missing-notice">
    <p>
      <Icon name="error" size={18} aria-hidden />
      {title}
    </p>
    {action}
  </div>
);

interface Option {
  value: string;
  label: string;
}
export const MasterDetails = ({
  bomId,
  routingId,
  options,
  locked,
  itemId,
  orderItemId,
  plantId,
  quantity,
  released = false,
}: {
  bomId: string;
  routingId: string;
  options: Option[];
  locked: boolean;
  itemId?: number;
  orderItemId?: number;
  plantId?: number | null;
  quantity?: number | null;
  released?: boolean;
}) => {
  const routing = options.find((option) => option.value === routingId);
  const routingItemId = itemId ?? orderItemId;
  const bomTitle = <h2 className="section-title">{t.bomComposition}</h2>;
  const bomNote = locked && <span className="field-note erp-wo-bom-note">{t.lockedNote}</span>;
  return (
    <AdjustableLayout
      storageKey="omf-mes:work-planning:bom-routing"
      label="BOM Routing"
      initial="stack"
      className="erp-wo-master-details"
    >
      <section className="pane erp-wo-inline-revision" aria-label={t.bomDetailAria}>
        {Number(bomId) > 0 ? (
          <BomTable
            key={bomId}
            id={Number(bomId)}
            plantId={plantId}
            quantity={quantity}
            released={released}
            heading={bomTitle}
            headingAside={bomNote}
          />
        ) : (
          <>
            <div className="section-heading-row erp-wo-bom-heading">
              {bomTitle}
              {bomNote}
            </div>
            <MissingNotice
              title={t.noDefaultBom}
              action={
                <Link className="action-link-button" to="/system/erp-data/boms">
                  {t.openBomLookup}
                </Link>
              }
            />
          </>
        )}
      </section>
      <section className="pane erp-wo-inline-revision" aria-label={t.routingDetailAria}>
        <div className="section-heading-row erp-wo-routing-heading">
          <h2 className="section-title">Routing</h2>
          {routing && <span className="field-note">{readableRevision(routing.label)}</span>}
        </div>
        {routing ? (
          <>
            <RoutingTable key={routingId} id={Number(routingId)} />
            <div className="section-heading-row erp-wo-inline-routing-actions">
              {itemId != null && (
                <Link
                  className="action-link-button"
                  to={`/master-data/routing?item=${itemId}&rev=${routingId}&status=ALL`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.openRoutingManage}
                </Link>
              )}
            </div>
          </>
        ) : (
          <MissingNotice
            title={options.length === 0 ? t.noRouting : t.noDefaultRouting}
            action={
              <Link
                className="action-link-button"
                to={
                  routingItemId == null
                    ? '/master-data/routing'
                    : `/master-data/routing?item=${String(routingItemId)}&status=ALL`
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                {options.length === 0 ? t.openRoutingRegister : t.openRoutingManage}
              </Link>
            }
          />
        )}
      </section>
    </AdjustableLayout>
  );
};
