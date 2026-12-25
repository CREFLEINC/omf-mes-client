import { isTransferArrivalInspection } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

const t = messages.iqcInboundLot.detail.facts;

export interface InspectionSource {
  label: string;
  no: string;
  fromPlantName: string | null;
  transferArrival: boolean;
}

interface SourceFields {
  targetTypeCode: string;
  inspectionRequestNo: string;
  inboundLotNo?: string;
  stockTransferNo?: string;
  fromPlantName?: string;
}

export const inspectionSourceOf = (inspection: SourceFields): InspectionSource =>
  isTransferArrivalInspection(inspection)
    ? {
        label: t.stockTransfer,
        no: inspection.stockTransferNo ?? inspection.inspectionRequestNo,
        fromPlantName: inspection.fromPlantName ?? null,
        transferArrival: true,
      }
    : {
        label: t.inboundLot,
        no: inspection.inboundLotNo ?? inspection.inspectionRequestNo,
        fromPlantName: null,
        transferArrival: false,
      };
