import type { components } from './generated/api';
import type { Read } from './material-stock';

interface CodeName {
  code: string;
  name: string;
}

export interface DocumentProgressLine {
  documentId: number;
  documentNo: string;
  documentDate: string;
  documentSubTypeCode: string;
  statusCode: string;
  warehouse: CodeName;
  toWarehouse: CodeName | null;
  supplier: CodeName | null;
  customer: CodeName | null;
  productionLines: { lineCode: string; lineName: string; nameVi: string | null }[];
  lineNo: number;
  itemCode: string;
  itemName: string;
  spec: string | null;
  lotNo: string;
  location: { code: string; name: string; alias: string | null };
  plannedQty: number;
  processedQty: number;
  unitCode: string;
}

export interface DocumentLinePaths {
  '/logistics/document-progress/lines': Read<
    {
      documentTypeCode: 'GOODS_RECEIPT' | 'GOODS_ISSUE';
      statusCode?: string;
      documentDateFrom?: string;
      documentDateTo?: string;
      warehouseId?: number;
      q?: string;
      cancellableOnly?: boolean;
      page?: number;
      size?: number;
    },
    { items: DocumentProgressLine[]; page: components['schemas']['PageMeta'] }
  >;
}
