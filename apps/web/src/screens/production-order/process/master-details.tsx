import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Select } from '../../../patterns/select';
import { useRoutingOperations } from '../../routing/queries';
import { AdjustableLayout } from './adjustable-layout';
import { BomTable, RoutingTable } from './revision-tables';

const readableRevision = (label: string) => label.replace(/\bRev\.?\s*/g, '개정 ');

/**
 * 없는 경우 표시 — 무엇이 없는지 한 줄과, 고칠 화면으로 가는 단추(사용자 결정 2026-11-27).
 * 설명 문장과 제목 옆 상태 칩은 두지 않는다.
 */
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
  /** ERP W/O 의 품목 — Routing 이 하나도 없을 때 등록 화면을 이 품목으로 연다. */
  orderItemId?: number;
  onRoutingChange: (value: string) => void;
  disabled?: boolean;
  /** 둘 다 주면 BOM 구성에 가용 수량·부족 판정을 보인다(omf-all-around#320). */
  plantId?: number | null;
  quantity?: number | null;
}) => {
  /* 적용한 개정이 없으면 기본 개정을 먼저 보인다. */
  const initial = routingId || (options.find((option) => option.isDefault)?.value ?? '');
  const [preview, setPreview] = useState(initial);
  useEffect(() => setPreview(initial), [initial]);
  const candidate = options.find((option) => option.value === preview);
  const operations = useRoutingOperations(candidate ? Number(preview) : null);
  /*
   * 고른 Routing 개정은 공정이 있으면 바로 계획에 쓴다 — [이 작업 순서 적용] 단추는 없앴다(사용자 지시 2026-12-03). 공정이
   * 없는 개정은 쓰지 않는다(표가 「공정이 없습니다」를 보인다).
   */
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
        {/*
         * 「ERP 기본 개정 자동 적용」 안내는 두지 않는다 — 다른 개정일 때만 알린다. 제목 바로 오른쪽에 「기준 수량 N EA」, BOM 코드 ·
         * 개정 줄은 두지 않는다(사용자 지시 2026-12-03). 기준 수량은 BOM 표가 불러와 그 줄에 둔다.
         */}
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
        {/*
         * Routing 개정 선택 칸은 카드 제목 바로 오른쪽(사용자 지시 2026-12-03) — 처음 값은 기본 개정이다(사용자 지시
         * 2026-11-27). 확정 계획이 쓰는 개정이면 고를 수 없어 이름만 둔다.
         */}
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
