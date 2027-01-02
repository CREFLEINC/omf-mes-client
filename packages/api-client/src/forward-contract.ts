import type { paths as InspectionPlanUpdatePaths } from './generated/inspection-plan-update';
import type {
  components as ManualInspectionComponents,
  paths as ManualInspectionPaths,
} from './generated/manual-inspection';
import type { paths as InternalOrderPaths } from './generated/mes-internal-order';
import type { components, paths } from './generated/api';
import type { paths as MaterialPaths } from './generated/release-materials';
import type { MaterialReadinessPaths } from './material-readiness';
import type { DocumentLinePaths } from './document-lines';
import type { PickingIssueScanPaths } from './picking-issue-scans';
import type { PickingZonePaths } from './picking-zones';
import type { PutawayBatchPaths } from './putaway-batch';
import type { LightReadPaths } from './light-reads';
import type { ListExtraPaths } from './list-extras';
import type { MaterialStockPaths } from './material-stock';
import type { ReceiptLookupPaths } from './receipt-lookup';
import type { WarehouseInOutPaths } from './warehouse-in-outs';
import type {
  components as PlanningComponents,
  paths as PlanningPaths,
} from './generated/planning-calendar';
import type {
  components as StockDirectRegistrationComponents,
  paths as StockDirectRegistrationPaths,
} from './generated/stock-direct-registration';

export type TerminalRegistrationStatusCode = 'UNREGISTERED' | 'REGISTERED' | 'NOT_APPLICABLE';

export interface TerminalRegistrationConfirmation {
  terminalId: number;
  tokenVersion: number;
  registrationStatusCode: 'REGISTERED';
  registrationConfirmedAt: string;
}

export interface SessionWorker {
  workerId: number;
  workerNo: string;
  workerName: string;
}

export interface FourMChangeForward {
  changeTypeCode?: string;
  remarks?: string;
}

export type InspectionResultConfirmForward = Omit<
  components['schemas']['InspectionResultConfirm'],
  'fourMChange'
> & {
  fourMChange?: FourMChangeForward | null;
};

type InspectionConfirmPath = paths['/quality/inspection-results/{inspectionResultId}:confirm'];

export type InspectionResultCreateForward = Omit<
  components['schemas']['InspectionResultCreate'],
  'fourMChange'
> & {
  fourMChange?: FourMChangeForward | null;
};

export type InspectionResultUpdateForward = Omit<
  components['schemas']['InspectionResultUpdate'],
  'fourMChange'
> & {
  fourMChange?: FourMChangeForward | null;
};

type InspectionResultsPath = paths['/quality/inspection-results'];
type InspectionResultPath = paths['/quality/inspection-results/{inspectionResultId}'];

type DefectRecordsGet = paths['/quality/defect-records']['get'];

export type DefectRecordListQueryForward = Omit<
  DefectRecordsGet['parameters']['query'],
  'detectedFrom' | 'detectedTo'
> & { detectedFrom?: string; detectedTo?: string };

export type DashboardEquipmentStatusCode =
  'RUNNING' | 'STOPPED' | 'WAITING' | 'CHANGEOVER' | 'IDLE';

export interface DashboardEquipmentItem {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
  equipmentTypeCode: string;
  equipmentTypeName: string | null;
  productionLineId: number | null;
  productionLineName: string | null;
  statusCode: DashboardEquipmentStatusCode;
  statusSince: string | null;
  statusReasonCode: string | null;
  statusReasonName: string | null;
  todayTotalQty: number;
  todayNgQty: number;
  defectRate: number | null;
  standardCycleTimeSec: number | null;
  currentWorkOrderNo: string | null;
  currentItemCode: string | null;
  currentItemName: string | null;
}

export interface DashboardEquipment {
  asOf: string;
  statusCounts: Record<DashboardEquipmentStatusCode, number>;
  items: DashboardEquipmentItem[];
}

export interface DashboardNextShipment {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  customerName: string | null;
  requestedShipDate: string;
  requestedQty: number;
}

export interface DashboardShipment {
  todayShippedQty: number;
  todayShipmentCount: number;
  waitingRequestCount: number;
  nextShipment: DashboardNextShipment | null;
  overdueCount: number;
  oldestWaitingShipDate?: string | null;
}

export interface DashboardLotCounts {
  accepted: number;
  rejected: number;
  held: number;
}

export interface DashboardDefectPhenomenon {
  defectCodeId: number;
  defectCode: string;
  defectName: string;
  qty: number;
}

export type DashboardJudgmentCode = 'ACCEPTED' | 'REJECTED' | 'HELD';

export interface DashboardRecentLot {
  inspectionResultId: number;
  inspectedAt: string;
  counterpartName: string | null;
  equipmentCode: string | null;
  itemCode: string;
  itemName: string;
  lotNo: string | null;
  qty: number;
  judgmentCode: DashboardJudgmentCode;
}

export interface DashboardQualityTypeBlock {
  monthPassRate: number | null;
  prevMonthPassRate: number | null;
  dailyPassRates: { date: string; passRate: number | null }[];
  todayLots: DashboardLotCounts;
  monthLots: DashboardLotCounts;
  monthDefectQty: number;
  defectPhenomena: DashboardDefectPhenomenon[];
  recentLots: DashboardRecentLot[];
}

export interface DashboardLotRecordCount {
  lotCount: number;
  recordCount: number;
}

export interface DashboardQualityStatusCounts {
  INSPECTION_HELD: DashboardLotRecordCount & {
    byType: Record<'IQC' | 'PQC' | 'OQC', DashboardLotRecordCount>;
  };
  RECEIPT_HOLD: DashboardLotRecordCount;
  PQC_PENDING: DashboardLotRecordCount;
  NC_OPEN: DashboardLotRecordCount;
}

export interface DashboardOpenNonconformance {
  nonconformanceId: number;
  nonconformanceNo: string;
  itemCode: string | null;
  itemName: string | null;
  severityCode: string | null;
  severityName: string | null;
  statusCode: string;
  statusName: string | null;
  openedAt: string;
}

export interface DashboardRepeatedItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  ncCount: number;
  lastOpenedAt: string;
}

export interface DashboardQuality {
  statusCounts?: DashboardQualityStatusCounts;
  iqc: DashboardQualityTypeBlock & {
    vendorDefects: { partnerId: number; partnerName: string; rejectedQty: number }[];
    itemDefects: { itemId: number; itemCode: string; itemName: string; qty: number }[];
    fullReinspect: { inputQty: number; restoredQty: number } | null;
    receiptHoldLotCount: number;
    sortedLotCount?: number;
  };
  pqc: DashboardQualityTypeBlock & {
    pendingLotCount: number;
    reworkRequestCount: number;
    fullReinspect?: { inputQty: number; restoredQty: number } | null;
    itemDefects?: { itemId: number; itemCode: string; itemName: string; qty: number }[];
    oldestPendingSince?: string | null;
    reworkRequestCounts?: DashboardLotRecordCount;
    equipmentDefectRates: {
      equipmentId: number;
      equipmentCode: string;
      defectRate: number;
      ngQty: number;
    }[];
  };
  oqc: DashboardQualityTypeBlock & {
    customerReturnQty: number;
    returnReasons?: { reasonCode: string | null; reasonName: string | null; qty: number }[];
    dailyReturnOutQty?: { date: string; qty: number | null }[];
    pendingReturnLotCount?: DashboardLotRecordCount;
    customerDefects?: { customerId: number; customerName: string; rejectedQty: number }[];
  };
  nonconformance: {
    monthQty: number;
    phenomena: DashboardDefectPhenomenon[];
    scrapQty: number;
    reworkReleasedQty: number;
    openCount: number;
    overdueCount: number | null;
    openList?: DashboardOpenNonconformance[];
    repeatedItems?: DashboardRepeatedItem[];
    repeatedItemCount?: number;
  };
}

