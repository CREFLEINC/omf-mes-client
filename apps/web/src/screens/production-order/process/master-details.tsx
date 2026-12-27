import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { messages } from '@omf-mes/i18n';
import { Select } from '../../../patterns/select';
import { useRoutingOperations } from '../../routing/queries';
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
  period?: string;
  isDefault?: boolean;
}
export const MasterDetails = ({
  bomId,
  manualBom = false,
  routingId,
  options,
  locked,
  itemId,
  orderItemId,
  onRoutingChange,
  disabled = false,
  plantId,
  quantity,
  released = false,
}: {
  bomId: string;
  manualBom?: boolean;
  routingId: string;
  options: Option[];
  locked: boolean;
  itemId?: number;
  orderItemId?: number;
  onRoutingChange: (value: string) => void;
  disabled?: boolean;
  plantId?: number | null;
  quantity?: number | null;
  released?: boolean;
}) => {
  const initial = routingId || (options.find((option) => option.isDefault)?.value ?? '');
  const [preview, setPreview] = useState(initial);
  useEffect(() => setPreview(initial), [initial]);
  const candidate = options.find((option) => option.value === preview);
  const operations = useRoutingOperations(candidate ? Number(preview) : null);
  useEffect(() => {
    if (locked || disabled || !candidate || preview === routingId) return;
    if (!operations.isError && (operations.data?.items.length ?? 0) > 0) onRoutingChange(preview);
  }, [
    locked,
    disabled,
    candidate,
    preview,
    routingId,
    operations.data,
    operations.isError,
    onRoutingChange,
  ]);
  const bomTitle = <h2 className="section-title">{t.bomComposition}</h2>;
  const bomNote = (locked || manualBom) && (
    <span className="field-note erp-wo-bom-note">{locked ? t.lockedNote : t.selectedBomNote}</span>
  );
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
            {manualBom ? (
              <p>{t.chooseBom}</p>
            ) : (
              <MissingNotice
                title={t.noDefaultBom}
                action={
                  <Link className="action-link-button" to="/system/erp-data/boms">
                    {t.openBomLookup}
                  </Link>
                }
              />
            )}
          </>
        )}
      </section>
      <section className="pane erp-wo-inline-revision" aria-label={t.routingDetailAria}>
        <div className="section-heading-row erp-wo-routing-heading">
          <h2 className="section-title">Routing</h2>
          {!locked && options.length > 0 ? (
            <div className="erp-wo-inline-routing-options">
              <Select
                aria-label={t.routingRevisionAria}
                value={preview}
                disabled={disabled}
                placeholder={t.chooseRouting}
                options={options.map((option) => ({
                  value: option.value,
                  label: `${readableRevision(option.label)}${option.isDefault ? t.defaultSuffix : ''}`,
                }))}
                onChange={setPreview}
              />
            </div>
          ) : (
            candidate && <span className="field-note">{readableRevision(candidate.label)}</span>
          )}
        </div>
        {candidate ? (
          <>
            <RoutingTable
              key={preview}
              id={Number(preview)}
              hideHeading={!locked && options.length > 0}
            />
            <div className="section-heading-row erp-wo-inline-routing-actions">
              {itemId != null && (
                <Link
                  className="action-link-button"
                  to={`/master-data/routing?item=${itemId}&rev=${preview}&status=ALL`}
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
            title={options.length === 0 ? t.noRouting : t.chooseRouting}
            action={
              options.length === 0 && (
                <Link
                  className="action-link-button"
                  to={
                    orderItemId == null
                      ? '/master-data/routing'
                      : `/master-data/routing?item=${String(orderItemId)}&status=ALL`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.openRoutingRegister}
                </Link>
              )
            }
          />
        )}
      </section>
    </AdjustableLayout>
  );
};
