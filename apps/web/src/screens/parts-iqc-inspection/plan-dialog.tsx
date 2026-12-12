import { Button, Chip, Dialog } from '@crefle/web-ui';
import { useNavigate } from 'react-router';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { InspectionDrawingImages } from '../../patterns/inspection-drawings';
import { useSession } from '../../patterns/session';
import { withUom } from '../iqc-inspection/uom-lookup';
import { toWebAccess } from '../../patterns/web-access';
import { specLines } from './measurement-table';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type PlanVersion = components['schemas']['InspectionPlanVersion'];

const t = messages.partsIqcInspection;
const STANDARD_PATH = '/master-data/inspection-standard';

export interface PlanDialogProps {
  planCode: string;
  itemParts: { code: string; name: string } | null;
  version: PlanVersion;
  specs: ItemSpec[];
  uomCodeOf?: (uomId: number) => string | null;
  seqNo?: number | null;
  drawings: React.ReactNode;
  onClose: () => void;
  onEdit?: (href: string) => void;
  itemLabels?: { code: string; name: string };
}

export const PlanDialog = ({
  planCode,
  itemParts,
  version,
  specs,
  uomCodeOf,
  seqNo,
  drawings,
  onClose,
  onEdit,
  itemLabels = { code: t.target.itemCode, name: t.target.itemName },
}: PlanDialogProps) => {
  const { session } = useSession();
  const navigate = useNavigate();
  const canEdit = toWebAccess(session?.permissions).allows(STANDARD_PATH);
  const sampling =
    version.samplingMethodCode === 'FULL_INSPECTION'
      ? t.plan.full
      : version.samplingRatio != null
        ? t.plan.ratio(version.samplingRatio)
        : version.samplingQty != null
          ? t.plan.qty(version.samplingQty)
          : '-';

  const facts: { label: string; value: string; emphasized?: boolean; wide?: boolean }[] = [
    { label: itemLabels.name, value: itemParts?.name ?? '-', emphasized: true, wide: true },
    { label: itemLabels.code, value: itemParts?.code ?? '-' },
    { label: t.plan.facts.planCode, value: planCode },
    { label: t.plan.version, value: t.plan.versionNo(version.planVersion) },
    ...(seqNo === undefined
      ? []
      : [{ label: t.plan.seq, value: seqNo === null ? '-' : t.plan.seqNo(seqNo) }]),
    { label: t.plan.sampling, value: sampling },
    { label: t.plan.facts.effectiveFrom, value: version.effectiveFrom },
  ];

  return (
    <Dialog
      className="dialog-icon-view"
      open
      size="lg"
      title={t.plan.title}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.close}
          </Button>
          {canEdit && (
            <Button
              variant="filled"
              onClick={() => {
                const href = `${STANDARD_PATH}?plan=${String(version.inspectionPlanId)}&ver=${String(version.inspectionPlanVersionId)}`;
                if (onEdit === undefined) void navigate(href);
                else onEdit(href);
              }}
            >
              {t.plan.edit}
            </Button>
          )}
        </>
      }
    >
      <div className="parts-iqc-plan">
        <dl className="parts-iqc-facts">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className={
                fact.wide === true ? 'parts-iqc-fact parts-iqc-fact-wide' : 'parts-iqc-fact'
              }
            >
              <dt className="field-label">{fact.label}</dt>
              <dd className={fact.emphasized === true ? 'parts-iqc-fact-key' : undefined}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>

        <section className="parts-iqc-card" aria-labelledby="parts-iqc-plan-items">
          <div className="parts-iqc-block-head">
            <h3 id="parts-iqc-plan-items">
              {t.plan.items}
              {specs.length > 0 && (
                <>
                  {' '}
                  <span className="parts-iqc-muted">{t.plan.itemCount(specs.length)}</span>
                </>
              )}
            </h3>
            {specs.length === 0 && <span className="parts-iqc-muted">{t.plan.itemsNone}</span>}
          </div>
          {specs.length > 0 && (
            <div className="parts-iqc-grid-scroll">
              <table className="parts-iqc-grid parts-iqc-plan-table">
                <thead>
                  <tr>
                    <th scope="col" className="parts-iqc-item">
                      {t.plan.no}
                    </th>
                    <th scope="col">{t.visual.checkItem}</th>
                    <th scope="col">{t.plan.method}</th>
                    <th scope="col">{t.dimension.spec}</th>
                    <th scope="col">{t.plan.count}</th>
                    <th scope="col">{t.plan.acceptance}</th>
                  </tr>
                </thead>
                <tbody>
                  {specs.map((spec, index) => {
                    const [nominal, range] = specLines(spec);
                    const unit =
                      spec.uomId == null || uomCodeOf === undefined ? null : uomCodeOf(spec.uomId);
                    const withUnit = (value: string): string =>
                      value === '-' ? value : withUom(value, unit);
                    return (
                      <tr key={spec.inspectionItemSpecId}>
                        <td data-align="end">{index + 1}</td>
                        <td>{spec.inspectionItemName}</td>
                        <td data-align="center">
                          <Chip
                            variant="status"
                            size="sm"
                            status={spec.dataTypeCode === 'BOOLEAN' ? 'info' : 'idle'}
                          >
                            {t.plan.dataTypeOf[spec.dataTypeCode] ?? spec.dataTypeCode}
                          </Chip>
                        </td>
                        <td className="parts-iqc-plan-spec">
                          {spec.dataTypeCode === 'NUMERIC'
                            ? nominal === '' || range === nominal
                              ? withUnit(nominal || range)
                              : `${withUnit(nominal)} (${withUnit(range)})`
                            : t.plan.okNg}
                        </td>
                        <td data-align="end">{spec.measurementCount}</td>
                        <td data-align="end">{spec.acceptanceNumber ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {drawings}
      </div>
    </Dialog>
  );
};

export const DrawingImages = ({
  drawings,
}: {
  drawings: { attachmentId: number; blob: Blob }[];
}) => (
  <section className="parts-iqc-card" aria-label={t.drawing.heading}>
    <div className="parts-iqc-block-head">
      <h3>{t.drawing.heading}</h3>
      {drawings.length === 0 && <span className="parts-iqc-muted">{t.drawing.none}</span>}
    </div>
    {drawings.length === 0 ? null : (
      <InspectionDrawingImages
        drawings={drawings}
        altOf={t.drawing.alt}
        labels={{ prev: t.drawing.prev, next: t.drawing.next }}
      />
    )}
  </section>
);