export interface DashboardProduction {
  totalQty: number;
  goodQty: number;
  ngQty: number;
  holdQty: number;
  defectRate: number | null;
  byItemGroup?: DashboardItemGroupProduction[];
}

export interface DashboardItemGroupProduction {
  itemGroupCode: string | null;
  itemGroupName: string | null;
  totalQty: number;
  goodQty: number;
  ngQty: number;
  defectRate: number | null;
}

export interface DashboardItemGroupDefects {
  dateFrom: string;
  dateTo: string;
  asOf: string;
  groups: (Omit<DashboardItemGroupProduction, 'goodQty'> & {
    topDefects: DashboardDefectPhenomenon[];
    otherTypedQty?: number;
    untypedNgQty: number;
  })[];
}

export interface DashboardEquipmentDetail {
  equipmentId: number;
  asOf: string;
  mold: { moldCode: string; moldName: string; cavityCount: number } | null;
  workOrder: {
    workOrderNo: string;
    orderQty: number;
    producedQty: number;
    progressRate: number | null;
  } | null;
  output: { totalQty: number; goodQty: number; ngQty: number; defectRate: number | null };
  time: {
    plannedMs: number | null;
    runningMs: number;
    stoppedMs: number;
    noWorkMs: number | null;
    availabilityRate: number | null;
  };
  standardOutput: {
    expectedQty: number | null;
    differenceQty: number | null;
    excludedSessionCount: number;
  };
  defectTypes: DashboardDefectPhenomenon[];
  untypedNgQty: number;
  stopReasons: { reasonCode: string | null; reasonName: string | null; durationMs: number }[];
}

export interface DashboardEquipmentDetailQuery {
  equipmentId: number;
}

export interface DashboardTrendItemGroup {
  itemGroupCode: string | null;
  itemGroupName: string | null;
  totalQty: number;
}

export interface DashboardTrendPointForward {
  label: string;
  value: number | null;
  byItemGroup?: DashboardTrendItemGroup[];
}

export interface DashboardSummarySections {
  production?: DashboardProduction;
  equipment?: DashboardEquipment;
  shipment?: DashboardShipment;
  quality?: DashboardQuality;
}

export interface DashboardSummaryPeriodQuery {
  dateFrom?: string;
  dateTo?: string;
}

export interface DashboardSummaryPeriod {
  dateFrom?: string;
  dateTo?: string;
}

export type DashboardCardNotYetReasonCode =
  'NO_SESSION' | 'CALENDAR_UNRESOLVED' | 'NO_PLANNED_TIME';

export interface DashboardCardForward {
  notYetReasonCode?: DashboardCardNotYetReasonCode | null;
}

export type DashboardQualityLotStatus =
  'INSPECTION_HELD' | 'RECEIPT_HOLD' | 'PQC_PENDING' | 'NC_OPEN' | 'IQC_SORTED';

export interface DashboardQualityLotItem {
  key: string;
  lotNo: string | null;
  itemCode: string;
  itemName: string;
  qty: number | null;
  unitCode: string | null;
  occurredAt: string;
  refNo: string | null;
  inspectionType: 'IQC' | 'PQC' | 'OQC' | null;
  counterpartName: string | null;
  equipmentCode: string | null;
  detail: string | null;
}

export interface DashboardQualityLots {
  status: DashboardQualityLotStatus;
  asOf: string;
  totalCount: number;
  lotCount?: number;
  recordCount?: number;
  items: DashboardQualityLotItem[];
}

export interface DashboardQualityLotsQuery {
  status: DashboardQualityLotStatus;
  plantId?: number;
  baseDate?: string;
  dateFrom?: string;
  dateTo?: string;
  inspectionType?: 'IQC' | 'PQC' | 'OQC';
}

type DashboardSummaryGet = paths['/app/dashboard-summary']['get'];

export interface ItemResourceMap {
  itemResourceMapId: number;
  plantId: number;
  itemId: number;
  processId: number | null;
  processCode: string | null;
  processName: string | null;
  equipmentId: number | null;
  equipmentCode: string | null;
  equipmentName: string | null;
  productionLineId: number | null;
  moldId: number | null;
  moldCode: string | null;
  moldName: string | null;
  isDefault: boolean;
  priorityNo: number;
  isActive: boolean;
  remarks: string | null;
  versionNo: number;
  moldChangeMinutes: number | null;
  purgeMinutes: number | null;
  moldCavityCount?: number | null;
  moldActiveCavityCount?: number | null;
}

export interface ItemResourceMapListQuery {
  plantId?: number;
  itemId?: number;
  equipmentId?: number;
  moldId?: number;
  includeInactive?: boolean;
}

export interface NoParameters {
  query?: never;
  header?: never;
  path?: never;
  cookie?: never;
}

export interface Unused {
  delete?: never;
  options?: never;
  head?: never;
  patch?: never;
  trace?: never;
}

export type PageMeta = components['schemas']['PageMeta'];

export type InspectionSheetLayoutCode = 'OP' | 'PP';
export type InspectionSheetStepCode =
  | 'PROCESS_1'
  | 'PROCESS_2'
  | 'PROCESS_3'
  | 'PROCESS_4'
  | 'PROCESS_5'
  | 'SHIPMENT'
  | 'CROSS_CHECK'
  | 'SAMPLING';
export type InspectionSheetJudgment = 'OK' | 'NG';
export type InspectionSheetMethodCode = 'FULL' | 'SAMPLE';
export type InspectionSheetLotSlot = 'PCB' | 'SD' | 'STAPLE';

export interface InspectionSheetTemplateItem {
  inspectionSheetTemplateItemId: number;
  sequenceNo: number;
  checkItemCode: string;
  nameKo: string;
  nameVi: string | null;
  methodCode: InspectionSheetMethodCode;
}

export interface InspectionSheetTemplateStep {
  stepCode: InspectionSheetStepCode;
  sequenceNo: number;
  nameKo: string;
  nameVi: string | null;
  signRequired: boolean;
  items: InspectionSheetTemplateItem[];
}

interface InspectionSheetTemplateContent {
  materialText?: string | null;
  structureText?: string | null;
  rohsFlag: boolean;
  productNameText?: string | null;
  powerText?: string | null;
  motorText?: string | null;
  remarks?: string | null;
}

