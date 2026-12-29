import { Button, Radio, RadioGroup, Skeleton, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PENDING_COUNTS_KEY } from '../../patterns/pending-counts-key';
import {
  formatCustomsClearance,
  useSelectCustomsClearance,
  type CustomsCandidate,
} from '../erp-purchase-order/customs-clearance';
import type { CustomsMissingLine, WorkRecordDetail } from './forward-contract';
import { useCustomsCandidates, workRecordKeys } from './queries';

const t = messages.inboundWorkRecord.customs;

const textOf = (candidate: CustomsCandidate): string =>
  formatCustomsClearance(candidate.customsClearanceNo, candidate.customsClearanceSeq) ?? '';

const CustomsLine = ({
  line,
  candidates,
}: {
  line: CustomsMissingLine;
  candidates: readonly CustomsCandidate[];
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const select = useSelectCustomsClearance();
  const [picked, setPicked] = useState('');
  const candidate = candidates.find((option) => textOf(option) === picked);
  const label = t.line(line.erpPurchaseOrderNo, line.lineNo);

  return (
    <div className="iwr-customs-line">
      <span>{label}</span>
      <RadioGroup
        name={`customs-${String(line.purchaseOrderLineId)}`}
        orientation="horizontal"
        aria-label={label}
        value={picked}
        onChange={setPicked}
      >
        {candidates.map((option) => (
          <Radio key={textOf(option)} value={textOf(option)}>
            {textOf(option)}
          </Radio>
        ))}
      </RadioGroup>
      <Button
        size="sm"
        disabled={candidate === undefined}
        loading={select.isPending}
        onClick={() => {
          if (candidate === undefined) return;
          select.mutate(
            { purchaseOrderLineId: line.purchaseOrderLineId, candidate },
            {
              onSuccess: () => {
                toast.show({ variant: 'success', description: t.saved(label, picked) });
                void queryClient.invalidateQueries({ queryKey: workRecordKeys.all });
                void queryClient.invalidateQueries({ queryKey: PENDING_COUNTS_KEY });
              },
              onError: () => toast.show({ variant: 'error', description: t.saveFailed }),
            },
          );
        }}
      >
        {t.save}
      </Button>
    </div>
  );
};

export const CustomsSection = ({ detail }: { detail: WorkRecordDetail }) => {
  const candidates = useCustomsCandidates(detail);
  if (candidates.isError)
    return <LoadErrorAlert error={candidates.error} onRetry={() => void candidates.refetch()} />;
  if (candidates.data === undefined) return <Skeleton variant="rect" height="4rem" />;
  const choices = detail.customsMissing.flatMap((line) => {
    const options = candidates.data.get(line.purchaseOrderLineId) ?? [];
    return options.length === 0 ? [] : [{ line, options }];
  });
  if (choices.length === 0) return null;
  return (
    <section className="iwr-section" aria-label={t.title}>
      <h3 className="iwr-section-title">{t.title}</h3>
      {choices.map(({ line, options }) => (
        <CustomsLine key={line.purchaseOrderLineId} line={line} candidates={options} />
      ))}
    </section>
  );
};
