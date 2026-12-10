/**
 * P-02-16 반납 처리(POP · 피처 020 이야기 4 · 시안 ⑤). 현장에서 남은 자재를 그 W/O 소모 계산에서 「반납」으로
 * 잡는다 — 재고는 움직이지 않는다(창고로 가져간 자재는 창고가 019 반납 입고로 받는다). 「현장 반납」과 「반납 입고」를
 * 섞지 않는다. 오프라인 대기열은 없다.
 */
export const fieldReturn = {
  title: '반납 처리',
  chooseTitle: '반납할 작업지시를 고르세요',
  searchLabel: 'W/O 번호',
  searchPlaceholder: 'W/O 번호 스캔 또는 검색',
  chooseNote:
    '진행 중이거나 마감 후 자재 정산 전인 작업지시입니다. 작업 단계 줄에서 넘어오면 이 단계를 건너뜁니다.',
  noWorkOrders: '반납할 수 있는 작업지시가 없습니다.',
  noWorkOrdersHint: 'W/O 번호를 바꿔 다시 찾으세요.',
  loadingWorkOrders: '작업지시를 불러오는 중입니다.',
  workOrdersFailed: '작업지시를 불러오지 못했습니다.',
  workOrdersPartial:
    '작업지시 일부를 불러오지 못했습니다. 목록에 없으면 작업 단계 줄에서 넘어오세요.',
  workOrderFailed: '작업지시 정보를 불러오지 못했습니다.',
  next: '다음',
  band: {
    workOrder: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    status: '상태',
  },
  states: {
    open: '진행',
    notFinalized: '마감 (정산 전)',
    finalized: '마감 (정산 완료)',
  },
  chips: { notFinalized: '정산 전', open: '진행' },
  changeWorkOrder: 'W/O 바꾸기',
  scanLabel: '자재 LOT 스캔',
  manualLabel: '자재 LOT 번호',
  lotsTitle: '이 작업지시로 나간 자재 LOT',
  lotLine: (item: string, issued: string, returned: string): string =>
    `${item} 출고 ${issued} 반납 ${returned}`,
  /** LOT 줄 끝에 붙는 이관 — 다른 작업지시에서 이관 받은 양 · 다른 작업지시로 이관한 양(있을 때만). */
  lotReceived: (qty: string): string => `이관 받음 ${qty}`,
  lotTransferred: (qty: string): string => `이관 보냄 ${qty}`,
  returnable: (qtyWithUnit: string): string => `반납 가능 ${qtyWithUnit}`,
  noLots: '이 작업지시로 나간 자재 LOT 이 없습니다.',
  lotsFailed: '자재 LOT 을 불러오지 못했습니다.',
  lotsLoading: '자재 LOT 을 불러오는 중입니다. 잠시 뒤 다시 스캔하세요.',
  qtyLabel: '반납 수량',
  qtyHint: (qtyWithUnit: string): string => `반납 가능 ${qtyWithUnit}. 재고는 바뀌지 않습니다.`,
  noLot: '자재 LOT 을 스캔하거나 목록에서 고르세요.',
  over: (qty: string): string => `이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 ${qty})`, // ui-check-ignore: C-13 계약 §3 서버 문구와 같은 글
  notIssued: '이 W/O 로 출고된 자재 LOT 이 아닙니다.',
  /** W/O 번호를 모르면(단건을 못 읽음) 「이 작업지시」로 — 빈 자리가 남지 않게. */
  notIssuedDetail: (lotNo: string, workOrderNo: string): string =>
    workOrderNo.trim() === ''
      ? `${lotNo} 는 이 작업지시로 나가지 않았습니다.`
      : `${lotNo} 는 ${workOrderNo} 으로 나가지 않았습니다.`,
  submit: '반납 처리',
  submitting: '반납 처리하는 중',
  done: (lotNo: string, qtyWithUnit: string): string =>
    `반납 처리했습니다. ${lotNo} ${qtyWithUnit}`,
  doneDetail: '재고는 그대로입니다. 자재를 창고로 가져가면 창고에서 반납 입고하세요.',
  finalized: '자재 정산을 마친 작업지시라 반납 처리할 수 없습니다.',
  finalizedDetail: '자재는 창고에서 반납 입고로 받습니다(이 작업지시 소모에는 붙지 않습니다).',
  offline: '오프라인에서는 반납 처리를 할 수 없습니다.',
  offlineDetail:
    '연결되면 다시 하세요. 급하면 관리자가 관리웹 W/O 마감 화면에서 대신 등록할 수 있습니다.',
  failed: '반납 처리하지 못했습니다. 다시 시도하세요.',
  mineTitle: '이 단말에서 방금 등록한 반납',
  mineLine: (lotNo: string, qtyWithUnit: string): string => `${lotNo} ${qtyWithUnit}`,
  cancel: '취소',
  cancelOf: (lotNo: string): string => `${lotNo} 반납 처리 취소`,
  cancelTitle: '반납 처리를 취소할까요?',
  cancelBody: (lotNo: string, qtyWithUnit: string): string =>
    `${lotNo} ${qtyWithUnit} 반납을 이 작업지시 소모 계산에서 뺍니다. 재고는 바뀌지 않습니다.`,
  cancelConfirm: '반납 취소',
  cancelClose: '닫기',
  cancelled: (lotNo: string): string => `${lotNo} 반납 처리를 취소했습니다.`,
  cancelFailed: '반납 처리를 취소하지 못했습니다. 다시 시도하세요.',
  workerMissing: '사번을 확인한 뒤 반납 처리하세요.',

  /**
   * 이관(서버 #1325 · #1326 · 사용자 결정 2026-12-10) — 라인에 남은 자재 LOT 을 창고로 돌려보내지 않고 같은 라인의 다음
   * 작업지시로 이관한다. 재고는 움직이지 않고 두 작업지시의 소모 계산만 바뀐다. 낱말은 「이관」, 보낸 쪽 양은
   * 「이관 보냄」, 받은 쪽 양은 「이관 받음」(사용자 결정 2026-12-10).
   */
  transfer: {
    /** 작업 줄 단추 — LOT 을 고르면 켜진다. */
    open: '다음 작업지시로 이관',
    title: '이관 받을 작업지시',
    lotLabel: '이관할 자재 LOT',
    lotItem: '품목',
    remaining: '남은 양',
    loading: '이관 받을 작업지시를 불러오는 중입니다.',
    loadFailed: '이관 받을 작업지시를 불러오지 못했습니다.',
    empty: '이관 받을 수 있는 작업지시가 없습니다.',
    emptyHint: '같은 라인에 배포된 작업지시 중 이 자재를 쓰는 작업지시만 표시됩니다.',
    /** 받을 작업지시 줄 — 「계획 시작 12-10 07:00」 · 「소요 8.101 KG」. */
    plannedStart: (text: string): string => `계획 시작 ${text}`,
    required: (qtyWithUnit: string): string => `소요 ${qtyWithUnit}`,
    qtyLabel: '이관 수량',
    qtyHint: (qtyWithUnit: string): string => `남은 양 ${qtyWithUnit}`,
    over: (qty: string): string => `남은 양보다 많이 이관할 수 없습니다 (가능 ${qty})`, // ui-check-ignore: C-13 서버 거절 문구와 같은 모양
    back: 'LOT 다시 선택',
    submit: '이관',
    submitting: '이관하는 중',
    done: (lotNo: string, qtyWithUnit: string, workOrderNo: string): string =>
      `${workOrderNo} 작업지시로 이관했습니다. ${lotNo} ${qtyWithUnit}`,
    failed: '이관하지 못했습니다. 다시 시도하세요.',
    listTitle: '이관 내역',
    sent: '이관 보냄',
    received: '이관 받음',
    toWorkOrder: (workOrderNo: string): string => `받은 작업지시 ${workOrderNo}`,
    fromWorkOrder: (workOrderNo: string): string => `보낸 작업지시 ${workOrderNo}`,
    cancelOf: (lotNo: string): string => `${lotNo} 이관 취소`,
    cancelTitle: '이관을 취소할까요?',
    cancelBody: (lotNo: string, qtyWithUnit: string): string =>
      `${lotNo} ${qtyWithUnit} 이관을 취소하고 이 작업지시의 남은 자재로 되돌립니다.`,
    cancelConfirm: '이관 취소',
    cancelled: (lotNo: string): string => `${lotNo} 이관을 취소했습니다.`,
    cancelFailed: '이관을 취소하지 못했습니다. 다시 시도하세요.',
  },
  /**
   * 작업지시 마감 뒤 「남은 자재」 단계(생산 작업 P-02-04 안 · 사용자 결정 2026-12-10 · 서버 회신 msg_8e62904ef01a).
   * LOT 마다 다음 작업지시로 이관 또는 반납을 고른다. 이관만 등록하고 반납은 기록하지 않는다(창고가 반납 입고로 받는다).
   * 생산 단말은 모두 자재 반납 권한이 있다고 본다(사용자 2026-12-10) — 권한 없는 단말용 문구는 두지 않는다.
   */
  leftover: {
    /** 작업 단계 줄 ④ · 화면 제목. */
    title: '남은 자재',
    /** 위 흐름 띠(A안 · 사용자 선택 2026-12-11): [마감한 작업지시] → [받을 작업지시][바꾸기]. */
    closedWorkOrder: '마감한 작업지시',
    target: '받을 작업지시',
    noTarget: '이관 받을 수 있는 작업지시가 없습니다.',
    changeTarget: '바꾸기',
    pickTarget: '이관 받을 작업지시 선택',
    lotsTitle: '남은 자재 LOT',
    left: '남은 양',
    actionLabel: (lotNo: string): string => `${lotNo} 처리`,
    /** LOT 카드의 큰 선택 단추 — 이름 + 어디로 가는지. */
    actions: {
      transfer: '이관',
      transferTo: '다음 작업지시로',
      return: '반납',
      returnTo: '창고로',
    },
    /** 이관 단추가 꺼진 까닭(단추 안 작은 글). */
    cannotTransfer: {
      noTarget: '받을 작업지시 없음',
      notInTarget: '받을 작업지시에 없음',
      transferred: '이미 이관한 LOT',
    },
    qty: '이관 수량',
    returnQty: '반납 수량',
    wholeLot: 'LOT 그대로',
    unit: (uom: string): string => `단위 ${uom}`,
    qtyOf: (item: string): string => `${item} 이관 수량`,
    summaryTransfer: (count: number): string => `이관 ${String(count)} LOT`,
    summaryReturn: (count: number): string => `반납 ${String(count)} LOT`,
    later: '나중에',
    confirm: '확인',
    confirming: '처리하는 중',
    loading: '남은 자재를 불러오는 중입니다.',
    loadFailed: '남은 자재를 불러오지 못했습니다.',
    needQty: (lotNo: string): string => `${lotNo} 이관 수량을 입력해 주세요.`,
    failed: '이관하지 못했습니다. 다시 시도해 주세요.',
    /** [확인] 뒤 결과 — 「이관함」 | 「창고로 가져갈 LOT」 두 칸. */
    resultTitle: '처리 결과',
    transferredTitle: '이관함',
    receivedBy: '받은 작업지시',
    returnList: '창고로 가져갈 LOT',
    returnPlace: '받는 곳',
    returnPlaceName: '자재 창고 반납 입고',
    noneTransferred: '이관한 LOT 이 없습니다.',
    noneReturned: '창고로 가져갈 LOT 이 없습니다.',
    toList: '작업지시 목록',
    nothingLeft: (workOrderNo: string): string =>
      `${workOrderNo}를 마감했습니다. 남은 자재가 없어 작업지시 목록으로 돌아갑니다.`,
  },
} as const;
