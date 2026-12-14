import { AlertBanner, Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ApiRequestError, toApiError } from '../../patterns/request';
import {
  customsErrorMessage,
  formatCustomsClearance,
  useSelectCustomsClearance,
  type CustomsCandidate,
} from './customs-clearance';

const t = messages.erpPurchaseOrder;

export interface CustomsCandidateLine {
  purchaseOrderLineId: number;
  label: string;
  candidates: readonly CustomsCandidate[];
}

const textOf = (candidate: CustomsCandidate): string =>
  formatCustomsClearance(candidate.customsClearanceNo, candidate.customsClearanceSeq) ??
  t.values.missing;

export const CustomsCandidatePicker = ({
  lines,
  onSelected,
}: {
  lines: readonly CustomsCandidateLine[];
  onSelected?: (purchaseOrderLineId: number) => void;
}) => {
  const toast = useToast();
  const select = useSelectCustomsClearance();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const open = lines.filter((line) => !chosen.has(line.purchaseOrderLineId));

  if (open.length === 0) return null;

  const pending = select.isPending ? select.variables : undefined;

  return (
    <AlertBanner variant="warning" title={t.customs.multipleTitle}>
      <p className="customs-picker-guide">{t.customs.multipleGuide}</p>
      <ul className="customs-picker-lines">
        {open.map((line) => (
          <li key={line.purchaseOrderLineId}>
            <span className="customs-picker-label">{line.label}</span>
            {line.candidates.map((candidate) => {
              const text = textOf(candidate);
              const isPending =
                pending?.purchaseOrderLineId === line.purchaseOrderLineId &&
                pending.candidate === candidate;
              return (
                <Button
                  key={text}
                  size="sm"
                  variant="outlined"
                  aria-label={t.customs.selectCandidate(line.label, text)}
                  loading={isPending}
                  disabled={select.isPending}
                  onClick={() => {
                    select.reset();
                    select.mutate(
                      { purchaseOrderLineId: line.purchaseOrderLineId, candidate },
                      {
                        onSuccess: () => {
                          setChosen((prev) => new Set(prev).add(line.purchaseOrderLineId));
                          toast.show({
                            variant: 'success',
                            description: t.customs.selected(line.label, text),
                          });
                          onSelected?.(line.purchaseOrderLineId);
                        },
                      },
                    );
                  }}
                >
                  {text}
                </Button>
              );
            })}
          </li>
        ))}
      </ul>
      {select.isError && (
        <AlertBanner variant="error" title={t.customs.selectFailedTitle}>
          {customsErrorMessage(
            toApiError(select.error),
            select.error instanceof ApiRequestError ? select.error.httpStatus : undefined,
          )}
        </AlertBanner>
      )}
    </AlertBanner>
  );
};