export interface InspectionSheetTemplate extends Required<InspectionSheetTemplateContent> {
  inspectionSheetTemplateId: number;
  itemId: number;
  itemCode: string;
  itemName: string;
  templateVersion: number;
  templateCode: string | null;
  templateName: string | null;
  businessUnitId: number;
  formLayoutCode: InspectionSheetLayoutCode;
  statusCode: 'DRAFT' | 'CONFIRMED' | 'OBSOLETE';
  confirmedBy: number | null;
  confirmedAt: string | null;
  lotSources?: {
    slotCode: InspectionSheetLotSlot;
    itemId: number;
    itemCode: string;
    itemName: string;
  }[];
  steps?: InspectionSheetTemplateStep[];
}

export interface InspectionSheetTemplateUpdate extends InspectionSheetTemplateContent {
  templateCode?: string;
  templateName?: string;
  lotSources: { slotCode: InspectionSheetLotSlot; itemId: number }[];
  steps: {
    stepCode: InspectionSheetStepCode;
    nameKo: string;
    nameVi?: string | null;
    signRequired: boolean;
    items: {
      checkItemCode: string;
      nameKo: string;
      nameVi?: string | null;
      methodCode: InspectionSheetMethodCode;
    }[];
  }[];
}

export interface InspectionSheetTemplateCreate extends InspectionSheetTemplateUpdate {
  templateCode?: string;
  templateName: string;
  itemId: number;
  businessUnitId: number;
  formLayoutCode: InspectionSheetLayoutCode;
}

export interface InspectionSheetTemplateListQuery {
  itemId?: number;
  statusCode?: InspectionSheetTemplate['statusCode'];
  page?: number;
  size?: number;
}

export interface InspectionSheetHeaderUpdate {
  modelText?: string | null;
  specText?: string | null;
  destinationText?: string | null;
  pcbLotNo?: string | null;
  sdLotNo?: string | null;
  stapleLotNo?: string | null;
  fwProductionVersion?: string | null;
  fwQualityVersion?: string | null;
  materialText?: string | null;
  structureText?: string | null;
  rohsFlag: boolean;
  productNameText?: string | null;
  powerText?: string | null;
  motorText?: string | null;
  tempPackNote?: string | null;
  overallResultCode?: InspectionSheetJudgment | null;
}

export interface InspectionSheetNgWrite {
  foundDepartmentCode?: 'PRODUCTION' | 'QUALITY' | null;
  foundStepCode?: string | null;
  occurrenceProcessText?: string | null;
  standardNo?: string | null;
  checkItemCode?: string | null;
  ngContent: string;
  investigationText?: string | null;
  ngTypeCode?: 'WORK' | 'PART' | null;
  repairDepartmentCode?: 'PRODUCTION' | 'TECH' | null;
  repairWorkerNo?: string | null;
  repairedAt?: string | null;
  recheckResultCode?: InspectionSheetJudgment | null;
  recheckWorkerNo?: string | null;
  recheckedAt?: string | null;
}

export interface InspectionSheetNg extends Required<InspectionSheetNgWrite> {
  sequenceNo: number;
  repairWorkerName: string | null;
  recheckWorkerName: string | null;
}

export interface InspectionSheetStepResult {
  firstJudgmentCode: InspectionSheetJudgment;
  finalJudgmentCode: InspectionSheetJudgment;
  sourceCode: 'SHEET' | 'OQC';
  inspectedWorkerNo: string | null;
  inspectedWorkerName: string | null;
  inspectedAt: string;
  signedBy: number | null;
  signedByName: string | null;
  signedAt: string | null;
}

export interface InspectionSheetStep {
  stepCode: InspectionSheetStepCode;
  sequenceNo: number;
  nameKo: string;
  nameVi: string | null;
  signRequired: boolean;
  result: InspectionSheetStepResult | null;
  items: (InspectionSheetTemplateItem & { judgmentCode: InspectionSheetJudgment | null })[];
}

export interface InspectionSheet extends Required<InspectionSheetHeaderUpdate> {
  inspectionSheetId: number;
  serialNumberId: number;
  serialNo: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId: number;
  lotNo: string;
  workOrderId: number | null;
  workOrderNo: string | null;
  inspectionSheetTemplateId: number;
  templateVersion: number;
  formLayoutCode: InspectionSheetLayoutCode;
  statusCode: 'IN_PROGRESS' | 'COMPLETED';
  lotCandidates: { pcb: string[]; sd: string[]; staple: string[] };
  fourMChanges: {
    lotNo: string;
    itemCode: string;
    itemName: string;
    changeTypeCode?: string;
    remarks: string | null;
  }[];
  fourMTraceBlockedCode?: 'NOT_FINALIZED';
  writtenWorkerNo: string | null;
  writtenWorkerName: string | null;
  createdAt: string;
  approvedBy: number | null;
  approvedByName: string | null;
  approvedAt: string | null;
  checkedBy: number | null;
  checkedByName: string | null;
  checkedAt: string | null;
  steps: InspectionSheetStep[];
  ngs: InspectionSheetNg[];
  events: {
    eventCode: 'SIGN_STEP' | 'APPROVE' | 'CHECK' | 'REOPEN' | 'APPROVAL_CLEARED';
    stepCode: string | null;
    reason: string | null;
    actedBy: number | null;
    actedByName: string | null;
    actedAt: string;
  }[];
}

export type InspectionPlanCreateForward = Omit<
  components['schemas']['InspectionPlanCreate'],
  'inspectionPlanCode'
> & { inspectionPlanCode?: string };

export type InspectionItemSpecUpsertForward = Omit<
  components['schemas']['InspectionItemSpecUpsert'],
  'inspectionItemCode'
> & { inspectionItemCode?: string };

export type InspectionPlanCopy = InspectionPlanCreateForward & {
  sourceVersionId: number;
};

export interface InspectionPlanCopyResult {
  inspectionPlanId: number;
  inspectionPlanVersionId: number;
}

export interface InspectionSheetStepWrite {
  firstJudgmentCode?: InspectionSheetJudgment;
  finalJudgmentCode?: InspectionSheetJudgment;
  items: { inspectionSheetTemplateItemId: number; judgmentCode: InspectionSheetJudgment }[];
}

export type Json<T> = { headers: { [name: string]: unknown }; content: { 'application/json': T } };
export type Op<P, B, R> = { parameters: P; responses: R } & ([B] extends [never]
  ? { requestBody?: never }
  : { requestBody: B });
export interface Params<Q, H, Path> {
  query?: Q;
  header: H;
  path: Path;
  cookie?: never;
}
type IdemHeader = { 'Idempotency-Key': string; 'X-Worker-No'?: string };
type LockHeader = IdemHeader & { 'If-Match': string };
type SheetId = { inspectionSheetId: number };
type TemplateId = { inspectionSheetTemplateId: number };
type PlanVersionId = { inspectionPlanVersionId: number };
type Attachment = components['schemas']['Attachment'];
type SheetAction<Path, B = never> = Unused & {
  parameters: NoParameters;
  get?: never;
  put?: never;
  post: Op<
    Params<never, LockHeader, Path>,
    [B] extends [never] ? never : { content: { 'application/json': B } },
    { 200: Json<InspectionSheet> }
  >;
};
type SheetPut<Path, B> = Unused & {
  parameters: NoParameters;
  get?: never;
  post?: never;
  put: Op<
    Params<never, LockHeader, Path>,
    { content: { 'application/json': B } },
    { 200: Json<InspectionSheet> }
  >;
};

