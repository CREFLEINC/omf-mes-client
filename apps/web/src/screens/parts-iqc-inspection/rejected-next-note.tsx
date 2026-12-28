import { messages } from '@omf-mes/i18n';

import { useDispositionDecisions } from '../disposition-decision/queries';
import { toRemainingQty } from '../disposition-decision/remaining-qty';

export const RejectedNextNote = ({ nonconformanceId }: { nonconformanceId: number | null }) => {
  const decisions = useDispositionDecisions(nonconformanceId);
  const isLoading = nonconformanceId !== null && decisions.isPending;
  if (isLoading || toRemainingQty(decisions.data?.summary).isSettled) return null;
  return (
    <span className="iqc-verdict-band-end is-note">
      {messages.iqcInboundLot.detail.band.rejectedNext}
    </span>
  );
};
