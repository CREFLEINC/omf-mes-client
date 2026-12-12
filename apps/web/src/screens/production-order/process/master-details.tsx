import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Select } from '../../../patterns/select';
import { useRoutingOperations } from '../../routing/queries';
import { AdjustableLayout } from './adjustable-layout';
import { BomTable, RoutingTable } from './revision-tables';

const readableRevision = (label: string) => label.replace(/\bRev\.?\s*/g, '개정 ');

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
  const bomTitle = <h2 className="section-title">BOM 구성</h2>;
  const bomNote = (locked || manualBom) && (
    <span className="field-note erp-wo-bom-note">
      {locked ? '편성 완료 계획 적용 개정' : '선택한 BOM 개정'}
    </span>
  );
  return (
    <AdjustableLayout
      storageKey="omf-mes:work-planning:bom-routing"
      label="BOM Routing"
      initial="stack"
      className="erp-wo-master-details"
    >
      <section className="pane erp-wo-inline-revision" aria-label="BOM 상세 정보">
        {Number(bomId) > 0 ? (
          <BomTable
            key={bomId}
            id={Number(bomId)}
            plantId={plantId}
            quantity={quantity}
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
              <p>사용할 BOM 개정을 선택하세요.</p>
            ) : (
              <MissingNotice
                title="ERP에서 받은 기본 BOM이 없습니다"
                action={
                  <Link className="action-link-button" to="/system/erp-data/boms">
                    BOM 조회 열기
                  </Link>
                }
              />
            )}
          </>
        )}
      </section>
      <section className="pane erp-wo-inline-revision" aria-label="Routing 상세 정보">
        <div className="section-heading-row erp-wo-routing-heading">
          <h2 className="section-title">Routing</h2>
          {!locked && options.length > 0 ? (
            <div className="erp-wo-inline-routing-options">
              <Select
                aria-label="Routing 개정"
                value={preview}
                disabled={disabled}
                placeholder="Routing을 선택하세요"
                options={options.map((option) => ({
                  value: option.value,
                  label: `${readableRevision(option.label)}${option.isDefault ? ' (기본)' : ''}`,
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
                  to={`/master-data/routing?item=${itemId}&rev=${preview}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Routing 관리 화면 열기 ↗
                </Link>
              )}
            </div>
          </>
        ) : (
          <MissingNotice
            title={
              options.length === 0 ? '이 품목에 등록된 Routing이 없습니다' : 'Routing을 선택하세요'
            }
            action={
              options.length === 0 && (
                <Link
                  className="action-link-button"
                  to={
                    orderItemId == null
                      ? '/master-data/routing'
                      : `/master-data/routing?item=${String(orderItemId)}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Routing 등록 화면 열기 ↗
                </Link>
              )
            }
          />
        )}
      </section>
    </AdjustableLayout>
  );
};