export type StockReinstatementCreateForward = Omit<
  components['schemas']['StockReinstatementCreate'],
  'lotHoldId' | 'releaseReasonCode'
> & {
  lotHoldId?: number | null;
  releaseReasonCode?: string | null;
};

export type StockReinstatementResponseForward = Omit<
  components['schemas']['StockReinstatementResponse'],
  'releasedLotHoldId'
> & {
  releasedLotHoldId: number | null;
};

type StockReinstatementsPath = paths['/logistics/stock-reinstatements'];

export type InspectionPlanVersionCreateForward =
  components['schemas']['InspectionPlanVersionCreate'];
export type InspectionPlanVersionUpdateForward =
  components['schemas']['InspectionPlanVersionUpdate'];
export type InspectionPlanVersionForward = components['schemas']['InspectionPlanVersion'];
export type InspectionGuideForward = components['schemas']['InspectionGuide'];

type PlansPath = paths['/quality/inspection-plans'];
type PickingOrdersPath = paths['/logistics/picking-orders'];

export type PickingReceiptState = 'IN_TRANSIT' | 'PARTIAL' | 'RECEIVED';

export type PickingOrderProgress =
  | 'ALL'
  | 'OPEN'
  | 'NO_STOCK'
  | 'WAITING'
  | 'PICKING'
  | 'DONE'
  | 'NOT_RECEIVED'
  | PickingReceiptState;

export type PickingProgressCounts = Record<
  'NOT_RECEIVED' | 'OPEN' | 'IN_TRANSIT' | 'PARTIAL',
  number
>;

export type PickingOrderForward = components['schemas']['PickingOrder'] & {
  receiptStateCode?: PickingReceiptState | null;
  issuedAt?: string | null;
  receiptLateDays?: number;
};
type PlanItemsPath = paths['/quality/inspection-plan-versions/{inspectionPlanVersionId}/items'];

export interface MobileRelease {
  versionCode: number;
  versionName: string;
  sha256: string;
  sizeBytes: number;
  required: boolean;
  minRequiredVersionCode: number;
  publishedAt: string;
}

type ManualInspectionSchemas = ManualInspectionComponents['schemas'];
export type ManualInspectionRequest = ManualInspectionSchemas['InspectionRequest'];
export type ManualInspectionCreate = ManualInspectionSchemas['InspectionRequestManualCreate'];
export type ManualInspectionUpdate = Omit<ManualInspectionCreate, 'inspectionTypeCode'>;

export interface PopRelease {
  buildId: string;
  versionName: string;
  sha256: string;
  sizeBytes: number;
  publishedAt: string;
}

export type PickingItemForward = components['schemas']['PickingItem'] & {
  packageQty?: number | null;
  packageUomCode?: string | null;
  boxQty?: number | null;
  issuedQty?: number | null;
  receivedQty?: number | null;
  inTransitQty?: number | null;
  inTransitLots?: { lotId: number; lotNo: string; qty: number }[];
};

