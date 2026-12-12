import { AlertBanner, Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner, type MasterWriteResult } from '../../patterns/master';
import { Select } from '../../patterns/select';
import type { MaterialIssueCloseRemaining } from './api-types';
import { useCloseReasons } from './queries';
import { lineClosedQty, qtyWithUom, type ReplenishmentDetailView } from './types';

const t = messages.productionWarehouseReplenishment;
const tc = t.closeDialog;

export interface CloseDialogProps {
  open: boolean;
  detail: ReplenishmentDetailView;
  close: MasterWriteResult<MaterialIssueCloseRemaining>;
  onClose: () => void;
}

export const CloseDialog = ({ open, detail, close, onClose }: CloseDialogProps) => {
  const [reason, setReason] = useState('');
  const [remark, setRemark] = useState('');
  const [tried, setTried] = useState(false);
  const reasonId = useId();
  const reasons = useCloseReasons();
  const { request, lines } = detail;
  const preview = { ...request, status: 'CLOSED' as const };

  const submit = (): void => {
    setTried(true);
    if (reason === '') return;
    close.write({
      versionNo: request.versionNo,
      reasonCode: reason,
      ...(remark.trim() === '' ? {} : { remark: remark.trim() }),
    });
  };

  return (
    <Dialog
      className="dialog-icon-lock"
      open={open}
      onClose={onClose}
      title={tc.title}
      size="md"
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {tc.cancel}
          </Button>
          <Button loading={close.isSaving} onClick={submit}>
            {tc.submit}
          </Button>
        </>
      }
    >
      <div className="dialog-stack">
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{tc.caption}</span>
          <strong>{request.no}</strong>
        </div>
        <ul className="replenishment-result-list">
          {lines
            .filter((line) => lineClosedQty(preview, line) > 0)
            .map((line) => (
              <li key={line.id}>
                {tc.line(
                  `${line.itemCode} ${line.itemName}`,
                  qtyWithUom(line.requested, line.uomCode),
                  qtyWithUom(line.issued, line.uomCode),
                  qtyWithUom(lineClosedQty(preview, line), line.uomCode),
                )}
              </li>
            ))}
        </ul>
        <p>{tc.question}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {tc.body}
        </p>
        {close.error !== null && <SaveErrorBanner error={close.error} />}
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={reasonId}>{tc.reason}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonId}
            aria-required
            placeholder={tc.reasonPlaceholder}
            value={reason === '' ? null : reason}
            invalid={tried && reason === ''}
            options={reasons.data?.options ?? []}
            onChange={(value) => {
              close.reset();
              setReason(value);
            }}
          />
        </div>
        {tried && reason === '' && <AlertBanner variant="error">{tc.reasonRequired}</AlertBanner>}
        <TextField
          label={tc.remark}
          placeholder={tc.remarkPlaceholder}
          value={remark}
          maxLength={500}
          fullWidth
          onChange={(event) => setRemark(event.target.value)}
        />
      </div>
    </Dialog>
  );
};
