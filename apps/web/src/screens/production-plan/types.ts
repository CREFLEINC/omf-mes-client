export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface ProductionPlanFact {
  productionPlanId: number;
  productionOrderId: number;
  planNo: string;
  planDate: string;
  planDateSourceCode?: 'SYSTEM' | 'USER';
  planDateCalendar?: import('@omf-mes/api-client').PlanningComponents['schemas']['PlanningCalendarDay'];
  planDateReviewRequired?: boolean;
  plannedQty: number;
  uomId: number;
  bomId: number;
  routingId: number;
  plannedLineId: number | null;
  plannedShiftId: number | null;
  lineSequenceNo?: number | null;
  setupMinutes?: number | null;
  expectedDurationSec?: number | null;
  statusCode: string;
  confirmedAt: string | null;
  remarks: string | null;
  versionNo: number | null;
  standardCycle?: { seconds: number; qty: number } | null;
  allWorkOrdersCancelled?: boolean;
}

export interface ProductionPlanListResponse {
  items: ProductionPlanFact[];
  page: PageMeta;
}

export interface ProductionPlanAllResponse {
  items: ProductionPlanFact[];
  total: number;
}
