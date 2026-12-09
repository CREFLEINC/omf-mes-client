import { Button, Dialog, Icon, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.shipmentRequestCreate.inspectionSkip;

/** 생략될 품목 한 줄 — 같은 품목을 창고별로 나눈 줄은 합쳐 한 줄로 보인다(서버도 품목별로 의뢰를 세운다). */
export interface SkippedItemRow {
  key: string;
  itemCode: string;
  itemName: string;
  /** 「3,000 EA」 — 단위가 섞이면 단위마다 따로 줄이 선다. */
  allocatedQty: string;
}

export interface InspectionSkipDialogProps {
  rows: readonly SkippedItemRow[];
  /** 단추 글 — S/O 편성은 「생략하고 편성」, ERP S/O 없이 생성은 「생략하고 생성」. */
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

const COLUMNS: Column<SkippedItemRow>[] = [
  { key: 'itemCode', header: t.itemCode, width: '160px', render: (row) => row.itemCode },
  { key: 'itemName', header: t.itemName, render: (row) => row.itemName },
  {
    key: 'allocatedQty',
    header: t.allocatedQty,
    align: 'end',
    width: '120px',
    render: (row) => row.allocatedQty,
  },
];

/**
 * 편성 · 생성 단추를 누를 때 검사 기준이 없어 생략될 품목을 한 번 더 확인받는다(사용자 결정 2026-12-09 안 A + B).
 * 표의 「기준 없음」 · 단추 줄 「검사 생략 N줄」은 미리 보이는 표시이고, 이 창은 되돌릴 수 없는 편성 직전의 확인이다 —
 * 생략 의뢰는 편성 때 한 번 서고 뒤에 기준을 등록해도 다시 판정하지 않는다(서버 `writeOqcRequests`).
 */
export const InspectionSkipDialog = ({
  rows,
  confirmLabel,
  onCancel,
  onConfirm,
}: InspectionSkipDialogProps) => (
  <Dialog
    open
    size="md"
    className="dialog-icon-warning"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    onClose={onCancel}
    footer={
      <>
        <Button variant="outlined" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{confirmLabel}</Button>
      </>
    }
  >
    <div className="sr-skip-confirm">
      <p>{t.description}</p>
      <Table density="compact" columns={COLUMNS} rows={[...rows]} getRowId={(row) => row.key} />
      <p className="iqc-inspection-action-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.note}
      </p>
    </div>
  </Dialog>
);
