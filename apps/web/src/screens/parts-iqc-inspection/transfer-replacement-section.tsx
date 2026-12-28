import { AlertBanner, Button, TextField, useToast, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { formatBaseQty } from '../../patterns/package-qty';
import { runRequest, toApiError } from '../../patterns/request';
import { returnPlanLabel } from '../disposition-decision/disposition-codes';
import { DocumentLink, RejectionLink } from '../incoming-rejection/document-link';
import { incomingRejectionKeys } from '../incoming-rejection/queries';
import {
  checkDraft,
  draftOf,
  toReplacementBody,
  type ReplacementDraft,
  type TransferReplacementCandidate,
} from './transfer-replacement';

const t = messages.iqcInboundLot.transferReplacement;
const EMPTY = messages.common.reference.empty;

const keyOf = (stockTransferId: number) =>
  ['stock-transfer-replacements', stockTransferId] as const;

const useCandidates = (stockTransferId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: keyOf(stockTransferId),
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/stock-transfers/{stockTransferId}/replacement-candidates', {
          params: { path: { stockTransferId } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

const useAutoIds = (stockTransferId: number, enabled: boolean): ReadonlySet<number> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [...keyOf(stockTransferId), 'transfer'],
    enabled,
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/stock-transfers/{stockTransferId}', {
          params: { path: { stockTransferId } },
          signal,
        }),
      ),
  });
  return new Set(
    (query.data?.stockTransfer.replacements ?? [])
      .filter((row) => row.auto)
      .map((row) => row.returnStockTransferId),
  );
};

const saveErrorText = (cause: unknown): string => {
  const error = toApiError(cause);
  if (error.kind !== 'validation') return t.saveFailed;
  const text = [...new Set(error.errors.map((each) => each.message))].join(' ');
  return text === '' ? t.saveFailed : text;
};

export interface TransferReplacementSectionProps {
  stockTransferId: number;
  stockTransferNo: string;
  itemId: number;
  receivedQty: number;
  uomCode: string;
}

export const TransferReplacementSection = ({
  stockTransferId,
  stockTransferNo,
  itemId,
  receivedQty,
  uomCode,
}: TransferReplacementSectionProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const candidates = useCandidates(stockTransferId);
  const [draft, setDraft] = useState<ReplacementDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const all = candidates.data ?? [];
  const choices = all.filter((row) => row.itemId === itemId);
  const linked = choices.filter((row) => row.thisTransferQty > 0);
  const autoIds = useAutoIds(stockTransferId, linked.length > 0);

  if (candidates.isError) {
    return <LoadErrorAlert error={candidates.error} onRetry={() => void candidates.refetch()} />;
  }
  if (choices.length === 0) return null;

  const editing = draft !== null;
  const errors = editing ? checkDraft(choices, draft, receivedQty, uomCode) : [];
  const badIds = new Set(errors.map((error) => error.returnStockTransferId));

  const close = (): void => {
    setDraft(null);
    setSaveError(null);
  };

  const save = async (): Promise<void> => {
    if (draft === null || errors.length > 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await runRequest(() =>
        client.PUT('/logistics/stock-transfers/{stockTransferId}/replacements', {
          params: { path: { stockTransferId } },
          body: toReplacementBody(all, itemId, draft),
        }),
      );
      queryClient.setQueryData(keyOf(stockTransferId), saved.items);
      void queryClient.invalidateQueries({ queryKey: keyOf(stockTransferId) });
      void queryClient.invalidateQueries({ queryKey: incomingRejectionKeys.all });
      toast.show({ variant: 'success', description: t.saved(stockTransferNo) });
      close();
    } catch (cause) {
      setSaveError(saveErrorText(cause));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<TransferReplacementCandidate>[] = [
    {
      key: 'returnTransferNo',
      header: t.columns.returnTransferNo,
      width: '176px',
      align: 'center',
      render: (row) =>
        editing ? (
          row.returnStockTransferNo
        ) : (
          <>
            <DocumentLink
              typeCode="STOCK_TRANSFER"
              documentId={row.returnStockTransferId}
              documentNo={row.returnStockTransferNo}
            />
            {autoIds.has(row.returnStockTransferId) && (
              <span className="parts-iqc-muted">{` ${t.auto}`}</span>
            )}
          </>
        ),
    },
    {
      key: 'returnPlan',
      header: t.columns.returnPlan,
      width: '80px',
      align: 'center',
      render: (row) => returnPlanLabel(row.returnPlanCode) ?? EMPTY,
    },
    editing
      ? {
          key: 'maxQty',
          header: t.columns.maxQty,
          align: 'center',
          render: (row) => formatBaseQty(row.maxQty, uomCode),
        }
      : {
          key: 'nonconformanceNo',
          header: t.columns.nonconformanceNo,
          width: '144px',
          align: 'center',
          render: (row) => <RejectionLink id={row.nonconformanceId} no={row.nonconformanceNo} />,
        },
    {
      key: 'qty',
      header: t.columns.qty,
      align: 'center',
      width: editing ? '128px' : '88px',
      render: (row) =>
        draft === null ? (
          formatBaseQty(row.thisTransferQty, uomCode)
        ) : (
          <TextField
            size="sm"
            aria-label={t.qtyLabel(row.returnStockTransferNo)}
            inputMode="decimal"
            aria-invalid={badIds.has(row.returnStockTransferId) ? true : undefined}
            value={draft[row.returnStockTransferId] ?? ''}
            disabled={saving}
            onChange={(event) => {
              setSaveError(null);
              setDraft({ ...draft, [row.returnStockTransferId]: event.target.value });
            }}
          />
        ),
    },
  ];
  const rows = editing ? choices : linked;

  return (
    <section className="detail-section" aria-label={t.title}>
      <div className="detail-section-head">
        <h3>{t.title}</h3>
        <span className="detail-section-end">
          {editing ? (
            <>
              <Button variant="outlined" size="md" disabled={saving} onClick={close}>
                {t.cancel}
              </Button>{' '}
              <Button
                size="md"
                disabled={errors.length > 0}
                loading={saving}
                onClick={() => void save()}
              >
                {t.save}
              </Button>
            </>
          ) : (
            <Button
              variant="outlined"
              size="md"
              onClick={() => {
                setDraft(draftOf(choices));
              }}
            >
              {t.edit}
            </Button>
          )}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="field-note">{t.empty}</p>
      ) : (
        <ListTable
          label={t.title}
          storageKey="omf-mes:iqc-transfer-replacement:columns"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.returnStockTransferId)}
        />
      )}
      {errors.length > 0 && (
        <AlertBanner variant="error" title={t.errorsTitle}>
          {errors.map((error) => (
            <div key={error.text}>{error.text}</div>
          ))}
        </AlertBanner>
      )}
      {saveError !== null && <AlertBanner variant="error">{saveError}</AlertBanner>}
    </section>
  );
};
