import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { activeLocale, messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../api-context';
import { describeLoadError } from '../load-error-banner';
import { ApiRequestError, runRequestWithResponse, toApiError } from '../request';
import type { ListEntry } from './lot-list-state';
import type { TraceDirection } from './types';

const t = messages.traceTree;

export const EXPORT_CAP = 200;
const TOO_LARGE_CODE = 'TRACE_EXPORT_TOO_LARGE';

export interface ExportPlan {
  lotIds: number[];
  serialNos: Record<string, string>;
}

export const exportPlan = (
  direction: TraceDirection,
  entries: readonly ListEntry[],
): ExportPlan => {
  const lotIds: number[] = [];
  const serialNos: Record<string, string> = {};
  const seen = new Set<number>();
  for (const entry of entries) {
    const id = entry.row.lot.lotId;
    if (seen.has(id)) continue;
    seen.add(id);
    lotIds.push(id);
    if (direction === 'BACKWARD' && entry.serialNo !== null) serialNos[String(id)] = entry.serialNo;
  }
  return { lotIds, serialNos };
};

export const exportFileName = (disposition: string | null, direction: TraceDirection): string => {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1];
  if (encoded !== undefined) return decodeURIComponent(encoded);
  const plain = /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1];
  return plain ?? `${direction === 'FORWARD' ? 'material' : 'product'}-trace.xlsx`;
};

export const isExportTooLarge = (error: unknown): boolean => {
  if (!(error instanceof ApiRequestError)) return false;
  if (error.httpStatus === 422) return true;
  const api = error.apiError;
  return api.kind === 'validation' && api.errors.some((item) => item.code === TOO_LARGE_CODE);
};

const saveBlob = (fileName: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const useTraceExportRun = (
  direction: TraceDirection,
  plantId: number | null,
): ((plan: ExportPlan) => Promise<void>) => {
  const { client } = useApiClient();
  return async (plan) => {
    if (plantId === null) return;
    const body = {
      plantId,
      lotIds: plan.lotIds,
      language: activeLocale(),
      ...(Object.keys(plan.serialNos).length === 0 ? {} : { serialNos: plan.serialNos }),
    };
    const { data, response } = await runRequestWithResponse(() =>
      direction === 'FORWARD'
        ? client.POST('/trace/forward-exports', { body, parseAs: 'blob' })
        : client.POST('/trace/backward-exports', { body, parseAs: 'blob' }),
    );
    saveBlob(
      exportFileName(response.headers.get('Content-Disposition'), direction),
      data as unknown as Blob,
    );
  };
};

export interface TraceExportButtonProps {
  direction: TraceDirection;
  entries: readonly ListEntry[];
  total: number | null;
  run: (plan: ExportPlan) => Promise<void>;
  isTooLarge?: (error: unknown) => boolean;
  scanMode?: boolean;
}

type Failure = { kind: 'tooLarge' } | { kind: 'other'; message: string };

export const TraceExportButton = ({
  direction,
  entries,
  total,
  run,
  isTooLarge = isExportTooLarge,
  scanMode = false,
}: TraceExportButtonProps) => {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const reasonId = useId();
  const plan = exportPlan(direction, entries);
  const count = plan.lotIds.length;
  const tooMany = count > EXPORT_CAP;
  const partial = total !== null && total > count;

  const start = async (): Promise<void> => {
    setConfirming(false);
    setBusy(true);
    try {
      await run(plan);
    } catch (error) {
      setFailure(
        isTooLarge(error)
          ? { kind: 'tooLarge' }
          : { kind: 'other', message: describeLoadError(toApiError(error)) },
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="outlined"
        leadingIcon={<Icon name="download" size={18} />}
        disabled={busy || count === 0 || tooMany}
        loading={busy}
        aria-describedby={tooMany ? reasonId : undefined}
        title={count === 0 ? t.exporting.empty : busy ? t.exporting.busy : undefined}
        onClick={() => {
          if (partial) setConfirming(true);
          else void start();
        }}
      >
        {t.export}
      </Button>
      {tooMany && (
        <span id={reasonId} className="visually-hidden">
          {t.exporting.tooMany(EXPORT_CAP)}
        </span>
      )}
      {confirming && (
        <Dialog
          className="dialog-icon-download"
          open
          size="sm"
          title={t.exporting.title}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setConfirming(false)}>
                {t.exporting.cancel}
              </Button>
              <Button onClick={() => void start()}>{t.exporting.confirm}</Button>
            </>
          }
        >
          <p>{t.exporting.body(count)}</p>
          {total !== null && <p>{t.exporting.partial(count, total)}</p>}
        </Dialog>
      )}
      {failure !== null && (
        <Dialog
          className="dialog-icon-download"
          open
          size="sm"
          title={t.exporting.title}
          onClose={() => setFailure(null)}
          footer={
            <Button variant="outlined" onClick={() => setFailure(null)}>
              {messages.common.close}
            </Button>
          }
        >
          {failure.kind === 'tooLarge' ? (
            <AlertBanner
              variant="warning"
              title={scanMode ? t.exporting.tooLargeScanTitle : t.exporting.tooLargeTitle}
            >
              {t.exporting.tooLarge}
            </AlertBanner>
          ) : (
            <AlertBanner variant="error" title={t.exporting.failedTitle}>
              {failure.message}
            </AlertBanner>
          )}
        </Dialog>
      )}
    </>
  );
};
