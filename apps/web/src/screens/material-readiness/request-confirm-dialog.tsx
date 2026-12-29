import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead } from '../../patterns/detail-head';
import { SaveErrorBanner, type SaveErrorBannerProps } from '../../patterns/master';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import type { RequestPreviewLine } from './model';

const t = messages.materialReadiness.confirm;

export interface RequestConfirmDialogProps {
  lines: readonly RequestPreviewLine[];
  dueDate: string | null;
  isSaving: boolean;
  error: SaveErrorBannerProps['error'];
  onClose: () => void;
  onProceed: () => void;
}

export const RequestConfirmDialog = ({
  lines,
  dueDate,
  isSaving,
  error,
  onClose,
  onProceed,
}: RequestConfirmDialogProps) => (
  <Dialog
    className="readiness-confirm"
    closeOnBackdropClick={false}
    open
    showCloseButton={false}
    title={t.title}
    onClose={() => {
      if (!isSaving) onClose();
    }}
    footer={
      <>
        <Button disabled={isSaving} variant="outlined" onClick={onClose}>
          {t.close}
        </Button>
        <Button loading={isSaving} variant="filled" onClick={onProceed}>
          {t.submit}
        </Button>
      </>
    }
  >
    {error !== null && <SaveErrorBanner error={error} />}
    <div className="dialog-stack">
      {lines.some((line) => line.returnPendingQty > 0) && (
        <AlertBanner variant="warning">
          {t.returnPending(
            lines
              .filter((line) => line.returnPendingQty > 0)
              .map(
                (line) => `${line.itemName} ${formatBaseQty(line.returnPendingQty, line.uomCode)}`,
              )
              .join(', '),
          )}
        </AlertBanner>
      )}
      <DetailHead
        label={t.title}
        cells={[
          { key: 'count', label: t.count, value: t.countValue(lines.length) },
          {
            key: 'due',
            label: t.due,
            value: dueDate === null ? messages.materialReadiness.none : formatDay(dueDate),
          },
        ]}
      />
    </div>
    <div className="readiness-confirm-lines">
      <table className="replenishment-table" aria-label={t.linesLabel}>
        <thead>
          <tr>
            <th scope="col">{t.columns.code}</th>
            <th scope="col">{t.columns.name}</th>
            <th scope="col" className="is-number">
              {t.columns.qty}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.key}>
              <td data-align="start" className="replenishment-code">
                {line.itemCode}
              </td>
              <td data-align="start">{line.itemName}</td>
              <td data-align="end">{formatBaseQty(line.requestedQty, line.uomCode)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="field-note readiness-note">{t.note}</p>
  </Dialog>
);
