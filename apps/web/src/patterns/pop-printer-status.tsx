/** 프린터 상태 코드 → 점 색. 모르는 값은 주의로 둔다. */
const TONE: Record<string, 'success' | 'warning' | 'error'> = {
  READY: 'success',
  BUSY: 'warning',
  OFFLINE: 'error',
  ERROR: 'error',
};

export interface PopPrinterStatusProps {
  status: string;
  text: string;
}

export const PopPrinterStatus = ({ status, text }: PopPrinterStatusProps) => (
  <span className="pop-printer-status" data-status={TONE[status] ?? 'warning'}>
    <span aria-hidden="true">●</span> {text}
  </span>
);