export interface ForwardPaths {
  '/logistics/picking-orders': Omit<PickingOrdersPath, 'get'> & {
    get: Omit<PickingOrdersPath['get'], 'parameters'> & {
      parameters: Omit<PickingOrdersPath['get']['parameters'], 'query'> & {
        query?: NonNullable<PickingOrdersPath['get']['parameters']['query']> & {
          sourceDocumentTypeCode?: string;
          progress?: PickingOrderProgress;
          dueFrom?: string;
          dueTo?: string;
          q?: string;
          lineQ?: string;
          sort?: 'due';
          toWarehouseId?: number;
          withProgressCounts?: boolean;
        };
      };
    };
  };
  '/quality/inspection-plans': Omit<PlansPath, 'post' | 'get'> & {
    get: Omit<PlansPath['get'], 'parameters'> & {
      parameters: Omit<PlansPath['get']['parameters'], 'query'> & {
        query?: NonNullable<PlansPath['get']['parameters']['query']> & { hasXrf?: boolean };
      };
    };
    post: Omit<PlansPath['post'], 'requestBody'> & {
      requestBody: { content: { 'application/json': InspectionPlanCreateForward } };
    };
  };
  '/quality/inspection-plan-versions/{inspectionPlanVersionId}/items': Omit<
    PlanItemsPath,
    'put'
  > & {
    put: Omit<PlanItemsPath['put'], 'requestBody'> & {
      requestBody: {
        content: { 'application/json': { items: InspectionItemSpecUpsertForward[] } };
      };
    };
  };
  '/logistics/stock-reinstatements': Omit<StockReinstatementsPath, 'post'> & {
    post: Omit<StockReinstatementsPath['post'], 'requestBody' | 'responses'> & {
      requestBody: { content: { 'application/json': StockReinstatementCreateForward } };
      responses: Omit<StockReinstatementsPath['post']['responses'], 201> & {
        201: Json<StockReinstatementResponseForward>;
      };
    };
  };
  '/trace/serial-numbers/{serialNo}/input-materials': {
    parameters: { query?: never; header?: never; path: { serialNo: string }; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path: { serialNo: string }; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['InputMaterials'] };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/dashboard-quality-lots': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query: DashboardQualityLotsQuery;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': DashboardQualityLots };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/dashboard-item-group-defects': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query?: NonNullable<DashboardSummaryGet['parameters']['query']> &
          DashboardSummaryPeriodQuery;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': DashboardItemGroupDefects };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/dashboard-equipment-detail': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query: DashboardEquipmentDetailQuery;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': DashboardEquipmentDetail };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/dashboard-summary': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query?: NonNullable<DashboardSummaryGet['parameters']['query']> &
          DashboardSummaryPeriodQuery;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: {
            'application/json': DashboardSummaryGet['responses'][200]['content']['application/json'] &
              DashboardSummaryPeriod;
          };
        };
        403: DashboardSummaryGet['responses'][403];
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/quality/inspection-results/{inspectionResultId}:confirm': Omit<
    InspectionConfirmPath,
    'post'
  > & {
    post: Omit<InspectionConfirmPath['post'], 'requestBody'> & {
      requestBody: { content: { 'application/json': InspectionResultConfirmForward } };
    };
  };
  '/quality/inspection-results': Omit<InspectionResultsPath, 'post'> & {
    post: Omit<InspectionResultsPath['post'], 'requestBody'> & {
      requestBody: { content: { 'application/json': InspectionResultCreateForward } };
    };
  };
  '/quality/inspection-results/{inspectionResultId}': Omit<InspectionResultPath, 'put'> & {
    put: Omit<InspectionResultPath['put'], 'requestBody'> & {
      requestBody: { content: { 'application/json': InspectionResultUpdateForward } };
    };
  };
  '/quality/defect-records': Omit<paths['/quality/defect-records'], 'get'> & {
    get: Omit<DefectRecordsGet, 'parameters'> & {
      parameters: Omit<DefectRecordsGet['parameters'], 'query'> & {
        query: DefectRecordListQueryForward;
      };
    };
  };
  '/mdm/item-resource-maps': Unused & {
    parameters: NoParameters;
    get: {
      parameters: {
        query?: ItemResourceMapListQuery;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': { items: ItemResourceMap[] } };
        };
      };
    };
    put?: never;
    post: {
      parameters: {
        query?: never;
        header: { 'Idempotency-Key': string };
        path?: never;
        cookie?: never;
      };
      requestBody: {
        content: { 'application/json': components['schemas']['ItemResourceMapCreate'] };
      };
      responses: {
        201: {
          headers: { [name: string]: unknown };
          content: { 'application/json': ItemResourceMap };
        };
      };
    };
  };
  '/mdm/item-resource-maps/{itemResourceMapId}': Unused & {
    parameters: NoParameters;
    get?: never;
    put: {
      parameters: {
        query?: never;
        header: { 'Idempotency-Key': string; 'If-Match': string };
        path: { itemResourceMapId: number };
        cookie?: never;
      };
      requestBody: {
        content: { 'application/json': components['schemas']['ItemResourceMapUpdate'] };
      };
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': ItemResourceMap };
        };
      };
    };
    post?: never;
  };
  '/mdm/terminals/{terminalId}/accessible-screens': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query?: never;
        header?: never;
        path: { terminalId: number };
        cookie?: never;
      };
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': { screenCodes: string[] } };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/mdm/terminals/{terminalId}:confirm-registration': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: {
      parameters: {
        query?: never;
        header: { 'Idempotency-Key': string };
        path: { terminalId: number };
        cookie?: never;
      };
      requestBody: { content: { 'application/json': Record<string, never> } };
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': TerminalRegistrationConfirmation };
        };
      };
    };
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/quality/inspection-sheet-templates': Unused & {
    parameters: NoParameters;
    put?: never;
    get: Op<
      { query?: InspectionSheetTemplateListQuery; header?: never; path?: never; cookie?: never },
      never,
      { 200: Json<{ items: InspectionSheetTemplate[]; page: PageMeta }> }
    >;
    post: Op<
      { query?: never; header: { 'Idempotency-Key': string }; path?: never; cookie?: never },
      { content: { 'application/json': InspectionSheetTemplateCreate } },
      { 201: Json<InspectionSheetTemplate> }
    >;
  };
  '/quality/inspection-sheet-templates/{inspectionSheetTemplateId}': Omit<Unused, 'delete'> & {
    parameters: NoParameters;
    post?: never;
    delete: Op<
      { query?: never; header: IdemHeader; path: TemplateId; cookie?: never },
      never,
      { 204: { headers: { [name: string]: unknown }; content?: never } }
    >;
    get: Op<
      { query?: never; header?: never; path: TemplateId; cookie?: never },
      never,
      { 200: Json<InspectionSheetTemplate> }
    >;
    put: Op<
      Params<never, LockHeader, TemplateId>,
      { content: { 'application/json': InspectionSheetTemplateUpdate } },
      { 200: Json<InspectionSheetTemplate> }
    >;
  };
  '/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:confirm': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<Params<never, LockHeader, TemplateId>, never, { 200: Json<InspectionSheetTemplate> }>;
  };
  '/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:obsolete': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<Params<never, LockHeader, TemplateId>, never, { 200: Json<InspectionSheetTemplate> }>;
  };
  '/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:reactivate': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<Params<never, LockHeader, TemplateId>, never, { 200: Json<InspectionSheetTemplate> }>;
  };
  '/quality/inspection-plans/{inspectionPlanId}:copy': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      Params<never, IdemHeader, { inspectionPlanId: number }>,
      { content: { 'application/json': InspectionPlanCopy } },
      { 201: Json<InspectionPlanCopyResult> }
    >;
  };
  '/quality/inspection-plan-versions/{inspectionPlanVersionId}:reactivate': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      Params<never, IdemHeader, { inspectionPlanVersionId: number }>,
      never,
      { 200: Json<components['schemas']['InspectionPlanVersion']> }
    >;
  };
  '/quality/inspection-sheets:open-by-serial': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': { serialNo: string } } },
      { 200: Json<InspectionSheet> }
    >;
  };
  '/quality/inspection-sheets/{inspectionSheetId}': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      { query?: never; header?: { 'X-Worker-No'?: string }; path: SheetId; cookie?: never },
      never,
      { 200: Json<InspectionSheet> }
    >;
  };
  '/quality/inspection-sheets/{inspectionSheetId}/header': SheetPut<
    SheetId,
    InspectionSheetHeaderUpdate
  >;
  '/quality/inspection-sheets/{inspectionSheetId}/steps/{stepCode}': SheetPut<
    SheetId & { stepCode: InspectionSheetStepCode },
    InspectionSheetStepWrite
  >;
  '/quality/inspection-sheets/{inspectionSheetId}/ngs': SheetPut<
    SheetId,
    { ngs: InspectionSheetNgWrite[] }
  >;
  '/quality/inspection-sheets/{inspectionSheetId}/steps/{stepCode}:sign': SheetAction<
    SheetId & { stepCode: InspectionSheetStepCode }
  >;
  '/quality/inspection-sheets/{inspectionSheetId}:approve': SheetAction<SheetId>;
  '/quality/inspection-sheets/{inspectionSheetId}:check': SheetAction<SheetId>;
  '/quality/inspection-sheets/{inspectionSheetId}:reopen': SheetAction<SheetId, { reason: string }>;
  '/quality/inspection-plan-versions/{inspectionPlanVersionId}/drawings': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      Params<never, IdemHeader, PlanVersionId>,
      { content: { 'multipart/form-data': FormData } },
      { 201: Json<Attachment> }
    >;
  };
  '/quality/inspection-plan-versions/{inspectionPlanVersionId}/drawings/{attachmentId}': Omit<
    Unused,
    'delete'
  > & {
    parameters: NoParameters;
    get?: never;
    post?: never;
    put: Op<
      Params<never, IdemHeader, PlanVersionId & { attachmentId: number }>,
      { content: { 'multipart/form-data': FormData } },
      { 200: Json<Attachment> }
    >;
    delete: Op<
      Params<never, IdemHeader, PlanVersionId & { attachmentId: number }>,
      never,
      { 204: { headers: { [name: string]: unknown }; content?: never } }
    >;
  };
  '/app/pop-releases/latest': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': PopRelease };
        };
        401: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        403: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        404: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        503: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/mobile-releases/latest': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { 'application/json': MobileRelease };
        };
        401: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        403: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        404: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        503: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/app/mobile-releases/latest/apk': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: { ETag: string; 'Content-Length': number; [name: string]: unknown };
          content: { 'application/vnd.android.package-archive': string };
        };
        401: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        403: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        404: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
        503: {
          headers: { [name: string]: unknown };
          content: { 'application/json': components['schemas']['ErrorResponse'] };
        };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}

