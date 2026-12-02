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
  /** 계획 교대(서버 #1207). 라인 없는 계획 · 사용 중 교대가 없는 공장의 옛 라인 계획은 null. */
  plannedShiftId: number | null;
  statusCode: string;
  confirmedAt: string | null;
  remarks: string | null;
  /** 낙관적 잠금 판. 서버 ETag와 같은 값이다(If-Match로 보낸다). */
  versionNo: number | null;
}

export interface ProductionPlanListResponse {
  items: ProductionPlanFact[];
  page: PageMeta;
}

export interface ProductionPlanAllResponse {
  items: ProductionPlanFact[];
  total: number;
}
