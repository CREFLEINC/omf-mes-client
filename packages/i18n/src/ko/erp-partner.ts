export const erpPartner = {
  title: '거래처 조회 (ERP)',
  breadcrumbRoot: '시스템 관리',
  panes: {
    filter: '조회 조건',
    list: '거래처 목록',
  },
  fields: {
    q: '거래처 검색',
    qPlaceholder: '거래처 코드 또는 거래처명을 입력하세요',
    role: '역할 선택',
    includeInactive: '미사용 포함',
  },
  table: {
    partnerCode: '거래처 코드',
    partnerName: '거래처명',
    erpPartnerCode: 'ERP 거래처 코드',
    countryCode: '국가',
    roles: '역할',
    isActive: '사용 유무',
  },
  roleNames: {
    customer: '고객사',
    supplier: '공급사',
    subcontractor: '외주 제작사',
    disposal: '폐기 업체',
    other: '기타',
  },
  values: {
    all: '전체',
    empty: '—',
    rolesLoading: '불러오는 중',
    rolesFailed: '불러오지 못함',
    roleSeparator: ', ',
  },
  actions: {
    goFirstPage: '첫 쪽으로',
  },
  loading: {
    list: '거래처 목록을 불러오는 중',
  },
  empty: {
    noResultTitle: '조건에 맞는 거래처가 없습니다',
    beyondLastTitle: '이 쪽에는 거래처가 없습니다',
  },
} as const;
