/**
 * M-01-08 자재 출고·피킹 — 지시대로 자재를 집어 라인으로 내보낸다.
 *
 * 보류 판정은 서버가 한다. 화면이 따로 재면 오프라인에서 두 판단이 갈린다.
 *
 * 모자라면 부분 출고로 두고 부족분을 남긴다. 대체 자재는 이 화면 밖이다.
 */
export const materialPicking = {
  title: '자재 출고·피킹',
  record: {
    picked: '자재 피킹',
    issued: '자재 출고',
  },
  orders: {
    /* 담당자로 좁히지 않는다. 내 것이라 부르면 남의 지시를 집을 때 화면이 거짓을 말한다. */
    legend: '피킹 지시',
    loading: '피킹 지시를 불러오는 중입니다',
    loadFailed: '피킹 지시를 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '피킹할 지시가 없습니다',
    /** 라인의 집은 양이 출고 뒤에도 그대로라, 막지 않으면 같은 수량이 한 번 더 나간다. */
    closed: '이미 출고가 끝난 지시입니다. 다시 내보낼 수 없습니다.',
    change: '다른 지시 선택',
    /** 계약은 코드만 내린다. 표시명은 공통코드가 내리고, 못 받으면 코드를 그대로 보인다. */
    type: (name: string) => `유형 ${name}`,
    /** 집은 것을 어디로 가져가는가. 말하지 않으면 그 자리가 사람의 기억에만 남는다. */
    /** 도착 창고 코드(사용자 지시 2026-12-11). 위치는 받는 쪽이 적치한다. */
    destination: (code: string) => `도착 ${code}`,
    directIssue: '작업지시 자재 출고',
    destinationLoading: '도착 창고를 불러오는 중입니다',
    /*
     * 끊긴 것과 서버가 없다고 답한 것을 가른다. 앞은 자리를 옮기면 풀리고 뒤는 옮겨도
     * 그대로다 - 뭉뚱그리면 될 일 없는 이동을 시킨다.
     */
    destinationOffline: '도착 창고를 확인할 수 없습니다. 연결을 확인해 주세요.',
    destinationUnknown:
      '도착 창고를 확인하지 못했습니다. 연결 문제가 아니니 담당자에게 알려 주세요.',
    /** 지시 목록 표(사용자 결정 2026-12-02 시안 B) — No · 지시 번호 · 유형 한 줄. */
    columns: { no: 'No', order: '지시 번호', type: '유형' },
    /** 줄을 누르면 그 지시를 연다 — 낭독 이름. */
    open: (no: string) => `${no} 피킹 지시 열기`,
  },
  lines: {
    legend: '피킹 라인',
    /** 몇 건 중 몇 건을 집었는지. 남은 일이 얼마인지가 이 줄로 보인다. */
    progress: (done: number, total: number) => `${String(done)} / ${String(total)}`,
    /** 분모에 들어가지만 집을 수 없는 라인. 남은 수가 안 줄어 보이는 까닭을 말한다. */
    heldCount: (count: string) => `보류 ${count}`,
    loading: '라인을 불러오는 중입니다',
    loadFailed: '라인을 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '이 지시에 라인이 없습니다',
    planned: (planned: string, picked: string) => `요청 ${planned} / 피킹 ${picked}`,
    /* 담긴 것은 아직 서버에 없다. 끝난 것으로 보이면 같은 라인을 다시 집는다. */
    queued: (qty: string) => `${qty} 전송 대기 — 아직 반영되지 않았습니다`,
    at: (locationCode: string) => `위치 ${locationCode}`,
    expiry: (date: string) => `유효 ${date}`,
    manufactured: (date: string) => `제조 ${date}`,
    /** 서버가 매긴 순위다. 화면이 다시 계산하지 않는다. */
    rank: (rank: number) => `선출 ${String(rank)}순위`,
    /** 보류는 서버가 표시해 내려준다. 사유는 코드로 와서 공통코드로 표시명을 푼다. */
    held: '보류 중',
    heldReason: (reason: string) => `보류 사유 ${reason}`,
    /* 표시명을 못 받았을 때만 코드를 보인다. 코드만 보이면 무엇이 걸렸는지 모른다. */
    heldReasonUnknown: (code: string) => `보류 사유 ${code} (표시명 없음)`,
    /*
     * 아직 안 온 것을 없는 것으로 말하지 않는다. 뭉치면 조회가 도는 동안 표시명이 없다고
     * 해 두었다가 이름으로 바뀐다.
     */
    heldReasonLoading: '보류 사유를 확인하는 중입니다',
    heldReasonFailed: '보류 사유를 확인하지 못했습니다',
    done: '피킹 완료',
    /**
     * 라인 표(사용자 결정 2026-12-02 시안 B) — No · 품목(코드 · 이름 한 줄) · 소포장(한 것/해야 할 것) · 수량. 소포장이 없는
     * 품목은 소포장 칸에 기본 단위로 한 것/해야 할 것을 적는다.
     */
    columns: { no: 'No', item: '품목', pack: '소포장', qty: '수량' },
    /** 줄의 품목 칸을 누르면 그 줄을 지금 줄로 — 낭독 이름. */
    open: (item: string) => `${item} 피킹`,
    progressOf: (done: string, needed: string) => `${done}/${needed}`,
  },
  /** 지금 줄 카드 — 품목코드 · 위치, − 수량 + , 환산 「= 100 KG (25 KG × 4)」(시안 B). */
  card: {
    label: '지금 피킹하는 라인',
    minus: '수량 1 감소',
    plus: '수량 1 증가',
    conversion: (base: string, per: string, count: string) => `= ${base} (${per} × ${count})`,
  },
  /**
   * 피킹 결과 알림(사용자 지시 2026-12-02) — 문장 한 줄과 ✕. 「RM1001-00012 8 BAG (200 KG) 피킹했습니다」.
   */
  pickDone: {
    sent: (item: string, qty: string) => `${item} ${qty} 피킹했습니다`,
    queued: (item: string, qty: string) => `${item} ${qty} 피킹을 전송 대기에 저장했습니다`,
    rejected: (item: string) => `${item} 피킹을 전송하지 못했습니다`,
    withBase: (packages: string, base: string) => `${packages} (${base})`,
    close: '알림 닫기',
  },
  scan: {
    legend: 'LOT 스캔',
    label: 'LOT 번호',
    placeholder: 'LOT 라벨을 스캔해 주세요',
    manualLabel: '직접 입력',
    manualSubmit: '입력',
    /** 계획과 다른 LOT 을 집으면 서버도 막는다. 눌러 보고 알게 두지 않는다. */
    mismatch: (expected: string) => `이 라인의 LOT이 아닙니다 (${expected})`,
    /** 지시의 어느 줄에도 없는 LOT 라벨. */
    notInOrder: '이 지시의 LOT이 아닙니다',
    matched: '라인의 LOT 과 같습니다',
  },
  /**
   * 005 — 스캔한 LOT 의 생애(US1-6). 미리 만든 대기 LOT 은 아직 입하되지 않았고 폐기 LOT 은 더는 쓰지 못한다.
   * 모바일 공용 LOT 조회 도우미(`patterns/lots.ts`)가 이 말을 쓴다 — POP 투입(P-02-03)과 같은 말이다.
   */
  lot: {
    waiting: '아직 입하되지 않은 LOT',
    voided: '폐기된 LOT',
  },
  qty: {
    label: '출고 수량',
    problem: {
      notNumber: '수량을 숫자로 입력해 주세요',
      notPositive: '수량은 0보다 커야 합니다',
      overPlanned: (limit: string) => `남은 요청 ${limit} 을(를) 넘을 수 없습니다`,
    },
  },
  /** 선출은 권고다. 강제 옵션은 서버가 갖고 있어 화면이 막지 않는다. */
  /**
   * 005 — 패키징 입력(US6 · FR-033·034). 화면은 늘 기본 단위로 열리고 보내는 값도 기본 단위다(SC-007).
   * 패키징 단위 이름(봉지 등)은 받은 이름, 없으면 단위 코드다.
   */
  pack: {
    /** 「봉지 100 EA」 — 패키징 단위 · 패키징 하나의 수량. */
    chip: (unit: string, per: string, uom: string) => `${unit} ${per} ${uom}`,
    count: (count: string, unit: string) => `${count}${unit}`,
    countWithLoose: (count: string, unit: string, loose: string) => `${count}${unit} + ${loose}`,
    /** 온전한 패키징이 하나도 없을 때. */
    looseOnly: (loose: string) => `낱개 ${loose}`,
    qty: (qty: string, uom: string) => `${qty} ${uom}`,
    /** 「700 EA (7봉지)」 */
    qtyWithPackages: (qty: string, uom: string, packages: string) => `${qty} ${uom} (${packages})`,
    stockLabel: 'LOT 재고',
    unitLegend: '입력 단위',
    /** 「봉지 (100 EA)」 */
    unitPackage: (unit: string, per: string, uom: string) => `${unit} (${per} ${uom})`,
    /** 확정 전 환산 「3봉지 = 300 EA」. */
    /** 환산 줄 — 시안 「⇄ 3봉지 = 300 EA」(G2 L20). */
    conversion: (packages: string, qty: string, uom: string) => `⇄ ${packages} = ${qty} ${uom}`,
    after: (stock: string) => `피킹하면 남는 재고 ${stock}`,
    log: (entered: string, stock: string) => `피킹 ${entered} → 남은 재고 ${stock}`,
    problem: {
      notInteger: (unit: string) => `${unit} 수는 정수로 입력해 주세요`,
      overPackages: (unit: string, count: string) => `남은 ${unit} ${count}을(를) 넘을 수 없습니다`,
      overPlanned: (limit: string) => `남은 요청 ${limit} 을(를) 넘을 수 없습니다`,
    },
    issuedLabel: '출고',
    issuedTotal: '합계',
    lotLeft: 'LOT 남은 재고',
  },
  outOfSequence: '선출 순서가 앞선 LOT 이 남아 있습니다. 피킹할 수는 있습니다.',
  pick: '피킹 기록',
  submit: '출고 확정',
  /** 모자란 만큼은 부족분으로 남는다. 대체 자재는 이 화면 밖이다. */
  partialNote: '요청보다 적게 피킹하면 부족분은 남습니다. 대체 자재는 이 화면에서 다루지 않습니다.',
  /*
   * 어느 값이 이 화면의 출고인지 계약이 아직 말하지 않는다. 목록의 첫 값을 조용히 쓰면 틀린
   * 값을 소리 없이 보내는 것과 같아, 사람이 고르게 하고 왜 고르는지를 적는다.
   */
  issueTypeLabel: '출고 유형',
  issueTypePlaceholder: '출고 유형을 선택해 주세요',
  /* 생산에 넣을 자재를 내보내는 자리다. 고객이 그 값을 지웠을 때만 고르게 한다. */
  issueTypeNote: '생산 투입 유형이 없어 담당자가 선택합니다.',
  issueTypeLoadFailed: '출고 유형을 불러오지 못했습니다',
  noIssueType: '선택할 수 있는 출고 유형이 없습니다. 관리자에게 문의해 주세요.',
  /* 담긴 것을 끝난 것으로 말하지 않는다. 거부를 조용히 넘기면 왜 안 집혔는지 알 수 없다. */
  pickOutcome: {
    sent: { title: '피킹을 기록했습니다', description: '' },
    queued: {
      title: '피킹을 전송 대기에 저장했습니다',
      description: '연결되면 보냅니다. 아직 보내지 않았습니다.',
    },
    rejected: {
      title: '피킹을 전송하지 못했습니다',
      description: '보냈지만 등록되지 않았습니다.',
    },
  },
  /* 단말 보관소가 차면 담기 자체가 실패한다. 조용히 넘기면 적은 것이 어디에도 없다. */
  saveFailed: '이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도해 주세요.',
  /* 서버는 출고 뒤에도 집은 양을 그대로 내려준다. 남은 것이 없다는 말을 화면이 대신 한다. */
  /** 계획까지 다 집어 내보낸 경우. **지시가 끝났다**는 뜻이다. */
  allIssued: '이 지시에서 내보낼 것이 남아 있지 않습니다.',
  /*
   * ⛔ 부분 출고 뒤에는 「끝났다」고 말하지 않는다 — 계획에 남은 수량이 있는데 끝났다고
   * 읽히면 작업자가 그대로 나간다(omf-all-around#49). 사실은 「집어 둔 것을 다 내보냈다」이고,
   * 다음에 할 일을 함께 적는다(공유계약 G-3).
   *
   * 남은 것은 **라인 건수**로 센다 — 라인마다 단위가 달라 수량 합계는 뜻이 서지 않는다.
   */
  allPickedIssued: (unpickedLines: number): string =>
    `피킹한 수량은 모두 출고했습니다. 아직 피킹이 필요한 라인이 ${String(unpickedLines)}건 남아 있습니다. 다시 피킹한 후 확정해 주세요.`,
  /* 담긴 출고는 서버가 아직 몰라 조회로 드러나지 않는다. 또 확정하면 재고가 두 번 깎인다. */
  issueQueued: '이 지시의 출고가 이미 전송 대기 중입니다. 연결되면 보냅니다.',
  /* 셸이 배경으로 보내다 거부당한 건은 화면이 스스로 본 적이 없다. 그래도 사유는 보여야 한다. */
  returned: {
    title: (count: string) => `이 지시에서 전송 실패한 건 ${count}`,
    description: '보냈지만 등록되지 않았습니다. 사유를 확인해 주세요. ',
  },
  noWorker: '사번을 먼저 확인해 주세요',
  sent: {
    title: '출고를 확정했습니다',
    issueNo: (goodsIssueNo: string): string => `출고번호 ${goodsIssueNo}`,
    /**
     * 부분 출고한 줄은 서버가 분할 LOT 으로 바꿔 냈다(008 · omf-all-around#289). 떼어 낸 봉지에 붙일 라벨은
     * POP(P-01-02)에서 찍는다 — 출고 QR 은 더 발행하지 않는다.
     */
    splitHead: (count: number): string =>
      `분할 LOT ${String(count)}개 — POP 에서 라벨을 출력해 주세요`,
    splitLegend: '원래 LOT → 분할 LOT',
  },
  queued: {
    title: '출고를 전송 대기에 저장했습니다',
    /*
     * 되돌릴 수 없는 실물 이동이라 담긴 것을 끝난 것으로 말하지 않는다. 서버가 거부하면
     * 물건은 이미 라인에 가 있고, 되돌리는 것은 화면이 아니라 사람이다.
     */
    description: '연결되면 보냅니다. 아직 확정이 아니라 보낸 뒤에 되돌아올 수 있습니다.',
    /** 분할 LOT 번호는 서버가 출고를 받을 때 정한다 — 대기 중에는 번호도 라벨도 없다(008). */
    split:
      '부분 출고한 라인은 전송된 뒤 분할 LOT 이 생깁니다. 전송된 뒤 POP 에서 분할 LOT 라벨을 출력해 주세요.',
  },
  rejected: {
    title: '출고를 전송하지 못했습니다',
    /** 실물이 이미 나갔을 수 있다. 그 사실을 감추지 않는다. */
    description:
      '물건이 이미 나갔다면 회수해야 합니다. 전송 실패한 기록에서 사유를 확인해 주세요. ',
    action: '전송 실패한 기록 보기',
  },
  another: '다음 지시',
} as const;
