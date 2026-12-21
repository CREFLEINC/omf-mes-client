export const partsIqcInspection = {
  planUpdate: {
    checkFailed: '최신 검사 기준을 확인하지 못했습니다.',
    retry: '다시 확인',
    title: '새 검사 기준이 있습니다',
    versions: (current: number | null, latest: number | null) =>
      `현재 ${current === null ? '기준 없음' : `${String(current)}판`} → 최신 ${String(latest)}판`,
    apply: '최신 기준 적용',
    confirmTitle: '최신 검사 기준을 적용할까요?',
    description: '검사 항목·규격·XRF 재질 한도를 최신 유효 확정 기준으로 다시 불러옵니다.',
    keep: '현재 기준 유지',
    unsaved: '입력 중인 결과가 있습니다. 입력을 취소한 뒤 기준을 변경하세요.',
    resultsExist: '저장된 검사 결과가 있어 기준을 변경할 수 없습니다.',
    failed: '기준을 적용하지 못했습니다. 의뢰와 최신 버전을 다시 확인하세요.',
  },
  title: 'IQC (수입검사) 조회·판정',
  breadcrumbRoot: '품질 관리',
  plant: '공장',

  tabs: { input: '검사 진행', history: '검사 이력' },
  history: {
    loading: '검사 이력을 불러오는 중입니다.',
    failed: '검사 이력을 불러오지 못했습니다.',
    empty: '검사 이력이 없습니다.',
    emptyHint: '검사 결과를 저장하면 이곳에 기록됩니다.',
    round: '차수',
    roundNo: (n: number) => `${String(n)}차`,
    inspectedAt: '검사일시',
    inspector: '검사자',
    inspectedQty: '검사 수량',
    rejectedQty: '불합격량',
    judgment: '판정',
    status: '상태',
    statusOf: { DRAFT: '작성 중', CONFIRMED: '확정' } as Record<string, string>,
    noMeasurements: '검사 이력이 없습니다.',
    defects: '불량 유형',
  },
  today: '오늘 입고',

  plan: {
    open: '기준 조회',
    title: '검사 기준 상세',
    edit: '수정',
    version: '버전',
    versionNo: (no: number) => `${String(no)}판`,
    seq: '검사 차수',
    seqNo: (no: number) => `${String(no)}차`,
    facts: {
      planCode: '기준서 코드',
      effectiveFrom: '적용 시작일',
    },
    dataTypeOf: { NUMERIC: '수치형', BOOLEAN: '선택형', TEXT: '텍스트형' } as Record<
      string,
      string
    >,
    sampling: '검사 방식',
    full: '전수검사',
    ratio: (r: number) => `샘플 LOT 의 ${String(r)}%`,
    qty: (n: number) => `샘플 ${String(n)}개`,
    no: 'No.',
    method: '유형',
    count: '측정 횟수',
    acceptance: '허용 불량 수',
    okNg: 'OK / NG',
    items: '검사 항목',
    itemCount: (n: number) => `(${String(n)}개)`,
    itemsNone: '검사 항목 미등록',
  },

  dialog: {
    legacyUnsupported: '이전 방식으로 만든 검사 의뢰라 이 화면에서 처리할 수 없습니다.',
    reinspectNote: '제출하면 다음 차수 검사가 추가되고 기존 결과는 그대로 남습니다.',
    title: 'IQC 수입검사',
    widthGrip: '끌어서 창 폭 조절',
    loading: '검사 정보를 불러오는 중입니다.',
    loadFailed: '검사 정보를 불러오지 못했습니다.',
    noPlan: '적용된 검사 기준이 없습니다. 종합 판정만 입력하고, 판정 근거 자료는 첨부해 주세요.',
    planVersionNote:
      '변경한 검사 기준은 새로 발행되는 IQC 검사 건부터 적용됩니다. 이미 발행된 건에는 발행 당시의 기준이 적용됩니다.',
    setPlan: '검사 기준 설정',
    confirmed: (judgment: string) => `이미 확정된 검사입니다. 판정은 ${judgment}입니다.`,
    workerMissing:
      '이 계정에 연결된 작업자가 없어 검사자를 정할 수 없습니다. 관리자에게 작업자 연결을 요청해 주세요.',
  },

  target: {
    heading: '검사 대상',
    itemCode: '자재 코드',
    itemName: '자재명',
    plan: '검사 기준서',
    planName: '모델',
    condition: '검사 조건',
    conditionAql: (aql: number) =>
      `AQL ${Number.isInteger(aql) ? aql.toFixed(1) : String(aql)} · 육안 검사`, // ui-check-ignore: C-13 설계 확정 표기 「AQL 1.0 · 육안 검사」(screens/W-01-01.md)
    conditionNone: '미지정',
    conditionAqlPlan: (aql: number, level: string, n: number, ac: number, re: number) =>
      `AQL ${String(aql)}, ${level}: 시료 ${String(n)}개 중 불량 ${String(ac)}개 이하 합격, ${String(re)}개 이상 불합격`,
    sample: '시료 수',
    sampleDimension: '치수 시료 수',
    sampleValue: (n: number, c: number) => `시료 n=${String(n)}, C=${String(c)}`,
    dimensionCount: '치수 항목',
    inspector: '검사자',
  },

  lot: {
    heading: 'LOT 정보',
    supplier: '공급사',
    lotNo: 'LOT 번호',
    qty: 'LOT 수량',
    receivedAt: '입하일시',
    inspectedQty: '시료 수',
    invalidInspectedQty: '1 이상의 정수를 입력해 주세요.',
    inspectedAt: '검사일시',
    inspectedTime: '검사일시',
    inspectedHour: '검사 시각(시)',
    inspectedMinute: '검사 시각(분)',
    hourHead: '시',
    minuteHead: '분',
    timePlaceholder: '시각을 선택하세요',
    panelTimePlaceholder: '시각 선택',
  },

  dimension: {
    heading: '검사 항목',
    progress: (done: number, total: number) => `${String(done)}/${String(total)} 항목`,
    item: 'No.',
    content: '검사 내용',
    spec: '규격',
    range: '범위',
    sample: (n: number) => `n${String(n)}`,
    judgment: '판정',
    cell: (seq: number, n: number) => `항목 ${String(seq)} n${String(n)} 측정값`,
    state: { err: '규격 이탈', empty: '미입력', wait: '입력 중', done: '완료' },
    none: '검사 항목 없음',
  },
  xrf: {
    heading: 'XRF 검사',
    confirmMissing: 'XRF 원소 값을 모두 넣어야 확정합니다.',
    onWeb: (count: number) => `XRF 항목 ${String(count)}개는 관리웹에서 입력합니다.`,
    progress: (done: number, total: number, exceeded: number) =>
      `${String(done)}/${String(total)} 부위 · 이탈 ${String(exceeded)}`, // ui-check-ignore: C-13 시안 확인 표기
    note: '함량 단위는 ppm입니다. ND는 검출 한계 이하이며 합격으로 판정합니다.',
    material: (name: string) => `재질 ${name}`,
    sampleName: '시료명',
    testedAt: '시험일시',
    element: '원소',
    content: '함량(ppm)',
    limit: '한도',
    judgment: '판정',
    limitValue: (ppm: number) => `≤ ${String(ppm)}`,
    nd: 'ND',
    ndLabel: (part: string, element: string) => `${part} ${element} ND`,
    cell: (part: string, element: string) => `${part} ${element} 함량`,
    invalid: '0 이상의 숫자로 입력하세요.',
    summary: (exceeded: number, missing: number) =>
      `XRF 검사: 이탈 ${String(exceeded)} · 미입력 ${String(missing)}`, // ui-check-ignore: C-13 시안 확인 표기
    report: '성적서',
    reportUpload: '성적서 올리기',
    reportChange: '바꾸기',
    reportPick: (part: string) => `${part} 성적서 파일`,
    reportRemove: (part: string) => `${part} 성적서 빼기`,
    reportAfterDraft: '임시 저장한 뒤 올릴 수 있습니다.',
    reportFailed: '성적서를 올리지 못했습니다. 다시 시도하세요.',
    reportOpenFailed: '성적서를 열지 못했습니다.',
    within: '기준 이내',
    partValues: (part: string) => `${part} 원소 값`,
    exceededValue: (element: string, ppm: number) => `${element} ${String(ppm)}`,
  },

  drawing: {
    heading: '기준서 도면',
    alt: (n: number) => `검사기준서 도면 ${String(n)}`,
    none: '도면 미등록',
    prev: '이전 도면',
    next: '다음 도면',
  },

  visual: {
    unit: '개',
    checks: '기타 검사 항목',
    checkNo: 'No.',
    checkItem: '검사 항목',
    checkValue: '측정 결과',
    checkValueLabel: (name: string) => `${name} 측정 결과`,
    defects: '불량 수',
    defectsLabel: (name: string) => `${name} 불량 수`,
    defectsRequired: 'NG로 판정한 항목에 불량 수(1 ~ 시료 수)를 입력해 주세요.',
    remarks: '비고',
    remarksPlaceholder: '비고를 입력하세요',
  },

  verdict: {
    heading: '판정',
    suggested: '자동 판정 결과',
    pending: '검사 항목을 입력하면 판정 결과가 표시됩니다.',
    noPlan: '검사 기준이 없어 자동 판정을 할 수 없습니다.',
    waiting: '판정 대기',
    overall: '종합 판정',
    defectItems: (count: number) => `(불량 항목 ${String(count)})`,
    reason: '판정 변경 사유',
    reasonHint: '자동 판정과 다르게 확정하려면 사유를 입력해 주세요.',
  },

  judgment: { ACCEPTED: '합격', REJECTED: '불합격', HELD: '보류' } as Record<string, string>,
  skipped: {
    band: '검사 생략',
    notice: '기본 설정에 따라 생략',
    requestNo: '의뢰번호',
    detailTab: '검사 상세',
    itemCode: '품목코드',
    itemName: '품목명',
  },

  requestStatus: {
    REQUESTED: '대기',
    IN_PROGRESS: '진행',
    SKIPPED: '검사 생략',
  } as Record<string, string>,
  ok: 'OK',
  ng: 'NG',

  footer: {
    undo: '되돌리기',
    redo: '다시 실행',
    clear: '비우기',
    submit: '제출',
    submitting: '제출 중…',
    submitted: '검사를 확정했습니다.',
  },
  confirm: {
    title: (judgment: string): string => {
      const last = judgment.charCodeAt(judgment.length - 1) - 0xac00;
      const batchim = last >= 0 && last <= 11171 ? last % 28 : 0;
      return `${judgment}${batchim === 0 || batchim === 8 ? '로' : '으로'} 확정하시겠습니까?`;
    },
    note: '확정 후에는 판정을 변경할 수 없습니다.',
    target: '검사 대상',
    lot: 'LOT',
    supplier: '공급사',
    dimension: '치수 검사',
    dimensionValue: (out: number, missing: number) =>
      `규격 이탈 ${String(out)} · 미입력 ${String(missing)}`, // ui-check-ignore: C-13 사용자 지시 표기(#247)
    checksValue: (ng: number, missing: number) => `NG ${String(ng)} · 미판정 ${String(missing)}`, // ui-check-ignore: C-13 사용자 지시 표기(#247)
    ok: '이상 없음',
    check: '확인 필요',
    back: '돌아가기',
    action: (judgment: string) => `${judgment} 확정`,
  },
};
