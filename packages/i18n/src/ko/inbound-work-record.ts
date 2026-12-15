const hasFinal = (word: string): boolean => {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 ? code % 28 !== 0 : /[013678LRMNlmngktp]/.test(last);
};

export const inboundWorkRecord = {
  title: '입고 마감',
  noPlant: '쓰는 공장이 없습니다.',
  splitter: '끌어서 목록·상세 폭 조절',
  listCollapse: '입하 LOT 목록 접기',
  listExpand: '입하 LOT 목록 펼치기',
  filters: {
    label: '조회 조건',
    periodFrom: '입하 시작일',
    periodTo: '입하 종료일',
    supplier: '공급사',
    supplierAll: '전체',
    query: '품목 · 입하 LOT', // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md)
    queryPlaceholder: '품목 코드·이름 또는 IL 번호를 입력하세요',
  },
  views: {
    label: '상태',
    ready: '최종 마감 대기',
    prog: '진행',
    final: '최종 마감',
  },
  list: {
    label: '입하 LOT 목록',
    columns: {
      inboundLot: '입하 LOT',
      supplier: '공급사',
      itemCode: '품목코드',
      itemName: '품목명',
      receivingDate: '입하일',
      lotCount: 'LOT 수',
      receivedQty: '입하 수량',
      goodsReceivedQty: '입고 수량',
      status: '상태',
      reason: '최종 마감 못 하는 이유',
      finalized: '최종 마감',
    },
    empty: (view: string) => `「${view}」 입하 LOT가 없습니다.`,
    open: (inboundLotNo: string) => `${inboundLotNo} 열기`,
    separator: ' · ', // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md 「 · 」로 잇는다)
    readyChip: '최종 마감 대기',
    customsChip: '통관번호 확인',
    autoClosed: '자동 마감',
    receiving: '입하 중 — 아직 마감 전',
    blockedUnknown: '상세에서 이유를 확인하세요',
  },
  blockers: {
    IQC_IN_PROGRESS: (count: number) => `IQC 진행 중 — 자재 관리 LOT ${String(count)}개`,
    DISPOSITION_IN_PROGRESS: (count: number) => `처분 진행 중 — 자재 관리 LOT ${String(count)}개`,
    NOT_RECEIVED: (count: number) => `입고 안 됨 — 자재 관리 LOT ${String(count)}개`,
    RECEIPT_CANCEL_PENDING: (count: number) =>
      `입고 취소 요청 중 — 자재 관리 LOT ${String(count)}개`,
  },
  detail: {
    label: '입하 LOT 상세',
    pickTitle: '입하 LOT를 고르세요',
    inboundLot: '입하 LOT',
    statusLabel: '상태',
    status: {
      ready: '최종 마감 대기',
      prog: '진행',
      final: '최종 마감',
    },
    supplier: '공급사',
    itemCode: '품목코드',
    itemName: '품목명',
    receivingDate: '입하일',
    receiptClosed: '입하 마감',
    notClosed: '마감 전',
    autoClosedSuffix: ' (날짜 바뀜 자동)',
    receivedQty: '입하 수량',
    goodsReceivedQty: '입고 수량',
    blocked: (reason: string) => `최종 마감할 수 없습니다 — ${reason}.`,
    finalized: (at: string, by: string) => `최종 마감 ${at} · ${by}`, // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md)
    finalizedNoName: (at: string) => `최종 마감 ${at}`,
    matchTitle: 'P/O 매칭',
    noMatchYet: '아직 입하 중이라 매칭이 없습니다.',
    editMatch: '매칭 수정',
    matchLabel: 'P/O 매칭 표',
    matchColumns: {
      line: 'P/O 라인',
      orderDate: '발주일',
      ordered: '발주량',
      previous: '이전 받은 양',
      thisMatch: '이번 매칭',
      tolerance: '허용치',
      remaining: '남은 한도',
    },
    lineName: (purchaseOrderNo: string, lineNo: number) => `${purchaseOrderNo} · ${String(lineNo)}`, // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md 「PO-…0031/10」 줄 이름)
    unallocatedRow: 'P/O 없음',
    totalLabel: '합계',
    total: (sum: string, need: string, uom: string) => `${sum} / ${need} ${uom}`,
    excessChip: (qty: string) => `초과 ${qty}`,
    openedAfterClose: '초과분 발주 · 마감 뒤 생김', // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md)
    lotsTitle: '자재 관리 LOT',
    lotsCount: (count: number) => `${String(count)}건`,
    check: {
      label: '마감 점검',
      received: '입하',
      matched: 'P/O 매칭',
      goods: '입고',
      unallocated: (qty: string) => `P/O 없음 ${qty}`,
      ok: '수량 일치',
      mismatch: '수량 확인 필요',
    },
    lotsLabel: '자재 관리 LOT 표',
    lotColumns: {
      lotNo: 'LOT No.',
      qty: '수량',
      status: '상태',
    },
    lotStatus: {
      received: '입고됨',
      awaitingFinal: '최종 마감 대기',
      receiptCancelPending: '입고 취소 요청 중',
      returned: '반품 처리 완료',
      disposed: '폐기 처리 완료',
      dispositionInProgress: '처분 진행',
      iqcInProgress: 'IQC 진행',
      inspectionHold: '검사 대기 · 보류', // ui-check-ignore: C-13 설계 확정 문구(screens/W-01-16.md)
      waitingReceipt: '입고 대기',
    },
    finalize: '최종 마감',
    customsTitle: '통관번호 확인 필요',
    customsGuide:
      '최종 마감을 누르면 ERP에서 통관번호를 다시 확인합니다. 그래도 없으면 마감되지 않습니다.',
    customsLine: (purchaseOrderNo: string, lineNo: number, itemCode: string, itemName: string) =>
      `${purchaseOrderNo} ${String(lineNo)}번 줄(${itemCode} ${itemName})`,
  },
  editor: {
    qtyLabel: (line: string) => `${line} 이번 매칭`,
    errorsTitle: '저장할 수 없습니다',
    notNumber: (line: string) => `${line}: 0 이상의 수를 넣으세요`,
    overLimit: (
      line: string,
      qty: string,
      limit: string,
      uom: string,
      ordered: string,
      tolerance: string,
      previous: string,
    ) =>
      `${line}: ${qty} — 한도 ${limit} ${uom}(발주 ${ordered} + 허용치 ${tolerance} − 받은 양 ${previous})를 넘습니다`,
    overTotal: (sum: string, need: string, uom: string, diff: string) =>
      `매칭 합 ${sum} ${uom}가 입하 수량 ${need} ${uom}를 넘습니다(+${diff})`,
    cancel: '취소',
    save: '매칭 저장',
    saved: (inboundLotNo: string) => `${inboundLotNo} 매칭을 고쳤습니다`,
    saveFailed: '매칭을 저장하지 못했습니다.',
    finalizedLocked: '최종 마감된 입하 LOT 입니다 — 매칭을 고칠 수 없습니다',
  },
  finalizeDialog: {
    title: '최종 마감할까요?',
    item: '품목',
    receivedQty: '입하 수량',
    goodsReceivedQty: '입고 수량',
    qty: (qty: string, uom: string) => `${qty} ${uom}`,
    unallocatedWarning: (qty: string, uom: string) =>
      `P/O 미매칭 수량 ${qty} ${uom}${hasFinal(uom) ? '은' : '는'} ERP로 전송되지 않습니다.`,
    acknowledge: 'ERP에 전송되지 않는 수량을 확인했습니다.',
    warning:
      '최종 마감하면 매칭한 입고 수량이 ERP 구매입고로 전송됩니다. 그 뒤에는 입고 취소, 마감 취소, P/O 매칭 수정이 불가능합니다.',
    cancel: '취소',
    confirm: '최종 마감',
    done: (inboundLotNo: string) => `${inboundLotNo} 최종 마감`,
    blocked: (reason: string) => `최종 마감할 수 없습니다 — ${reason}`,
    failed: '최종 마감하지 못했습니다.',
    customsTitle: '통관번호가 없어 최종 마감하지 못했습니다',
    customsLine: (purchaseOrderNo: string, lineNo: number) =>
      `${purchaseOrderNo} ${String(lineNo)}번 줄`,
    customsReady: '통관번호를 모두 골랐습니다. [최종 마감]을 다시 누르세요.',
  },
  errors: {
    conflict: '다른 사람이 먼저 바꿨습니다',
    reload: '다시 불러오기',
    stateLocked: '입하 중으로 돌아간 입하 LOT 입니다',
  },
};
