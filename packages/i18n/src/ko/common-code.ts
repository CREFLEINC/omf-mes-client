export const commonCode = {
  tabs: {
    label: '공통코드·조직·작업자',
    code: '공통코드',
    org: '조직(부서)',
    worker: '작업자',
    partner: '거래처 역할',
  },
  panes: {
    codeGroup: '코드그룹',
    codeGroupForm: '코드그룹 상세 정보',
    department: '부서',
    departmentForm: '부서 상세 정보',
    worker: '작업자',
    workerDetail: '작업자 상세 정보',
    partner: '거래처',
    partnerDetail: '거래처 상세 정보',
    partnerRoles: '거래처 역할',
    detail: '상세',
  },
  actions: {
    goFirstPage: '첫 쪽으로',
    addCodeGroup: '그룹 추가',
    addCodeGroupTarget: '코드그룹',
    addDepartment: '부서 추가',
    addDepartmentTarget: '부서',
  },
  actionReasons: {
    deactivateAlreadyDone: (target: string): string =>
      `이미 미사용인 ${target}입니다. 다시 사용 중지할 수 없습니다.`,
    deactivateNeedsSaved: (target: string): string => `${target} 등록 후 사용 중지할 수 있습니다.`,
  },
  dialog: {
    deactivateCodeGroupTitle: '코드그룹 사용 중지',
    deactivateDepartmentTitle: '부서 사용 중지',
    deactivateCodeGroupQuestion: '이 코드그룹의 사용을 중지하시겠습니까?',
    deactivateDepartmentQuestion: '이 부서의 사용을 중지하시겠습니까?',
    deactivateCodeGroupDescription:
      '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 코드그룹이 그대로 표시됩니다.',
    deactivateDepartmentDescription:
      '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 부서가 그대로 표시됩니다.',
    deactivateWarning: '사용 중지 후에는 사용을 재개할 수 없습니다.',
  },
  optionsTruncated: '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
  optionsLoadFailed: '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  filters: {
    codeGroupSearchLabel: '코드그룹 검색',
    codeGroupSearchPlaceholder: '그룹코드 또는 그룹명을 입력하세요',
    departmentSearchLabel: '부서 검색',
    departmentSearchPlaceholder: '부서코드 또는 부서명을 입력하세요',
    businessUnit: '사업부 선택',
    businessUnitAll: '전체 사업부',
    workerSearchLabel: '작업자 검색',
    workerSearchPlaceholder: '사번 또는 성명을 입력하세요',
    department: '부서 선택',
    departmentAll: '전체 부서',
    partnerSearchLabel: '거래처 검색',
    partnerSearchPlaceholder: '거래처코드 또는 거래처명을 입력하세요',
  },
  loading: {
    codeGroups: '코드그룹 목록을 불러오는 중',
    codeGroupDetail: '코드그룹 정보를 불러오는 중',
    departments: '부서 목록을 불러오는 중',
    departmentDetail: '부서 정보를 불러오는 중',
    workers: '작업자 목록을 불러오는 중',
    workerDetail: '작업자 정보를 불러오는 중',
    partners: '거래처 목록을 불러오는 중',
    partnerDetail: '거래처 정보를 불러오는 중',
    partnerRoles: '거래처 역할을 불러오는 중',
  },
  targets: {
    codeGroup: '코드그룹',
    department: '부서',
  },
  empty: {
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    beyondLastDescription: '첫 쪽으로 이동해 주세요.',
  },
  values: {
    empty: '—',
    unknown: '알 수 없음',
  },
  codeGroup: {
    fields: {
      groupCode: '그룹코드',
      groupName: '그룹명',
      description: '설명',
    },
    placeholders: {
      groupCode: '그룹코드를 입력하세요',
      groupName: '그룹명을 입력하세요',
      description: '설명을 입력하세요',
    },
    empty: {
      noneTitle: '등록된 코드그룹이 없습니다',
      noneDescription: '그룹 추가를 눌러 첫 코드그룹을 등록해 주세요.',
      noMatchTitle: '조건에 맞는 코드그룹이 없습니다',
      noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 조회해 주세요.',
      notSelected: '코드그룹을 선택하세요.',
      notSelectedDescription: '선택한 코드그룹의 정보와 코드값이 표시됩니다.',
    },
    validation: {
      required: '필수 입력 항목입니다.',
      groupCodeBlank: '그룹코드는 공백만으로 지정할 수 없습니다.',
      groupNameBlank: '그룹명은 공백만으로 지정할 수 없습니다.',
      groupCodeTooLong: '그룹코드는 50자를 넘을 수 없습니다.',
      groupNameTooLong: '그룹명은 200자를 넘을 수 없습니다.',
    },
  },
  department: {
    fields: {
      departmentCode: '부서코드',
      departmentName: '부서명',
      parentDepartment: '상위 부서',
      businessUnit: '사업부',
    },
    placeholders: {
      departmentCode: '부서코드를 입력하세요',
      departmentName: '부서명을 입력하세요',
    },
    values: {
      groupHeader: (code: string, name: string): string => `${code} · ${name}`,
      noParent: '없음 (최상위 부서)',
    },
    groupHeaderOrphan: '상위 부서가 이 쪽에 없음',
    notices: {
      deepHierarchy:
        '3단계 이상인 부서가 있습니다. 이 목록은 2단계까지만 묶어 표시하므로, 더 깊은 관계는 부서 정보의 상위 부서에서 확인해 주세요.',
    },
    empty: {
      noneTitle: '등록된 부서가 없습니다',
      noneDescription: '부서 추가를 눌러 첫 부서를 등록해 주세요.',
      noMatchTitle: '조건에 맞는 부서가 없습니다',
      noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 조회해 주세요.',
      notSelected: '부서를 선택하세요.',
      notSelectedDescription: '선택한 부서의 정보와 생산 창고가 표시됩니다.',
    },
    actionReasons: {
      parentNeedsOthers:
        '선택할 수 있는 다른 부서가 없어 상위 부서를 지정할 수 없습니다. 부서를 하나 더 등록하면 지정할 수 있습니다.',
    },
    validation: {
      required: '필수 입력 항목입니다.',
      departmentCodeBlank: '부서코드는 공백만으로 지정할 수 없습니다.',
      departmentNameBlank: '부서명은 공백만으로 지정할 수 없습니다.',
      departmentCodeTooLong: '부서코드는 50자를 넘을 수 없습니다.',
      departmentNameTooLong: '부서명은 200자를 넘을 수 없습니다.',
    },
  },
  worker: {
    readOnlyNotice: 'ERP에서 받은 정보라 여기서 수정할 수 없습니다. ERP에서 변경해 주세요.',
    fields: {
      workerNo: '사번',
      workerName: '성명',
      businessUnit: '사업부',
      plant: '공장',
      department: '부서',
      status: '상태',
      appUser: '계정 연결',
      isActive: '사용 유무',
    },
    values: {
      appUserLinked: '연결됨',
      appUserNotLinked: '미연결',
      status: { EMPLOYED: '재직', ON_LEAVE: '휴직', RESIGNED: '퇴사' } as Record<string, string>,
    },
    empty: {
      noneTitle: '등록된 작업자가 없습니다',
      noneDescription: '작업자는 ERP에서 받아옵니다. ERP에 사원이 등록되어 있는지 확인해 주세요.',
      noMatchTitle: '조건에 맞는 작업자가 없습니다',
      noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 조회해 주세요.',
      notSelected: '작업자를 선택하세요.',
      notSelectedDescription: '선택한 작업자의 정보와 자격 및 인증이 표시됩니다.',
    },
  },
  qualification: {
    paneTitle: '자격 및 인증',
    fields: {
      process: '공정',
      certificateNo: '인증번호',
      validPeriod: '유효기간',
      validFrom: '유효 시작',
      validTo: '유효 종료',
      certifiedBy: '인증자',
      manage: '관리',
    },
    placeholders: {
      certificateNo: '인증번호를 입력하세요',
    },
    values: {
      allProcesses: '(전체 공정)',
      certifierNone: '미지정',
      period: (from: string, to: string): string => `${from} ~ ${to}`,
    },
    actions: {
      add: '자격 추가',
      editRow: (label: string): string => `${label} 자격 수정`,
      removeRow: (label: string): string => `${label} 자격 삭제`,
    },
    actionReasons: {
      certifierLookupLoading: '인증자 목록을 불러오는 동안에는 인증자를 변경할 수 없습니다.',
      certifierLookupFailed:
        '인증자 목록을 불러오지 못해 새 인증자를 선택할 수 없습니다. 기존 값은 유지됩니다.',
      certifierLookupEmpty: '선택할 수 있는 사용 중인 사용자가 없습니다.',
    },
    dialog: {
      addTitle: '자격 추가',
      editTitle: '자격 수정',
      confirm: '확인',
    },
    empty: {
      noneTitle: '등록된 자격 및 인증이 없습니다',
      noneDescription: '자격 추가를 눌러 첫 자격을 등록해 주세요.',
    },
    loading: {
      list: '자격 및 인증을 불러오는 중',
    },
    validation: {
      required: '필수 입력 항목입니다.',
      certificateNoTooLong: '인증번호는 100자를 넘을 수 없습니다.',
      validRangeReversed: '유효 종료는 유효 시작과 같거나 그 뒤여야 합니다.',
      duplicatePair:
        '같은 공정의 자격이 이미 있습니다. 다른 공정을 선택하거나 기존 행을 수정해 주세요.',
    },
  },
  partner: {
    fields: {
      partnerCode: '거래처코드',
      partnerName: '거래처명',
      country: '국가',
      erpPartnerCode: 'ERP 코드',
      isActive: '사용 유무',
    },
    empty: {
      noneTitle: '등록된 거래처가 없습니다',
      noneDescription: '거래처는 ERP에서 받아옵니다. ERP에 거래처가 등록되어 있는지 확인해 주세요.',
      noMatchTitle: '조건에 맞는 거래처가 없습니다',
      noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 조회해 주세요.',
      notSelected: '거래처를 선택하세요.',
      notSelectedDescription: '선택한 거래처의 정보와 역할이 표시됩니다.',
      notFoundTitle: '선택한 거래처를 찾을 수 없습니다',
      notFoundDescription:
        'ERP에서 삭제되었거나 주소가 잘못되었습니다. 왼쪽 목록에서 다시 선택해 주세요.',
    },
  },
  partnerRole: {
    names: {
      customer: '고객사',
      supplier: '공급사',
      subcontractor: '외주 제작사',
      disposal: '폐기 업체',
      other: '기타',
    },
    descriptions: {
      customer: '반품·클레임 입고 등록과 LOT 생산 이력 조회에서 고객사로 선택할 수 있습니다.', // ui-check-ignore: C-13 메뉴 이름(반품·클레임 입고 등록)
      supplier: 'LOT 생산 이력 조회에서 공급사로 선택할 수 있습니다.',
      disposal: '폐기 및 기타출고와 제품 폐기 요청에서 폐기 업체로 선택할 수 있습니다.',
    },
    unknownBadge: '알 수 없는 역할',
    unknownNote:
      '목록에 없는 역할은 저장할 때 제외됩니다. 제외된 역할은 이 화면에서 다시 지정할 수 없습니다.',
    saveTokenUnavailable:
      '저장에 필요한 정보가 없어 지금은 저장할 수 없습니다. 담당자에게 문의해 주세요.',
    dialog: {
      title: '거래처 역할 해제',
      question: '이 역할을 해제하고 저장하시겠습니까?',
      lead: '저장하면 아래 역할이 해제됩니다.',
      noneLeft: '저장하면 이 거래처의 역할이 하나도 남지 않습니다.',
      confirm: '해제하고 저장',
      keepEditing: '계속 편집',
    },
    empty: {
      noneTitle: '지정된 역할이 없습니다',
    },
  },
  codeValue: {
    paneTitle: '코드값',
    listTitle: '코드값 목록',
    formPaneTitle: '코드값 정보',
    pageNavLabel: '코드값 쪽 이동',
    actions: {
      add: '코드값 추가',
      edit: '수정',
      editTitle: '코드값 수정',
    },
    actionReasons: {
      addNeedsGroup: '왼쪽에서 코드그룹을 선택한 뒤 코드값을 추가할 수 있습니다.',
      deactivateAlreadyDone: '이미 미사용인 코드값입니다. 다시 사용 중지할 수 없습니다.',
    },
    loading: {
      list: '코드값 목록을 불러오는 중',
      detail: '코드값 정보를 불러오는 중',
    },
    notices: {
      sortWithinPage: '정렬은 현재 쪽 안에서만 적용됩니다.',
      duplicateDisplayOrder:
        '정렬 순서가 같은 코드값이 있습니다. 순서가 같으면 코드 순으로 표시됩니다.',
    },
    fields: {
      code: '코드',
      codeName: '코드명',
      displayOrder: '정렬 순서',
      effectivePeriod: '유효기간',
      effectiveFrom: '유효 시작',
      effectiveTo: '유효 종료',
      manage: '관리',
    },
    placeholders: {
      code: '코드를 입력하세요',
      codeName: '코드명을 입력하세요',
      displayOrder: '정렬 순서를 입력하세요',
    },
    empty: {
      groupNotSelected: '왼쪽에서 코드그룹을 먼저 선택하세요',
      noneTitle: '이 코드그룹에 등록된 코드값이 없습니다',
      noneDescription: '코드값 추가를 눌러 첫 코드값을 등록해 주세요.',
      noMatchTitle: '조건에 맞는 코드값이 없습니다',
      noMatchDescription: '미사용 포함을 선택하면 미사용 코드값도 표시됩니다.',
      notSelected: '위 목록에서 코드값을 먼저 선택하세요',
      beyondLastTitle: '이 쪽에는 결과가 없습니다',
      beyondLastDescription: '첫 쪽으로 이동해 주세요.',
    },
    values: {
      period: (from: string, to: string): string => `${from} ~ ${to}`,
      empty: '—',
    },
    validation: {
      required: '필수 입력 항목입니다.',
      codeBlank: '코드는 공백만으로 지정할 수 없습니다.',
      codeNameBlank: '코드명은 공백만으로 지정할 수 없습니다.',
      codeTooLong: '코드는 50자를 넘을 수 없습니다.',
      codeNameTooLong: '코드명은 200자를 넘을 수 없습니다.',
      displayOrderInvalid: '정렬 순서는 정수로 입력해 주세요.',
      effectiveRangeReversed: '유효 종료는 유효 시작과 같거나 그 뒤여야 합니다.',
    },
    dialog: {
      deactivateTitle: '코드값 사용 중지',
      deactivateQuestion: '이 코드값의 사용을 중지하시겠습니까?',
      deactivateDescription:
        '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 코드값이 그대로 표시됩니다.',
    },
  },
} as const;