export interface StockDirectRegistrationBatchLine {
  itemCode?: string | null;
  lotTypeCode?: 'MATERIAL' | 'PRODUCTION' | null;
  warehouseCode?: string | null;
  locationCode?: string | null;
  quantity?: number | null;
  manufacturedOn?: string | null;
  packageUomCode?: string | null;
  packageCount?: number | null;
  remarks?: string | null;
}

export interface StockDirectRegistrationBatchCreate {
  plantId: number;
  itemTypeCodes: string[];
  reasonCode?: string | null;
  remarks?: string | null;
  lines: StockDirectRegistrationBatchLine[];
}

export type StockDirectRegistrationBatchLineError = components['schemas']['ErrorItem'];

export interface StockDirectRegistrationBatchLineResult {
  index: number;
  itemId?: number | null;
  itemName?: string | null;
  itemTypeCode?: string | null;
  uomCode?: string | null;
  lotTypeCode?: 'MATERIAL' | 'PRODUCTION' | null;
  warehouseId?: number | null;
  warehouseName?: string | null;
  locationId?: number | null;
  qtyPerPackage?: number | null;
  lotCount: number | null;
  errors: StockDirectRegistrationBatchLineError[];
}

export interface StockDirectRegistrationBatchValidation {
  lineCount: number;
  errorLineCount: number;
  lines: StockDirectRegistrationBatchLineResult[];
}

export interface StockDirectRegistrationBatch {
  stockDirectRegistrationBatchId: number;
  batchNo: string;
  plantId: number;
  itemTypeCodes: string[];
  reasonCode: string;
  remarks?: string | null;
  lineCount: number;
  statusCode: 'PENDING' | 'REJECTED' | 'POSTED';
  approvalRequestId?: number | null;
  approvalStatusCode?: string | null;
  canDecide: boolean;
  createdAt: string;
  createdByName?: string | null;
  postedAt?: string | null;
}

type BatchErrors = {
  400: Json<components['schemas']['ErrorResponse']>;
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
};

export interface StockDirectRegistrationBatchPaths {
  '/inventory/stock-direct-registration-batches:validate': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      NoParameters,
      { content: { 'application/json': StockDirectRegistrationBatchCreate } },
      BatchErrors & { 200: Json<StockDirectRegistrationBatchValidation> }
    >;
  };
  '/inventory/stock-direct-registration-batches': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': StockDirectRegistrationBatchCreate } },
      BatchErrors & { 201: Json<StockDirectRegistrationBatch> }
    >;
  };
  '/inventory/stock-direct-registration-batches/{stockDirectRegistrationBatchId}': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      {
        query?: never;
        header?: never;
        path: { stockDirectRegistrationBatchId: number };
        cookie?: never;
      },
      never,
      BatchErrors & {
        200: Json<StockDirectRegistrationBatch>;
        404: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
}

export interface MaterialInputCheck {
  accepted: boolean;
  code?: string;
  field?: string;
  message?: string;
  remainingQty?: number;
  uomCode?: string;
  earlierStock?: components['schemas']['EarlierStock'];
}

type InputCheckErrors = {
  400: Json<components['schemas']['ErrorResponse']>;
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
  404: Json<components['schemas']['ErrorResponse']>;
};

export interface MaterialInputCheckPaths {
  '/production/work-orders/{workOrderId}/input-check': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      {
        query: { lotId: number };
        header?: never;
        path: { workOrderId: number };
        cookie?: never;
      },
      never,
      InputCheckErrors & { 200: Json<MaterialInputCheck> }
    >;
  };
}

export interface ProductionOrderImportLineInput {
  productionOrderNo?: string | null;
  itemCode?: string | null;
  orderQty?: number | null;
  uomCode?: string | null;
  plannedStartDate?: string | null;
  dueDate?: string | null;
  operationNo?: string | null;
  storageLocationCode?: string | null;
  orderStatus?: string | null;
  producedQty?: number | null;
}

export interface ProductionOrderImport {
  plantId: number;
  lines: ProductionOrderImportLineInput[];
}

export interface ProductionOrderImportLine {
  index: number;
  productionOrderNo: string | null;
  itemId: number | null;
  itemName: string | null;
  warehouseName: string | null;
  productionOrderId: number | null;
  errors: components['schemas']['ErrorItem'][];
}

export interface ProductionOrderImportResult {
  lineCount: number;
  errorLineCount: number;
  lines: ProductionOrderImportLine[];
}

type ProductionOrderImportErrors = {
  400: Json<components['schemas']['ErrorResponse']>;
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
};

export interface ProductionOrderImportPaths {
  '/planning/production-order-imports:validate': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      NoParameters,
      { content: { 'application/json': ProductionOrderImport } },
      ProductionOrderImportErrors & { 200: Json<ProductionOrderImportResult> }
    >;
  };
  '/planning/production-order-imports': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': ProductionOrderImport } },
      ProductionOrderImportErrors & {
        200: Json<ProductionOrderImportResult>;
        409: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
}

export type AttachmentUpload =
  paths['/app/attachments']['post']['requestBody']['content']['multipart/form-data'];

export interface ItemProductionLine {
  itemProductionLineId: number;
  plantId: number;
  itemId: number;
  itemCode: string;
  itemName: string;
  productionLineId: number;
  lineCode: string;
  lineName: string;
  nameVi: string | null;
  isDefault: boolean;
  priorityNo: number;
  isActive: boolean;
  remarks: string | null;
  versionNo: number;
}

export interface ItemProductionLineList {
  items: ItemProductionLine[];
  page: components['schemas']['PageMeta'];
}

export interface ItemProductionLineCreate {
  plantId: number;
  itemId: number;
  productionLineId: number;
  isDefault?: boolean;
  priorityNo?: number;
  remarks?: string | null;
}

export interface ItemProductionLineUpdate {
  productionLineId?: number;
  isDefault?: boolean;
  priorityNo?: number;
  isActive?: boolean;
  remarks?: string | null;
}

export interface ItemProductionLineImportLineInput {
  lineCode?: string | null;
  itemCode?: string | null;
  isDefault?: boolean | null;
  priorityNo?: number | null;
  isActive?: boolean | null;
  remarks?: string | null;
}

export interface ItemProductionLineImport {
  plantId: number;
  lines: ItemProductionLineImportLineInput[];
}

export interface ItemProductionLineImportLine {
  index: number;
  itemId: number | null;
  itemName: string | null;
  productionLineId: number | null;
  action: 'CREATE' | 'UPDATE' | null;
  itemProductionLineId: number | null;
  errors: components['schemas']['ErrorItem'][];
}

export interface ItemProductionLineImportResult {
  lineCount: number;
  errorLineCount: number;
  lines: ItemProductionLineImportLine[];
}

type ItemProductionLineErrors = {
  400: Json<components['schemas']['ErrorResponse']>;
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
};

