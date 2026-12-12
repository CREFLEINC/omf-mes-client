import type { components } from '@omf-mes/api-client';

import type { AppUser, Permission, Role, RolePermission, UserDataScope, UserRole } from './types';

type Department = components['schemas']['Department'];
type BusinessUnit = components['schemas']['BusinessUnit'];
type Plant = components['schemas']['Plant'];

export const filledUserFixture: AppUser = {
  appUserId: 1001,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 A',
  departmentId: 3001,
  email: 'syn.user.a@example.invalid',
  statusCode: 'SYN-STATUS-A',
  isActive: true,
};

export const nullFieldUserFixture: AppUser = {
  appUserId: 1002,
  loginId: 'SYN-LOGIN-02',
  userName: '합성 사용자 B',
  departmentId: null,
  email: null,
  statusCode: 'SYN-STATUS-B',
  isActive: true,
};

export const inactiveUserFixture: AppUser = {
  appUserId: 1003,
  loginId: 'SYN-LOGIN-03',
  userName: '합성 사용자 C',
  departmentId: 9999,
  email: 'syn.user.c@example.invalid',
  statusCode: '',
  isActive: false,
};

export const appUserFixtures: AppUser[] = [
  filledUserFixture,
  nullFieldUserFixture,
  inactiveUserFixture,
];

export const departmentFixtures: Department[] = [
  {
    departmentId: 3001,
    departmentCode: 'SYN-DEPT-01',
    departmentName: '합성 부서 A',
    parentDepartmentId: null,
    businessUnitId: null,
    isActive: true,
  },
  {
    departmentId: 3002,
    departmentCode: 'SYN-DEPT-02',
    departmentName: '합성 부서 B',
    parentDepartmentId: null,
    businessUnitId: null,
    isActive: false,
  },
];

export const roleFixtures: Role[] = [
  {
    roleId: 5001,
    roleCode: 'SYN-ROLE-01',
    roleName: '합성 역할 A',
    description: '합성 역할 A 설명',
    isActive: true,
  },
  {
    roleId: 5002,
    roleCode: 'SYN-ROLE-02',
    roleName: '합성 역할 B',
    description: null,
    isActive: true,
  },
  {
    roleId: 5003,
    roleCode: 'SYN-ROLE-03',
    roleName: '합성 역할 C',
    description: null,
    isActive: false,
  },
];

export const userRoleFixtures: UserRole[] = [
  { userRoleId: 7001, appUserId: 1001, roleId: 5001 },
  { userRoleId: 7002, appUserId: 1001, roleId: 5003 },
];

export const rolePermissionFixtures: RolePermission[] = [
  { rolePermissionId: 8001, roleId: 5001, permissionCode: 'SYN-PERM-01' },
  { rolePermissionId: 8002, roleId: 5001, permissionCode: 'SYN-PERM-02' },
];

export const permissionCatalogFixtures: Permission[] = [
  { code: 'SYN-PERM-01', name: '합성 권한 하나', groupCode: '01' },
  { code: 'SYN-PERM-02', name: '합성 권한 둘', groupCode: '01' },
  { code: 'SYN-PERM-03', name: '합성 권한 셋', groupCode: '06' },
];

export const businessUnitFixtures: BusinessUnit[] = [
  {
    businessUnitId: 2001,
    legalEntityId: 1,
    businessUnitCode: 'SYN-BU-01',
    businessUnitName: '합성 사업부 A',
    isActive: true,
  },
  {
    businessUnitId: 2002,
    legalEntityId: 1,
    businessUnitCode: 'SYN-BU-02',
    businessUnitName: '합성 사업부 B',
    isActive: true,
  },
];

export const plantFixtures: Plant[] = [
  {
    plantId: 4001,
    legalEntityId: 1,
    businessUnitId: 2001,
    plantCode: 'SYN-PLT-01',
    plantName: '합성 공장 A',
    timezoneCode: 'SYN-TZ-01',
    isActive: true,
  },
  {
    plantId: 4002,
    legalEntityId: 1,
    businessUnitId: 2002,
    plantCode: 'SYN-PLT-02',
    plantName: '합성 공장 B',
    timezoneCode: 'SYN-TZ-01',
    isActive: true,
  },
];

export const userDataScopeFixtures: UserDataScope[] = [
  { userDataScopeId: 9001, appUserId: 1001, businessUnitId: 2001, plantId: 4001 },
  { userDataScopeId: 9002, appUserId: 1001, businessUnitId: 2002, plantId: null },
];
