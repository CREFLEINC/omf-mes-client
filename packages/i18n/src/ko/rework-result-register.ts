export const reworkResultRegister = {
  title: '재작업 실적 등록',
  workOrders: '재작업 작업지시',
  empty: '진행할 재작업 작업지시가 없습니다.',
  loadError: '재작업 정보를 불러오지 못했습니다.',
  selectWorkOrder: '재작업 W/O를 선택해 주세요.',
  pickTitle: '재작업 작업지시를 선택해 주세요',
  pickHint: '왼쪽 목록에서 선택하면 실적을 입력할 수 있습니다.',

  workOrderUnknown: 'W/O —',

  workerLabel: (workerNo: string): string => `사번 ${workerNo}`,
  workerUnknown: '사번 —',
  pageNav: '재작업 작업지시 목록 페이지 이동',
  list: {
    item: '품목',
    qty: '계획 수량',
    status: '상태',
    disposition: '처분 수량',
    sourceLot: '기존 LOT 번호',
    nonconformance: '부적합 내용',
    progress: '재작업',
    reworkChip: '재작업',
    plannedChip: '배포 전',
    plannedStart: '계획 시작일시',
  },
  notReleased: '배포를 먼저 진행해 주세요',
  sourceLot: '기존 LOT 번호',
  nonconformance: '근거',
  disposition: '처분',

  sourceLotValue: (lotNo: string, qty: string, uom: string): string =>
    uom === '' ? `${lotNo} ${qty}` : `${lotNo} ${qty} ${uom}`,
  nonconformanceValue: (no: string, description: string): string => `부적합 ${no}, ${description}`,
  dispositionValue: (qty: string, uom: string, decidedOn: string): string =>
    `재작업 ${uom === '' ? qty : `${qty} ${uom}`} (${decidedOn})`,
  qtyWithUom: (qty: string, uom: string): string => (uom === '' ? qty : `${qty} ${uom}`),
  progressValue: (done: string, target: string, uom: string): string =>
    uom === '' ? `${done} / ${target}` : `${done} / ${target} ${uom}`,
  unknown: '확인 중',
  steps: {
    label: '재작업 단계',
    input: '실적 입력',
    defect: '불량 등록',
  },
  quantities: {
    goodQty: '양품 수량',
    defectQty: '불량 수량',
    holdQty: '보류 수량',
    scrapQty: '폐기 수량',
  },
  keypad: {
    title: '입력',
    unit: (uom: string): string => `단위 ${uom}`,
  },
  total: '합계',
  exceeded: (target: number, uom: string) =>
    uom === ''
      ? `처분 수량(${target})을 넘을 수 없습니다.`
      : `처분 수량(${target} ${uom})을 넘을 수 없습니다.`,
  partial: (remaining: number, uom: string) =>
    uom === ''
      ? `부분 실적입니다. 미처리 수량은 ${remaining}입니다.`
      : `부분 실적입니다. 미처리 수량은 ${remaining} ${uom}입니다.`,
  helpTitle: '재작업 실적 입력 안내',
  reworkHint: '재작업 후에도 불량인 수량만 입력해 주세요.',
  lotHint:
    '재작업 결과는 기존 LOT에 기록됩니다. OQC 불합격 재작업이면 불량, 보류, 폐기 수량만 새 불량 LOT으로 나뉩니다.',
  split: {
    title: '불량 수량을 새 LOT으로 나눴습니다.',
    wholeTitle: '기존 LOT 전체가 불량이 됐습니다.',
    value: (lotNo: string, qty: string, uom: string, nonconformanceNo: string): string =>
      `LOT ${lotNo}, ${uom === '' ? qty : `${qty} ${uom}`}, 부적합 ${nonconformanceNo}`,
  },
  sourceLabel: {
    reissue: '기존 LOT 라벨 다시 발행',
    printing: '기존 LOT 라벨을 인쇄하는 중입니다.',
    printed: '기존 LOT 라벨을 다시 발행했습니다. 줄어든 수량으로 바꿔 붙여 주세요.',
    printFailed: '라벨을 인쇄하지 못했습니다. 프린터를 확인한 뒤 다시 발행해 주세요.',
    shellUnavailable: '이 단말에서 인쇄할 수 없습니다.',
    reportFailed: '라벨은 인쇄되었지만 인쇄 결과를 전송하지 못했습니다. 연결을 확인해 주세요.',
    retryReport: '다시 전송',
    issueFailed: '라벨을 다시 발행하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
    forbidden: '이 단말에는 라벨 출력 권한이 없습니다. 관리자에게 문의해 주세요.',
  },
  goodLot: {
    label: '양품을 담을 생산 LOT',
    placeholder: '생산 LOT을 선택하세요',
    option: (lotNo: string, qty: string, uom: string): string =>
      `${lotNo} (${uom === '' ? qty : `${qty} ${uom}`})`,
    loadFailed: '생산 LOT을 불러오지 못했습니다. LOT이 여러 개면 실적이 등록되지 않습니다.',
    retry: '다시 불러오기',
  },
  helpConfirm: '확인',
  defectCode: '불량 코드',
  defectCodePlaceholder: '불량 코드를 선택하세요',
  defectCodeLoadFailed: '불량 코드를 불러오지 못했습니다. 코드 없이도 저장할 수 있습니다.',
  defectCodeEmpty: '등록된 불량 코드가 없습니다. 코드 없이 저장할 수 있습니다.',
  defectCodeRetry: '다시 불러오기',
  reset: '입력 초기화',
  confirm: '확인',
  prev: '이전',
  save: '실적 저장',
  queued: '실적을 저장했습니다.',
  queueError: '실적을 단말에 저장하지 못했습니다. 다시 시도해 주세요.',
  rejected: '실적이 등록되지 않았습니다.',
  rejectedHint:
    '입력한 수량과 선택한 작업지시를 확인한 뒤 다시 저장해 주세요. 계속 실패하면 관리자에게 문의해 주세요.',
  gateUnidentified:
    '단말이나 선택한 작업지시의 공정을 확인하지 못해 저장할 수 없습니다. 화면을 다시 연 뒤 작업지시를 다시 선택해 주세요.',
  gateChecking: '단말 기능을 확인하는 중입니다.',
  gateUnavailable: '단말 기능을 확인할 수 없어 저장할 수 없습니다.',
  pending: (count: number) => `미전송 ${count}건`,
} as const;
