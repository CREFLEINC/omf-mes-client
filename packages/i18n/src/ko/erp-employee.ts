export const erpEmployee = {
  title: '사원정보 조회 (ERP)',
  breadcrumbRoot: '시스템 관리',
  panes: {
    filter: '조회 조건',
    list: '사원 목록',
  },
  fields: {
    q: '사원 검색',
    qPlaceholder: '사번 또는 이름을 입력하세요',
    plant: '공장 선택',
    department: '부서 선택',
    includeInactive: '퇴사자 포함',
  },
  filters: {
    allPlants: '전체 공장',
    allDepartments: '전체 부서',
  },
  table: {
    workerNo: '사번',
    workerName: '이름',
    businessUnitId: '사업장',
    plantId: '공장',
    departmentId: '부서',
    statusCode: 'ERP 상태',
    isActive: '재직 상태',
  },
  values: {
    empty: '—',
    active: '재직',
    inactive: '퇴사',
  },
  actions: {
    goFirstPage: '첫 쪽으로',
  },
  loading: {
    list: '사원 목록을 불러오는 중',
  },
  empty: {
    noResultTitle: '조건에 맞는 사원이 없습니다',
    beyondLastTitle: '이 쪽에는 사원이 없습니다',
  },
} as const;
