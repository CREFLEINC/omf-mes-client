import { routeToFormValues } from './route-request';
import { toStepDrafts, type StepDraft } from './step-draft';
import type {
  AppUser,
  ApprovalRoute,
  ApprovalRouteStep,
  RouteFormValues,
  RouteView,
} from './types';
import { toRouteView } from './types';

export const businessUnitFixtures = [
  {
    businessUnitId: 9101,
    businessUnitCode: 'SAMPLE-BU-01',
    businessUnitName: '합성사업부 가',
    isActive: true,
  },
  {
    businessUnitId: 9102,
    businessUnitCode: 'SAMPLE-BU-02',
    businessUnitName: '합성사업부 나',
    isActive: false,
  },
];

export const BUSINESS_UNIT_LABEL = 'SAMPLE-BU-01 · 합성사업부 가';

export const INACTIVE_BUSINESS_UNIT_LABEL = 'SAMPLE-BU-02 · 합성사업부 나';

const routeWithUnit: ApprovalRoute = {
  approvalRouteId: 9001,
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  businessUnitId: 9101,
  minValue: 100,
  maxValue: 500,
  isActive: true,
  stepCount: 2,
  inProgressCount: 3,
};

export const routeFixtures: ApprovalRoute[] = [
  routeWithUnit,
  {
    approvalRouteId: 9002,
    approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
    businessUnitId: null,
    minValue: null,
    maxValue: null,
    isActive: true,
    stepCount: 0,
    inProgressCount: 0,
  },
  {
    approvalRouteId: 9003,
    approvalTypeCode: 'INVENTORY_ADJUSTMENT',
    businessUnitId: 9102,
    minValue: 0,
    maxValue: null,
    isActive: false,
    stepCount: 1,
    inProgressCount: 0,
  },
];

export const routeViewFixtures: RouteView[] = routeFixtures.map(toRouteView);

export const routeFormValuesFixture: RouteFormValues = routeToFormValues(
  toRouteView(routeWithUnit),
);

export const createdRouteFixture: ApprovalRoute = {
  approvalRouteId: 9004,
  approvalTypeCode: 'PURCHASE_ORDER',
  businessUnitId: null,
  minValue: null,
  maxValue: null,
  isActive: true,
  stepCount: 0,
  inProgressCount: 0,
};

export const stepFixtures: ApprovalRouteStep[] = [
  {
    approvalRouteStepId: 9201,
    stepNo: 1,
    approverTypeCode: 'USER',
    approverUserId: 9301,
    approverName: '합성 승인자1',
    approverDepartmentName: '합성부서 가',
    approverIsActive: true,
  },
  {
    approvalRouteStepId: 9202,
    stepNo: 2,
    approverTypeCode: 'USER',
    approverUserId: 9302,
    approverName: '합성 승인자2',
    approverDepartmentName: '합성부서 나',
    approverIsActive: false,
  },
  {
    approvalRouteStepId: 9203,
    stepNo: 3,
    approverTypeCode: 'USER',
    approverUserId: 9303,
    approverIsActive: true,
  },
];

export const stepDraftFixtures: StepDraft[] = toStepDrafts(stepFixtures);

export const userFixtures: AppUser[] = [
  {
    appUserId: 9301,
    loginId: 'sample.user1',
    userName: '합성 승인자1',
    departmentId: 9401,
    statusCode: 'SAMPLE-STATUS',
    isActive: true,
  },
  {
    appUserId: 9304,
    loginId: 'sample.user4',
    userName: '합성 승인자4',
    departmentId: null,
    statusCode: 'SAMPLE-STATUS',
    isActive: true,
  },
  {
    appUserId: 9305,
    loginId: 'sample.user5',
    userName: '합성 승인자5',
    departmentId: 9401,
    statusCode: 'SAMPLE-STATUS',
    isActive: true,
  },
];

export const APPROVER_OPTION_LABEL = '합성 승인자4 · sample.user4';
