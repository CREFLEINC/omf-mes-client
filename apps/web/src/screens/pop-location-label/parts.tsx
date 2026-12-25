import { messages } from '@omf-mes/i18n';

import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import type { PrintReport } from './mutations';
import { ReissueDialog } from './reissue-dialog';
import type { useLocationLabel } from './use-location-label';

type LocationLabel = ReturnType<typeof useLocationLabel>;

const t = messages.popLocationLabel;

export const failureTextOf = (
  failures: readonly PrintReport[],
  locationNameOf: (targetId: number) => string,
): string =>
  failures
    .map((each) =>
      t.print.failedAt(
        locationNameOf(each.targetId),
        each.attempt.kind === 'failed' ? each.attempt.reason : '',
      ),
    )
    .join(' · ');

export const LocationPrinter = ({ label: { printer, isBusy } }: { label: LocationLabel }) => (
  <PopTopPrinter>
    <PrinterChip
      printers={printer.views}
      selected={printer.views?.find((each) => each.printerName === printer.name) ?? null}
      isLoading={printer.query.isPending}
      isError={printer.query.isError}
      isLocked={isBusy}
      onRetry={() => void printer.query.refetch()}
      onSelect={printer.select}
      showNone
      noneLabel={messages.productionResult.flow.work.printerNone}
    />
  </PopTopPrinter>
);

export const LocationReissue = ({ label: { reissue } }: { label: LocationLabel }) =>
  reissue.isOpen ? (
    <ReissueDialog
      reissueCount={reissue.count}
      reasons={reissue.reasons.data ?? []}
      reasonsFailed={reissue.reasons.isError}
      value={reissue.reasonCode}
      onChange={reissue.setReasonCode}
      isSaving={reissue.isSaving}
      onConfirm={reissue.confirm}
      onClose={reissue.close}
    />
  ) : null;
