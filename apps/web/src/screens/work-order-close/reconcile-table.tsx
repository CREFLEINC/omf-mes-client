import { Button, Chip, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment, useState, type JSX } from 'react';

import type { AdjustTarget } from './adjustment-dialog';
import {
  fillQtyOf,
  formatQtyNumber,
  isExpandedByDefault,
  judgementOf,
  lotsOfMaterial,
} from './final-close-model';
import { LotReviewTable } from './lot-review-table';
import type { WorkOrderFinalClosePreview, WorkOrderFinalClosePreviewMaterial } from './queries';

const t = messages.workOrderClose.finalClose;
const BASE_COLUMN_COUNT = 8;

const qty = (value: number | null): string => (value === null ? '—' : formatQtyNumber(value));

export interface ReconcileTableProps {
  preview: WorkOrderFinalClosePreview;
  /** 등록 단추를 둘지 — 권한 · 최종 마감 전 · 대조 대상. */
  canWrite: boolean;
  onAction: (target: AdjustTarget) => void;
}

/**
 * 소모 대조표(020 시안 ② · FR-005) — 품목마다 기대 소모 · 출고 · 반영 반납 · 폐기 · 채움 · 실제 소모 · 차이. 숫자 칸은
 * 단위를 빼고 자재 칸에 「단위 EA」로 한 번 적는다. 품목 줄을 펼치면 LOT 표. 반제품 줄은 대조하지 않는다.
 *
 * ⭐ 이관(서버 #1325)이 있는 작업지시에만 출고 옆에 「이관 받음 · 이관 보냄」 칸을 둔다 — 실제 소모 = 출고 + 이관 받음 − 이관 보냄
 *    − 반납 − 폐기 + 채움이라, 칸이 없으면 줄의 셈이 맞아 보이지 않는다. 이관이 없으면 표는 종전과 같다.
 */
export const ReconcileTable = ({
  preview,
  canWrite,
  onAction,
}: ReconcileTableProps): JSX.Element => {
  const [toggled, setToggled] = useState<ReadonlySet<number>>(new Set());
  const showTransfer = preview.materials.some(
    (material) => material.transferredInQty > 0 || material.transferredOutQty > 0,
  );
  const columnCount = BASE_COLUMN_COUNT + (showTransfer ? 2 : 0);
  const expanded = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
    isExpandedByDefault(material, preview.lots) !== toggled.has(material.itemId);
  const toggle = (itemId: number): void =>
    setToggled((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });

  return (
    <div className="wide-table work-order-close-table work-order-final-close-table">
      <table>
        <caption className="visually-hidden">{t.pane}</caption>
        <thead>
          <tr>
            <th scope="col">{t.columns.material}</th>
            <th scope="col" className="is-number">
              {t.columns.expected}
            </th>
            <th scope="col" className="is-number">
              {t.columns.issued}
            </th>
            {showTransfer && (
              <>
                <th scope="col" className="is-number">
                  {t.columns.transferredIn}
                </th>
                <th scope="col" className="is-number">
                  {t.columns.transferredOut}
                </th>
              </>
            )}
            <th scope="col" className="is-number">
              {t.columns.returned}
            </th>
            <th scope="col" className="is-number">
              {t.columns.scrapped}
            </th>
            <th scope="col" className="is-number">
              {t.columns.filled}
            </th>
            <th scope="col" className="is-number">
              {t.columns.actual}
            </th>
            <th scope="col" className="is-number">
              {t.columns.diff}
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.materials.map((material) => {
            if (material.judgement === 'NOT_RECONCILED')
              return (
                <tr key={material.itemId}>
                  <td>
                    <span className="work-order-final-close-item">
                      <b>{material.itemCode}</b>
                      <span className="field-note">{material.itemName}</span>
                    </span>
                  </td>
                  <td colSpan={columnCount - 1} data-align="center">
                    <Chip variant="status" size="sm" status="idle">
                      {t.judgements.NOT_RECONCILED}
                    </Chip>
                  </td>
                </tr>
              );
            const lots = lotsOfMaterial(preview.lots, material.itemId);
            const open = expanded(material);
            const judgement = judgementOf(material);
            const fill = canWrite ? fillQtyOf(material) : null;
            return (
              <Fragment key={material.itemId}>
                <tr>
                  <td>
                    <span className="work-order-final-close-item-row">
                      {lots.length > 0 && (
                        <IconButton
                          size="sm"
                          variant="standard"
                          icon={open ? 'expand_more' : 'chevron_right'}
                          aria-expanded={open}
                          aria-label={
                            open
                              ? t.toggle.collapse(material.itemCode)
                              : t.toggle.expand(material.itemCode)
                          }
                          onClick={() => toggle(material.itemId)}
                        />
                      )}
                      <span className="work-order-final-close-item">
                        <b>{material.itemCode}</b>
                        <span className="field-note">{`${material.itemName} ${t.unit(material.uomCode)}`}</span>
                        {fill !== null && (
                          <span>
                            <Button
                              size="sm"
                              variant="outlined"
                              aria-label={t.rowActions.on(
                                t.rowActions.fill(formatQtyNumber(fill)),
                                material.itemCode,
                              )}
                              onClick={() =>
                                onAction({ kind: 'FILL', material, shortageQty: fill })
                              }
                            >
                              {t.rowActions.fill(formatQtyNumber(fill))}
                            </Button>
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.expectedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.issuedQty)}
                  </td>
                  {showTransfer && (
                    <>
                      <td className="is-number" data-align="end">
                        {qty(material.transferredInQty)}
                      </td>
                      <td className="is-number" data-align="end">
                        {qty(material.transferredOutQty)}
                      </td>
                    </>
                  )}
                  <td className="is-number" data-align="end">
                    {qty(material.returnedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.scrappedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.filledQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    <b>{qty(material.actualQty)}</b>
                  </td>
                  <td className="is-number" data-align="end">
                    <Chip variant="status" size="sm" status={judgement.tone}>
                      {judgement.text}
                    </Chip>
                  </td>
                </tr>
                {open && lots.length > 0 && (
                  <tr className="work-order-final-close-sub">
                    <td colSpan={columnCount}>
                      <LotReviewTable
                        material={material}
                        lots={lots}
                        showTransfer={showTransfer}
                        scanProcess={preview.materialInputScan}
                        canWrite={canWrite}
                        onAction={onAction}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
