import { Button, Dialog, Icon, TextField, Tabs, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { runRequest, toApiError } from '../../patterns/request';
import { SaveErrorBanner } from '../../patterns/master';
import { InspectionHistoryPanel } from '../inspection-history/panel';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import { useDefectCodes, useInspectionItemSpecs, useMeasurements } from '../iqc-inspection/queries';
import {
  InboundAttachmentTable,
  UploadWithLotsButton,
} from '../parts-iqc-inspection/inbound-attachments';
import { ResultValues } from '../parts-iqc-inspection/result-values';
import { labelOfCode } from '../oqc-inspection/code-options';
import { CODE_GROUPS, toCodeOptions } from '../pqc-inspection/code-options';
import { useCodeValues, useInspectionPlanVersion, useUoms } from '../pqc-inspection/queries';
import { useItem } from '../production-result/flow-queries';
import { useWorkOrder } from '../production-result/queries';
import { ManualInspectionDialog, type ManualEditing } from './dialog';
import {
  type ManualInspectionType,
  cancelManualInspection,
  IQC_TYPE,
  PQC_TYPE,
  useManualInspection,
  useRefreshInspectionLists,
} from './queries';

const t = messages.manualInspection.detail;
const tc = messages.manualInspection.cancel;

const CANCELLED = 'CANCELLED';
const NO_LOTS: [] = [];
type Tab = 'info' | 'files' | 'history';

export interface ManualInspectionDetailProps {
  inspectionRequestId: number;
  inspectionTypeCode: ManualInspectionType;
}

export const ManualInspectionDetail = ({
  inspectionRequestId,
  inspectionTypeCode,
}: ManualInspectionDetailProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const refreshLists = useRefreshInspectionLists();
  const request = useManualInspection(inspectionRequestId);
  const data = request.data;
  const result = data?.results?.[0] ?? null;
  const resultId = result?.inspectionResultId ?? null;
  const owner =
    resultId === null ? undefined : { type: 'INSPECTION_RESULT' as const, id: resultId };
  const full = useQuery({
    queryKey: ['iqc-inbound-lot', 'result', resultId ?? 0] as const,
    enabled: resultId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId: resultId ?? 0 } },
          signal,
        }),
      ),
  });
  const measurements = useMeasurements(resultId);
  const planVersionId = data?.inspectionPlanVersionId ?? null;
  const specs = useInspectionItemSpecs(planVersionId);
  const planVersion = useInspectionPlanVersion(planVersionId).data ?? null;
  const defectCodes = useDefectCodes(planVersionId !== null);
  const item = useItem(data?.itemId ?? null);
  const workOrder = useWorkOrder(data?.workOrderId ?? null);
  const uoms = useUoms();
  const judgmentOptions = toCodeOptions(useCodeValues(CODE_GROUPS.overallJudgment).data ?? []);
  const [tab, setTab] = useState<Tab>('info');
  const [editing, setEditing] = useState<ManualEditing | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<ReturnType<typeof toApiError> | null>(null);
  const [revision, setRevision] = useState(0);
  const reasonId = useId();

  if (request.isPending) return <p className="field-note">{t.loading}</p>;
  if (data === undefined) return <p className="field-note">{t.unavailable}</p>;

  const cancelled = data.statusCode === CANCELLED;
  const uomCode = uoms.data?.find((uom) => uom.uomId === data.uomId)?.uomCode ?? '';
  const qty = (value: number): string =>
    uomCode === '' ? String(value) : `${String(value)} ${uomCode}`;
  const judgment = result?.overallJudgmentCode ?? data.overallJudgmentCode ?? null;
  const judgmentText = judgment === null ? '' : labelOfCode(judgmentOptions, judgment);
  const tone = cancelled
    ? 'skip'
    : judgment === 'REJECTED'
      ? 'error'
      : judgment === 'HELD'
        ? 'warning'
        : 'success';
  const canEdit =
    !cancelled && result !== null && measurements.data !== undefined && full.data !== undefined;

  const openEdit = (): void => {
    if (result === null || measurements.data === undefined || full.data === undefined) return;
    setEditing({
      request: data,
      result,
      measurements: measurements.data,
      remarks: full.data.remarks ?? '',
    });
  };

  const cancel = async (): Promise<void> => {
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelManualInspection(client, inspectionRequestId, data.versionNo ?? 0, reason);
      await Promise.all([refreshLists(), request.refetch()]);
      setCancelOpen(false);
      setReason('');
      setRevision((current) => current + 1);
      toast.show({ variant: 'success', description: tc.done });
    } catch (error) {
      setCancelError(toApiError(error));
    } finally {
      setCancelling(false);
    }
  };

  const band = (
    <div className="iqc-verdict-band" data-tone={tone} role="group" aria-label={t.band}>
      <span className="iqc-verdict-band-state">
        <Icon name={cancelled ? 'block' : 'edit_note'} size={20} aria-hidden />
        {cancelled ? t.cancelledBand : judgmentText === '' ? t.band : `${t.band} · ${judgmentText}`}
      </span>
      <span className="iqc-verdict-band-item">{t.bandNote}</span>
      {cancelled ? null : (
        <span className="iqc-verdict-band-end">
          <Button variant="outlined" size="md" disabled={!canEdit} onClick={openEdit}>
            {t.edit}
          </Button>
          <Button variant="outlined" size="md" onClick={() => setCancelOpen(true)}>
            {t.cancelAction}
          </Button>
        </span>
      )}
    </div>
  );

  const none = t.none;
  const cells: DetailHeadCell[] = [
    {
      key: 'itemCode',
      label: messages.pqcInspectionRegister.web.summary.itemCode,
      value: item.data?.itemCode ?? data.itemCode ?? '-',
      code: true,
    },
    {
      key: 'itemName',
      label: messages.pqcInspectionRegister.web.summary.itemName,
      value: item.data?.itemName ?? data.itemName ?? '-',
      size: 'wide',
    },
    itemSpecCell({ itemId: data.itemId }),
    ...(inspectionTypeCode === PQC_TYPE
      ? [
          { key: 'process', label: t.process, value: data.processName ?? none },
          { key: 'workOrder', label: t.workOrder, value: workOrder.data?.workOrderNo ?? none },
          { key: 'line', label: t.productionLine, value: data.productionLineName ?? none },
        ]
      : []),
    ...(inspectionTypeCode === IQC_TYPE
      ? [{ key: 'supplier', label: t.supplier, value: data.supplierName ?? none }]
      : []),
    { key: 'lot', label: t.lot, size: 'wide', value: data.lotNo ?? none },
    {
      key: 'qty',
      label: t.targetQty,
      size: 'wide',
      value:
        result === null
          ? qty(data.targetQty)
          : `${qty(result.inspectedQty)} (${t.judgedQty(String(result.acceptedQty), String(result.rejectedQty), String(result.heldQty))})`,
    },
    {
      key: 'plan',
      label: t.plan,
      size: 'wide',
      valueClassName: 'detail-head-action',
      value:
        planVersionId === null ? (
          t.noPlan
        ) : (
          <>
            <span>
              {planVersion === null
                ? ''
                : `${planVersion.planCode} ${messages.iqcInspection.detail.planVersion(planVersion.planVersion)}`}
            </span>
            <PlanViewLauncher
              size="sm"
              className="iqc-result-plan-link"
              inspectionPlanVersionId={planVersionId}
              label={messages.iqcInspection.detail.openPlan}
            />
          </>
        ),
    },
    {
      key: 'inspectedAt',
      label: t.inspectedAt,
      value:
        result === null ? '-' : (formatPlantDateTime(result.inspectedAt) ?? result.inspectedAt),
    },
    { key: 'inspector', label: t.inspector, value: result?.inspectorName ?? '-' },
    { key: 'requestNo', label: t.requestNo, value: data.inspectionRequestNo },
    { key: 'remarks', label: t.remarks, size: 'row', value: full.data?.remarks ?? '-' },
  ];

  return (
    <div className="parts-iqc-detail-body iqc-inbound-detail manual-insp-detail">
      <Tabs
        className="parts-iqc-detail-tabs"
        size="md"
        aria-label={data.inspectionRequestNo}
        value={tab}
        onChange={(next) => setTab(next === 'files' || next === 'history' ? next : 'info')}
        items={[
          {
            value: 'info',
            label: t.tabs.info,
            content:
              tab === 'info' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  {band}
                  <DetailHead label={t.band} cells={cells} />
                  {result === null || planVersionId === null ? null : (
                    <div className="iqc-inbound-values">
                      <ResultValues
                        inspectionResultId={result.inspectionResultId}
                        seqNo={result.seqNo}
                        uomId={data.uomId}
                        specs={specs.data ?? []}
                        defectCodes={defectCodes.data ?? []}
                      />
                    </div>
                  )}
                </div>
              ) : null,
          },
          {
            value: 'files',
            label: t.tabs.files,
            content:
              tab === 'files' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  <section className="detail-section">
                    <InboundAttachmentTable
                      inspectionRequestId={inspectionRequestId}
                      owner={owner}
                      lots={NO_LOTS}
                      uomCode={uomCode}
                      canLink={false}
                      action={
                        cancelled ? undefined : (
                          <UploadWithLotsButton
                            inspectionRequestId={inspectionRequestId}
                            owner={owner}
                            lots={NO_LOTS}
                            uomCode={uomCode}
                          />
                        )
                      }
                    />
                  </section>
                </div>
              ) : null,
          },
          {
            value: 'history',
            label: t.tabs.history,
            content:
              tab === 'history' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  <InspectionHistoryPanel
                    hideSourceLot
                    showManualEvents
                    inspectionRequestId={inspectionRequestId}
                    judgmentLabelOf={(code) => labelOfCode(judgmentOptions, code)}
                    revision={String(revision)}
                  />
                </div>
              ) : null,
          },
        ]}
      />

      {editing === null ? null : (
        <ManualInspectionDialog
          inspectionTypeCode={inspectionTypeCode}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setRevision((current) => current + 1);
            void request.refetch();
            void full.refetch();
            void measurements.refetch();
          }}
        />
      )}

      {cancelOpen && (
        <Dialog
          open
          size="sm"
          showCloseButton={false}
          closeOnBackdropClick={false}
          title={tc.title}
          onClose={() => setCancelOpen(false)}
          footer={
            <>
              <Button variant="outlined" disabled={cancelling} onClick={() => setCancelOpen(false)}>
                {tc.keep}
              </Button>
              <Button loading={cancelling} onClick={() => void cancel()}>
                {tc.confirm}
              </Button>
            </>
          }
        >
          <p className="dialog-text">{tc.body}</p>
          <div className="field-cell">
            <label className="field-label" htmlFor={reasonId}>
              {tc.reason}
            </label>
            <TextField
              id={reasonId}
              fullWidth
              placeholder={tc.reasonPlaceholder}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <SaveErrorBanner error={cancelError} />
        </Dialog>
      )}
    </div>
  );
};
