import type { DefectCode, HierarchyCode } from './types';

export const defectCodeFixtures: DefectCode[] = [
  {
    defectCodeId: 1001,
    defectCode: 'DF-10',
    defectName: '외관',
    parentDefectCodeId: null,
    processId: 3001,
    isActive: true,
  },
  {
    defectCodeId: 1002,
    defectCode: 'DF-11',
    defectName: '스크래치',
    parentDefectCodeId: 1001,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 1003,
    defectCode: 'DF-12',
    defectName: '찍힘',
    parentDefectCodeId: 1001,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 1004,
    defectCode: 'DF-20',
    defectName: '치수',
    parentDefectCodeId: 1004,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 1005,
    defectCode: 'DF-21',
    defectName: '길이 초과',
    parentDefectCodeId: 1004,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 1006,
    defectCode: 'DF-90',
    defectName: '사용하지 않는 축',
    parentDefectCodeId: null,
    processId: null,
    isActive: false,
  },
  {
    defectCodeId: 1007,
    defectCode: 'DF-91',
    defectName: '분류 미정',
    parentDefectCodeId: 1900,
    processId: null,
    isActive: true,
  },
];

export const legacyThreeLevelFixtures: HierarchyCode[] = [
  { id: 4001, code: 'DF-40', name: '조립', parentId: null, isActive: true },
  { id: 4002, code: 'DF-41', name: '체결', parentId: 4001, isActive: true },
  { id: 4003, code: 'DF-42', name: '토크 미달', parentId: 4002, isActive: true },
];

export const legacyThreeLevelCodeFixtures: DefectCode[] = [
  {
    defectCodeId: 4001,
    defectCode: 'DF-40',
    defectName: '조립',
    parentDefectCodeId: null,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 4002,
    defectCode: 'DF-41',
    defectName: '체결',
    parentDefectCodeId: 4001,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 4003,
    defectCode: 'DF-42',
    defectName: '토크 미달',
    parentDefectCodeId: 4002,
    processId: null,
    isActive: true,
  },
];

export const deepHierarchyFixtures: HierarchyCode[] = [
  { id: 5001, code: 'DF-50', name: '도장', parentId: null, isActive: true },
  { id: 5002, code: 'DF-51', name: '표면', parentId: 5001, isActive: true },
  { id: 5003, code: 'DF-52', name: '기포', parentId: 5002, isActive: true },
  { id: 5004, code: 'DF-53', name: '미세 기포', parentId: 5003, isActive: true },
];

export const deepHierarchyCodeFixtures: DefectCode[] = [
  {
    defectCodeId: 5001,
    defectCode: 'DF-50',
    defectName: '도장',
    parentDefectCodeId: null,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 5002,
    defectCode: 'DF-51',
    defectName: '표면',
    parentDefectCodeId: 5001,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 5003,
    defectCode: 'DF-52',
    defectName: '기포',
    parentDefectCodeId: 5002,
    processId: null,
    isActive: true,
  },
  {
    defectCodeId: 5004,
    defectCode: 'DF-53',
    defectName: '미세 기포',
    parentDefectCodeId: 5003,
    processId: null,
    isActive: true,
  },
];

export const hierarchyFixtures: HierarchyCode[] = [
  { id: 1001, code: 'DF-10', name: '외관', parentId: null, isActive: true },
  { id: 1002, code: 'DF-11', name: '스크래치', parentId: 1001, isActive: true },
  { id: 1003, code: 'DF-12', name: '찍힘', parentId: 1001, isActive: true },
  { id: 1004, code: 'DF-20', name: '치수', parentId: null, isActive: true },
  { id: 1005, code: 'DF-21', name: '길이 초과', parentId: 1004, isActive: true },
  { id: 1006, code: 'DF-90', name: '사용하지 않는 축', parentId: null, isActive: false },
  { id: 1007, code: 'DF-91', name: '분류 미정', parentId: 1900, isActive: true },
];
