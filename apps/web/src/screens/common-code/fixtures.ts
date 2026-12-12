import type { CodeValue } from './code-value-types';
import type { PartnerRoleRow } from './partner-role-draft';
import { PARTNER_ROLE_CODES } from './partner-role-vocab';
import type { CodeGroup, Department, Partner, Worker } from './types';

export const codeGroupFixtures: CodeGroup[] = [
  {
    codeGroupId: 1001,
    groupCode: 'SYN-GRP-01',
    groupName: '합성 코드그룹 A',
    description: '합성 설명 A',
    isActive: true,
  },
  {
    codeGroupId: 1002,
    groupCode: 'SYN-GRP-02',
    groupName: '합성 코드그룹 B',
    description: null,
    isActive: true,
  },
  {
    codeGroupId: 1003,
    groupCode: 'SYN-GRP-03',
    groupName: '합성 코드그룹 C',
    description: '합성 설명 C',
    isActive: false,
  },
];

export const codeValueFixtures: CodeValue[] = [
  {
    codeValueId: 2001,
    codeGroupId: 1001,
    code: 'SYN-CV-01',
    codeName: '합성 코드값 A',
    displayOrder: 30,
    effectiveFrom: '2026-07-01',
    effectiveTo: '2026-12-31',
    isActive: true,
  },
  {
    codeValueId: 2002,
    codeGroupId: 1001,
    code: 'SYN-CV-02',
    codeName: '합성 코드값 B',
    displayOrder: 10,
    effectiveFrom: null,
    effectiveTo: null,
    isActive: true,
  },
  {
    codeValueId: 2003,
    codeGroupId: 1001,
    code: 'SYN-CV-03',
    codeName: '합성 코드값 C',
    displayOrder: 20,
    effectiveFrom: '2026-08-01',
    effectiveTo: null,
    isActive: false,
  },
];

export const departmentFixtures: Department[] = [
  {
    departmentId: 3001,
    departmentCode: 'SYN-DEPT-01',
    departmentName: '합성 부서 A',
    parentDepartmentId: 3001,
    businessUnitId: 4001,
    isActive: true,
  },
  {
    departmentId: 3002,
    departmentCode: 'SYN-DEPT-02',
    departmentName: '합성 부서 B',
    parentDepartmentId: 3001,
    businessUnitId: 4001,
    isActive: true,
  },
  {
    departmentId: 3003,
    departmentCode: 'SYN-DEPT-03',
    departmentName: '합성 부서 C',
    parentDepartmentId: null,
    businessUnitId: null,
    isActive: true,
  },
  {
    departmentId: 3004,
    departmentCode: 'SYN-DEPT-04',
    departmentName: '합성 부서 D',
    parentDepartmentId: 3001,
    businessUnitId: 4001,
    isActive: false,
  },
];

export const partnerFixtures: Partner[] = [
  {
    partnerId: 9001,
    partnerCode: 'SAMPLE-PTNR-A',
    partnerName: '샘플 거래처 가',
    countryCode: 'SAMPLE-CTRY',
    erpPartnerCode: 'SAMPLE-ERP-A',
    isActive: true,
  },
  {
    partnerId: 9002,
    partnerCode: 'SAMPLE-PTNR-B',
    partnerName: '샘플 거래처 나',
    countryCode: null,
    erpPartnerCode: null,
    isActive: true,
  },
  {
    partnerId: 9003,
    partnerCode: 'SAMPLE-PTNR-C',
    partnerName: '샘플 거래처 다',
    countryCode: 'SAMPLE-CTRY',
    erpPartnerCode: 'SAMPLE-ERP-C',
    isActive: false,
  },
];

export const partnerRoleFixtures: PartnerRoleRow[] = [
  { roleTypeCode: 'SAMPLE-ROLE-X', roleTypeName: '샘플 역할 엑스' },
  { roleTypeCode: PARTNER_ROLE_CODES.disposal, roleTypeName: '폐기처리' },
  { roleTypeCode: PARTNER_ROLE_CODES.customer, roleTypeName: null },
];

export const workerFixtures: Worker[] = [
  {
    workerId: 5001,
    workerNo: 'SYN-W-0001',
    workerName: '합성 작업자 A',
    businessUnitId: 4001,
    plantId: 6001,
    departmentId: 3001,
    appUserId: 7001,
    statusCode: 'ACTIVE',
    isActive: true,
  },
  {
    workerId: 5002,
    workerNo: 'SYN-W-0002',
    workerName: '합성 작업자 B',
    businessUnitId: 4001,
    plantId: 6001,
    departmentId: null,
    appUserId: null,
    statusCode: 'SYN-UNKNOWN-STATUS',
    isActive: true,
  },
  {
    workerId: 5003,
    workerNo: 'SYN-W-0003',
    workerName: '합성 작업자 C',
    businessUnitId: 4001,
    plantId: 6001,
    departmentId: 9999,
    appUserId: 7003,
    statusCode: '',
    isActive: false,
  },
];
