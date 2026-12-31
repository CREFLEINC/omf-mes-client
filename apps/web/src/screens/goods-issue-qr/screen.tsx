import { useSearchParams } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { SCAN_ISSUE_SEARCH } from '../../patterns/pop-label-hub';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLabelPrint } from '../pop-label-print/pc-screen';
import { PcScanIssue } from '../pop-scan-issue/pc-screen';
import { TouchGoodsIssueLabel } from './touch-screen';

export const GoodsIssueQrScreen = () => {
  const { warehouseId = null, workerNo } = usePopIdentity();
  const [search] = useSearchParams();

  if (popViewMode(warehouseId) !== 'pc') return <TouchGoodsIssueLabel />;

  return warehouseId !== null && `?${search.toString()}` === SCAN_ISSUE_SEARCH ? (
    <PcScanIssue key={warehouseId} warehouseId={warehouseId} workerNo={workerNo} />
  ) : (
    <PcLabelPrint />
  );
};