export interface ItemProductionLineQuery {
  plantId?: number;
  productionLineId?: number;
  itemId?: number;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export interface ItemProductionLinePaths {
  '/mdm/item-production-lines': Unused & {
    parameters: NoParameters;
    put?: never;
    get: Op<
      { query?: ItemProductionLineQuery; header?: never; path?: never; cookie?: never },
      never,
      { 200: Json<ItemProductionLineList>; 401: Json<components['schemas']['ErrorResponse']> }
    >;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': ItemProductionLineCreate } },
      ItemProductionLineErrors & { 201: Json<ItemProductionLine> }
    >;
  };
  '/mdm/item-production-lines/{itemProductionLineId}': Unused & {
    parameters: NoParameters;
    get?: never;
    post?: never;
    put: Op<
      {
        query?: never;
        header: LockHeader;
        path: { itemProductionLineId: number };
        cookie?: never;
      },
      { content: { 'application/json': ItemProductionLineUpdate } },
      ItemProductionLineErrors & {
        200: Json<ItemProductionLine>;
        404: Json<components['schemas']['ErrorResponse']>;
        409: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
  '/mdm/item-production-line-imports:validate': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      NoParameters,
      { content: { 'application/json': ItemProductionLineImport } },
      ItemProductionLineErrors & { 200: Json<ItemProductionLineImportResult> }
    >;
  };
  '/mdm/item-production-line-imports': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': ItemProductionLineImport } },
      ItemProductionLineErrors & { 200: Json<ItemProductionLineImportResult> }
    >;
  };
}

export type SendContentStateCode = 'SENT' | 'READY' | 'NOTHING' | 'BLOCKED';

export interface SendContentSummary {
  stateCode: SendContentStateCode;
  blockedReason: string | null;
  isCancellation: boolean;
  erpOrderNo: string | null;
  itemCode: string | null;
  itemName: string | null;
  goodQty: number | null;
  defectQty: number | null;
  movementTypeCode: string | null;
  storageLocationCodes: string[];
  reportDate: string | null;
  lineCount: number;
}

export interface SendContentLine {
  itemCode: string;
  itemName: string | null;
  qty: number;
  uomCode: string | null;
  storageLocationCode: string;
  toStorageLocationCode?: string | null;
}

export type SendContent = SendContentSummary & { lines: SendContentLine[] };

export interface SendContentPaths {
  '/integration/messages/{integrationMessageId}/send-content': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      { query?: never; header?: never; path: { integrationMessageId: number }; cookie?: never },
      never,
      {
        200: Json<SendContent>;
        400: Json<components['schemas']['ErrorResponse']>;
        401: Json<components['schemas']['ErrorResponse']>;
        403: Json<components['schemas']['ErrorResponse']>;
        404: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
  '/integration/messages/{integrationMessageId}/move-receipts': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      { query?: never; header?: never; path: { integrationMessageId: number }; cookie?: never },
      never,
      {
        200: Json<MoveReceiptList>;
        400: Json<components['schemas']['ErrorResponse']>;
        401: Json<components['schemas']['ErrorResponse']>;
        403: Json<components['schemas']['ErrorResponse']>;
        404: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
  '/integration/messages/{integrationMessageId}/day-sources': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      { query?: never; header?: never; path: { integrationMessageId: number }; cookie?: never },
      never,
      {
        200: Json<DaySourceList>;
        400: Json<components['schemas']['ErrorResponse']>;
        401: Json<components['schemas']['ErrorResponse']>;
        403: Json<components['schemas']['ErrorResponse']>;
        404: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
}

export interface DaySource {
  sourceMessageId: number;
  documentNo: string | null;
  itemCode: string;
  itemName: string | null;
  qty: number;
  uomCode: string | null;
  isCancellation: boolean;
  occurredAt: string;
}

export interface DaySourceList {
  items: DaySource[];
}

export interface DayBundleLink {
  sendDate?: string | null;
  dayMessageIds?: number[];
}

export interface MoveReceipt {
  documentTypeCode: 'SHOPFLOOR_RECEIPT' | 'STOCK_TRANSFER';
  documentId: number;
  documentNo: string;
  sourceDocumentNo: string;
  businessDate: string;
  receivedAt: string;
  itemCode: string;
  itemName: string | null;
  qty: number;
  uomCode: string | null;
  isCancellation: boolean;
}

export interface MoveReceiptList {
  items: MoveReceipt[];
}

export interface ErpPlantSetting {
  plantId: number;
  plantCode: string;
  plantName: string;
  receiveEnabled: boolean;
  sendEnabled: boolean;
  heldMessageCount: number;
}

export interface ErpPlantSettingList {
  serverReceiveEnabled: boolean;
  serverSendEnabled: boolean;
  items: ErpPlantSetting[];
}

export interface ErpPlantSettingInput {
  plantId: number;
  receiveEnabled: boolean;
  sendEnabled: boolean;
}

type ErpPlantSettingErrors = {
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
};

export interface ErpPlantSettingPaths {
  '/integration/erp-plant-settings': Unused & {
    parameters: NoParameters;
    post?: never;
    get: Op<NoParameters, never, ErpPlantSettingErrors & { 200: Json<ErpPlantSettingList> }>;
    put: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': { items: ErpPlantSettingInput[] } } },
      ErpPlantSettingErrors & {
        200: Json<ErpPlantSettingList>;
        400: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
}

export interface PlanPostponeMove {
  productionPlanId: number;
  versionNo: number;
  planNo: string;
  statusCode: 'DRAFT' | 'CONFIRMED';
  productionOrderId: number;
  productionOrderNo: string;
  erpOrderNo: string | null;
  itemId: number;
  itemCode: string;
  itemName: string;
  plannedShiftId: number | null;
  fromDate: string;
  toDate: string | null;
  workOrderCount: number;
  releasedWorkOrderCount: number;
  materialIssued: boolean;
  dueDate: string | null;
  dueDateExceeded: boolean;
}

export interface PlanPostponeStay {
  productionPlanId: number;
  planNo: string;
  planDate: string;
  plannedShiftId: number | null;
  reasonCode: 'WORK_STARTED' | 'MATERIAL_INPUT';
}

export interface PlanPostponeBlocker {
  productionPlanId: number | null;
  code:
    | 'STATE_LOCKED'
    | 'RANGE'
    | 'PLAN_DATE_UNDETERMINED'
    | 'LINE_SHIFT_OCCUPIED'
    | 'EQUIPMENT_DOUBLE_BOOKED'
    | 'MOLD_DOUBLE_BOOKED';
  message: string;
}

export interface PlanPostponePreview {
  productionLineId: number | null;
  workingDays: number;
  plans: PlanPostponeMove[];
  stayed: PlanPostponeStay[];
  blockers: PlanPostponeBlocker[];
}

export interface PlanPostponeRequest {
  workingDays: number;
  reason: string;
  plans: { productionPlanId: number; versionNo: number }[];
}

export interface PlanPostponeResult {
  plans: {
    productionPlanId: number;
    planNo: string;
    fromDate: string;
    toDate: string;
    versionNo: number;
  }[];
}

type PlanPostponeErrors = {
  400: Json<components['schemas']['ErrorResponse']>;
  401: Json<components['schemas']['ErrorResponse']>;
  403: Json<components['schemas']['ErrorResponse']>;
  404: Json<components['schemas']['ErrorResponse']>;
};

type PlanIdPath = { productionPlanId: number };

export interface PlanPostponePaths {
  '/planning/production-plans/{productionPlanId}:preview-postpone': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header?: never; path: PlanIdPath; cookie?: never },
      { content: { 'application/json': { workingDays: number } } },
      PlanPostponeErrors & { 200: Json<PlanPostponePreview> }
    >;
  };
  '/planning/production-plans/{productionPlanId}:postpone': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path: PlanIdPath; cookie?: never },
      { content: { 'application/json': PlanPostponeRequest } },
      PlanPostponeErrors & {
        200: Json<PlanPostponeResult>;
        409: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
}

export interface ProductionPlanReorder {
  plannedLineId: number;
  planDate: string;
  plannedShiftId: number;
  productionPlanIds: number[];
}

export interface LineSchedulePlan {
  productionPlanId: number;
  planNo: string;
  itemId: number;
  planDate: string;
  plannedShiftId: number;
  lineSequenceNo: number | null;
  progressCode: 'NOT_STARTED' | 'IN_PROGRESS' | 'FINISHED';
  isStale: boolean;
  remainingQty: number;
  plannedStartAt: string | null;
  plannedEndAt: string | null;
  setupMinutes: number | null;
  expectedSetupStartAt: string | null;
  expectedStartAt: string | null;
  expectedEndAt: string | null;
  delayMinutes: number | null;
  exceedsShift: boolean | null;
}

export interface LineSchedule {
  productionLineId: number;
  expectedStopPct: number;
  plans: LineSchedulePlan[];
}

export interface LineScheduleResponse {
  calculatedAt: string;
  items: LineSchedule[];
}

export interface LineSchedulePaths {
  '/planning/production-plans:reorder': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      { query?: never; header: IdemHeader; path?: never; cookie?: never },
      { content: { 'application/json': ProductionPlanReorder } },
      Omit<PlanPostponeErrors, 404> & {
        200: Json<{ items: PlanningComponents['schemas']['ProductionPlan'][] }>;
        409: Json<components['schemas']['ErrorResponse']>;
      }
    >;
  };
  '/planning/line-schedules': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      {
        query: {
          plantId: number;
          planDateFrom: string;
          planDateTo: string;
          plannedLineId?: number;
        };
        header?: never;
        path?: never;
        cookie?: never;
      },
      never,
      Omit<PlanPostponeErrors, 404> & { 200: Json<LineScheduleResponse> }
    >;
  };
}

export interface PartRequirement {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  lotSize: number | null;
  requiredQty: number;
  stockQty: number;
  shortageQty: number;
  neededAt: string | null;
  earliestStartAt: string | null;
  latestStarts: { lineCount: number; startAt: string }[];
  unknownReasonCode: 'LOT_SIZE_MISSING' | 'CYCLE_TIME_MISSING' | 'SCHEDULE_UNKNOWN' | null;
  supplies: {
    productionPlanId: number;
    planNo: string;
    productionLineId: number;
    qty: number;
    firstLotAt: string | null;
    expectedEndAt: string | null;
    latestStartAt: string | null;
  }[];
}

export interface PartRequirementPlan {
  productionPlanId: number;
  planNo: string;
  productionLineId: number;
  itemId: number;
  remainingQty: number;
  expectedStartAt: string | null;
  expectedEndAt: string | null;
  statusCode: 'READY' | 'LATE' | 'SHORT' | 'UNKNOWN';
  earliestStartAt: string | null;
  waitMinutes: number;
  swapPlanIds: number[];
  parts: PartRequirement[];
}

export interface PartRequirementResponse {
  calculatedAt: string;
  items: PartRequirementPlan[];
}

export interface PartDistributeRequest {
  productionPlanId: number;
  itemId: number;
  lineIds?: number[];
}

export interface PartDistributionLine {
  productionLineId: number;
  freeAt: string | null;
  selected: boolean;
  qty: number;
  setupStartAt: string | null;
  startAt: string | null;
  endAt: string | null;
  lots: { qty: number; readyAt: string }[];
}

export interface PartDistribution {
  calculatedAt: string;
  shortageQty: number;
  lotSize: number | null;
  lines: PartDistributionLine[];
  unneededLineIds: number[];
  unplacedQty: number;
  assembly: {
    expectedEndAt: string | null;
    waitMinutes: number;
    waits: { from: string; to: string }[];
  };
  orders: { productionOrderId: number; productionOrderNo: string; qty: number }[];
  orderShortageQty: number;
  drafts: PlanningComponents['schemas']['ProductionPlanCreate'][];
}

export interface PartRequirementPaths {
  '/planning/part-requirements': Unused & {
    parameters: NoParameters;
    put?: never;
    post?: never;
    get: Op<
      {
        query: {
          plantId: number;
          planDateFrom: string;
          planDateTo: string;
          plannedLineId?: number;
        };
        header?: never;
        path?: never;
        cookie?: never;
      },
      never,
      Omit<PlanPostponeErrors, 404> & { 200: Json<PartRequirementResponse> }
    >;
  };
  '/planning/part-requirements:distribute': Unused & {
    parameters: NoParameters;
    get?: never;
    put?: never;
    post: Op<
      NoParameters,
      { content: { 'application/json': PartDistributeRequest } },
      Omit<PlanPostponeErrors, 404> & { 200: Json<PartDistribution> }
    >;
  };
}

export type ApiPaths = Omit<
  paths,
  | keyof ForwardPaths
  | keyof PlanningPaths
  | keyof MaterialPaths
  | keyof ManualInspectionPaths
  | keyof MaterialStockPaths
  | keyof ListExtraPaths
  | keyof LightReadPaths
  | keyof PickingZonePaths
  | keyof PickingIssueScanPaths
> &
  Omit<ForwardPaths, keyof MaterialPaths> &
  Omit<PlanningPaths, keyof MaterialPaths> &
  MaterialPaths &
  InternalOrderPaths &
  StockDirectRegistrationPaths &
  StockDirectRegistrationBatchPaths &
  MaterialInputCheckPaths &
  ProductionOrderImportPaths &
  ItemProductionLinePaths &
  PutawayBatchPaths &
  SendContentPaths &
  ErpPlantSettingPaths &
  PlanPostponePaths &
  LineSchedulePaths &
  PartRequirementPaths &
  MaterialReadinessPaths &
  MaterialStockPaths &
  WarehouseInOutPaths &
  ReceiptLookupPaths &
  ListExtraPaths &
  LightReadPaths &
  PickingZonePaths &
  PickingIssueScanPaths &
  DocumentLinePaths &
  ManualInspectionPaths &
  InspectionPlanUpdatePaths;

type StockDirectRegistrationSchemas = StockDirectRegistrationComponents['schemas'];
export type StockDirectRegistration = StockDirectRegistrationSchemas['StockDirectRegistration'];
export type StockDirectRegistrationCreate =
  StockDirectRegistrationSchemas['StockDirectRegistrationCreate'];
export type DirectRegistrationLot = StockDirectRegistrationSchemas['DirectRegistrationLot'];
