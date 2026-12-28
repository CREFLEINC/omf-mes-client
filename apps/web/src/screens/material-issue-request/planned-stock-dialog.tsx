import { getItem } from '@omf-mes/api-client';
import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { ItemSpec } from '../../patterns/item-spec';
import { runRequest } from '../../patterns/request';
import { splitCodeName } from '../../patterns/split-code-name';

import type { PlannedStockConflict } from './mutations';

const t = messages.materialIssueRequest;

export interface PlannedStockDialogProps {
  conflict: PlannedStockConflict;
  itemLabel: (itemId: number) => string | undefined;
  warehouseLabel: (warehouseId: number) => string;
  isSaving: boolean;
  onFix: () => void;
  onOverride?: () => void;
}

export const PlannedStockDialog = ({
  conflict,
  itemLabel,
  warehouseLabel,
  isSaving,
  onFix,
  onOverride,
}: PlannedStockDialogProps) => {
  const { client } = useApiClient();
  const unknownItems = [
    ...new Set(
      conflict.details
        .map((detail) => detail.itemId)
        .filter((itemId) => itemLabel(itemId) === undefined),
    ),
  ];
  const itemDetails = useQueries({
    queries: unknownItems.map((itemId) => ({
      queryKey: ['material-issue-request', 'conflict-item', itemId] as const,
      retry: false,
      queryFn: async () => (await runRequest(() => getItem(client, itemId))).item,
    })),
  });
  const codeNameOf = (itemId: number): { code: string; name: string } => {
    const known = itemLabel(itemId);
    if (known !== undefined) return splitCodeName(known, t.values.empty);
    const item = itemDetails[unknownItems.indexOf(itemId)]?.data;
    return item === undefined
      ? { code: String(itemId), name: t.values.empty }
      : { code: item.itemCode, name: item.itemName };
  };

  const stocked = conflict.details.filter((detail) => detail.noStockedWarehouse !== true);
  const hasNoStocked = stocked.length < conflict.details.length;
  const canOverride =
    !hasNoStocked &&
    stocked.length > 0 &&
    stocked.every((detail) => detail.overridable) &&
    onOverride !== undefined;
  const takesPlanned = stocked.some(
    (detail) => detail.takeFromPlannedQty > 0 || (detail.affectedRequests?.length ?? 0) > 0,
  );
  const title = hasNoStocked
    ? t.override.noStockedTitle
    : canOverride
      ? takesPlanned
        ? t.override.title
        : t.override.shortTitle
      : t.override.blockedTitle;
  const body = hasNoStocked
    ? t.override.noStockedRemoveBody
    : canOverride
      ? takesPlanned
        ? t.override.body
        : t.override.shortBody
      : stocked.length === 0
        ? t.override.noStockedBody
        : t.override.blockedBody;

  return (
    <Dialog
      className="dialog-icon-warning"
      open
      onClose={onFix}
      title={title}
      size="lg"
      footer={
        <>
          <Button variant="outlined" onClick={onFix}>
            {t.override.fix}
          </Button>
          {canOverride && (
            <Button loading={isSaving} onClick={onOverride}>
              {t.override.submit}
            </Button>
          )}
        </>
      }
    >
      <div className="dialog-stack">
        <p className="dialog-text">{body}</p>
        <table className="material-issue-request-conflict" aria-label={t.override.tableLabel}>
          <thead>
            <tr>
              <th scope="col">{t.override.columns.itemCode}</th>
              <th scope="col">{t.override.columns.itemName}</th>
              <th scope="col">{messages.common.itemSpec}</th>
              <th scope="col">{t.override.columns.warehouse}</th>
              <th scope="col">{t.override.columns.requested}</th>
              <th scope="col">{t.override.columns.free}</th>
              <th scope="col">{t.override.columns.take}</th>
              <th scope="col">{t.override.columns.affected}</th>
            </tr>
          </thead>
          <tbody>
            {conflict.details.map((detail) => (
              <tr key={`${String(detail.itemId)}-${String(detail.sourceWarehouseId ?? 0)}`}>
                <td data-align="start">{codeNameOf(detail.itemId).code}</td>
                <td data-align="start">{codeNameOf(detail.itemId).name}</td>
                <td data-align="start">
                  <ItemSpec of={{ itemId: detail.itemId }} />
                </td>
                <td data-align="start">
                  {detail.noStockedWarehouse === true
                    ? t.override.noStockedRow
                    : detail.sourceWarehouseId === null || detail.sourceWarehouseId === undefined
                      ? t.values.empty
                      : warehouseLabel(detail.sourceWarehouseId)}
                </td>
                <td data-align="end">{detail.requestedQty.toLocaleString('ko-KR')}</td>
                <td data-align="end">{detail.freeQty.toLocaleString('ko-KR')}</td>
                <td data-align="end">{detail.takeFromPlannedQty.toLocaleString('ko-KR')}</td>
                <td data-align="start">
                  {(detail.affectedRequests ?? [])
                    .map((request) =>
                      t.override.affected(
                        request.issueRequestNo ?? t.values.empty,
                        request.workOrderNo ?? t.values.empty,
                        request.issueWorkDate?.slice(5) ?? t.values.empty,
                      ),
                    )
                    .join(', ') || t.values.empty}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
};
