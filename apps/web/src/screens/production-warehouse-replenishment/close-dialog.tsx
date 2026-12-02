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

/** 잔량 마감 창(US3-1) — 사유 코드(공통코드) 필수, 메모 선택. 줄마다 닫을 남은 양을 보인다. */
export const CloseDialog = ({ open, detail, close, onClose }: CloseDialogProps) => {
  const [reason, setReason] = useState('');
  const [remark, setRemark] = useState('');
  const [tried, setTried] = useState(false);
  const reasonId = useId();
  const reasons = useCloseReasons();
  const { request, lines } = detail;
  /* 마감하면 줄의 미출고분이 닫힌다 — 미리 보이는 양은 지금 상태를 마감했다고 보고 센다. */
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
      {/* 확인 팝업 시안(#360) — 대상 상자 · 줄별 남은 양 · 질문 · 안내 줄. 사유 · 메모 칸은 그 아래 그대로. */}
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
        {/* 사유 · 메모 칸 — 다른 입력 팝업과 같이 이름(필수는 빨간 *) 위, 칸은 팝업 폭에 맞춘다(omf-all-around#378). */}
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
