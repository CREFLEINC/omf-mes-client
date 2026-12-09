/**
 * M-01-09 생산창고 입고 — 출고된 것을 현장에서 받아 적는다.
 *
 * 수령 전표는 출고 전표 하나에 하나다. 같은 출고를 두 번 받으면 뒤엣것이 되돌아온다.
 *
 * 호퍼 잔량 실측은 이 화면에 두지 않는다(사용자 지시 2026-12-02) — 생산 현장에서는 PDA 를 쓰지 않고, 수령과
 * 상관없는 재고 조정이라 여기 있을 까닭이 없었다.
 */
export const shopfloorReceipt = {
  title: '생산창고 입고',
  /*
   * 값만 세우면 34자리 숫자가 무엇인지 알 수 없다. 수량·차이와 같은 꼴로 무엇을 보고 있는지
   * 먼저 말한다. 라인 수령과 호퍼 잔량이 함께 쓴다.
   */
  itemLabel: '품목',
  lotLabel: 'LOT',
  /*
   * 통신이 끊기면 출고와 입고가 한 단말로 합쳐진다(결정 17 시나리오 2). 말하지 않으면
   * 작업자는 평소처럼 다른 단말을 기다린다.
   */
  degraded: {
    title: '오프라인입니다',
    description: '출고분도 이 기기에서 처리합니다. 연결되면 한꺼번에 보냅니다.',
  },
  /** 전송 실패한 기록 목록에서 이 기록이 무엇인지 알리는 이름. */
  record: {
    received: '생산창고 입고',
    hopper: '호퍼 잔량 실측',
  },
  issue: {
    workOrder: (no: string) => `작업지시 ${no}`,
    workOrderReceipt: '작업지시 자재 수령',
    /*
     * 008(omf-all-around#289) — 출고 QR 은 더 발행하지 않는다. 부분 출고분은 분할 LOT 라벨, 전량 출고분은 원래
     * 자재 LOT 라벨을 읽어 그 LOT 의 입고 안 된 출고를 연다. 이미 붙은 출고 QR · 손으로 친 출고번호도 받는다.
     */
    scanLabel: '자재 LOT 라벨 또는 출고번호',
    scanPlaceholder: '자재 LOT 라벨을 스캔해 주세요',
    manualLabel: '직접 입력',
    manualSubmit: '입력',
    loading: '출고 전표를 불러오는 중입니다',
    notFound: (code: string) => `${code} 에 맞는 자재 LOT 도 출고 전표도 찾지 못했습니다`,
    /** 부분 출고로 생긴 분할 LOT 줄 — 어디서 떼어 냈는지. */
    splitFrom: (lotNo: string) => `원래 LOT ${lotNo}에서 분할`,
    /** LOT 은 있으나 받을 출고가 없다(이미 받았거나 출고 전). 원래 상자 라벨을 댄 경우가 흔하다. */
    noneTitle: '이 LOT 으로 받을 출고가 없습니다',
    noneDescription: '이미 받았거나 아직 출고 전인 자재입니다.',
    /** 같은 LOT 의 입고 안 된 출고가 여럿 — 화면이 고르지 않고 사람이 고른다(오래된 순). */
    pick: {
      title: (count: number) => `이 LOT 으로 받을 출고가 ${String(count)}건입니다`,
      description: '받을 출고 전표를 선택해 주세요. 오래된 순입니다.',
      issuedAt: (at: string) => `출고 ${at}`,
      lotQty: (qty: string) => `이 LOT ${qty}`,
      lines: (count: number) => `${String(count)}라인`,
      oldest: '가장 오래됨',
      cancel: '다시 스캔',
    },
    /** 세 번을 물어 도착 위치와 작업지시를 얻는다. 하나라도 끊기면 전표를 열 수 없다. */
    loadFailed: '출고 전표를 열지 못했습니다. 연결을 확인해 주세요.',
    /*
     * QR 을 잘못 댄 사람이 알아야 할 것은 무엇을 잘못 댔고 어떻게 하면 되는지다. 계약의
     * 출고 원천 셋 중 생산 투입만 이 화면의 몫이고 나머지 둘은 반품과 폐기다. 앞서 이 자리에
     * 조회 권한 문구가 떠서 사람을 단말 설정으로 보냈다.
     */
    notForShopfloor: '생산창고 입고 대상이 아닌 출고 전표입니다',
    notForShopfloorWhy:
      '생산에 투입하려고 나간 출고만 여기서 받습니다. 반품이나 폐기로 나간 전표는 받지 않습니다. 전표 번호를 다시 확인해 주세요.',
    /** 어디로 들어온 것인가. 없으면 받은 자리가 전표에만 남는다. */
    destination: (code: string) => `도착 ${code}`,
    /** 004 — 수령 종류 칩. W/O 출고는 「생산 현장」, 창고 보충 요청에서 나간 출고는 「창고 보충」. */
    /** 004 — 창고 보충 도착 위치가 서버가 둔 자리일 때의 이름(코드 SYS-… 대신). */
    destinationStaging: '적치 대기',
    destinationWhole: '창고 전체',
    kindWorkOrder: '생산 현장',
    kindReplenishment: '창고 보충',
    /** 창고 보충이면 W/O 자리에 요청번호. */
    requestNo: (no: string) => `요청 ${no}`,
    /*
     * 끊긴 것과 서버가 없다고 답한 것을 가른다. 앞은 자리를 옮기면 풀리고 뒤는 옮겨도
     * 그대로다 - 뭉뚱그리면 될 일 없는 이동을 시킨다.
     */
    destinationOffline: '도착 위치를 확인할 수 없습니다. 연결을 확인해 주세요.',
    destinationUnknown:
      '도착 위치를 확인하지 못했습니다. 연결 문제가 아니니 담당자에게 알려 주세요.',
    empty: '이 출고 전표에는 라인이 없습니다',
  },
  /** 수령 전표는 출고 전표와 1:1 이다. 막지 않으면 같은 물건을 두 번 받은 것이 된다. */
  already: {
    title: '이미 입고된 출고 전표입니다',
    description: '한 출고 전표는 한 번만 받습니다. 다시 받을 수 없습니다.',
  },
  /** 안 밝히면 확인된 줄 알고 이미 받은 전표를 또 받는다. 되돌아와도 이미 늦다. */
  unverified: {
    title: '이미 받은 전표인지 확인하지 못했습니다',
    description: '연결된 뒤에 다시 확인해 주세요. 이미 받은 전표면 입고 전송이 실패합니다.',
    /** 연결이 아닌 이유로 확인하지 못했을 때 그 이유 뒤에 붙인다. */
    caution: '이미 받은 전표면 입고 전송이 실패합니다.',
  },
  /** 큐에 담긴 것은 서버 응답에 없다. 세지 않으면 오프라인에서 두 번 받는다. */
  queued: {
    title: '이 출고 전표의 입고가 전송 대기 중입니다',
    description: '연결되면 보냅니다. 그때까지 다시 받지 않습니다.',
  },
  /**
   * B안 확인 표(사용자 결정 2026-12-02) — 전표를 연 뒤 라벨을 하나씩 스캔해 줄마다 확인한다. 줄을 누르면 수량을 고친다.
   * 확인(스캔)했거나 손으로 고친 줄이 모두 차야 [입고 확정]이 열린다.
   */
  check: {
    legend: '받을 자재 확인',
    progress: (done: number, total: number) => `확인 ${String(done)}/${String(total)}`,
    columns: { no: 'No', item: '품목', qty: '수량', check: '확인' },
    done: '확인함',
    pending: '확인 전',
    open: (item: string) => `${item} 수량 수정`,
    confirmed: (itemCode: string, qty: string) => `${itemCode} ${qty} 확인했습니다`,
    again: (itemCode: string) => `${itemCode} 이미 확인했습니다`,
    close: '알림 닫기',
  },
  lines: {
    legend: '라인 수령',
    /** 무엇의 수량인지 적는다. 「출고」만 세우면 수량인지 전표인지 갈리지 않는다. */
    issued: (qty: string) => `출고 수량 ${qty}`,
    /** 화면에 보이는 칸 이름. 무엇을 받는 줄인지는 바로 위에 품목과 LOT 으로 서 있다. */
    received: '수령 수량',
    /** 읽어 주는 이름. 줄이 여럿이라 이름만으로 어느 줄인지 갈려야 한다. */
    receivedLabel: (item: string) => `${item} 수령 수량`,
    /* 투입 라인을 차례로 적는다. 호퍼와는 다른 일이라 그쪽으로 넘어가지 않는다. */
    previousLine: '앞 라인',
    nextLine: '다음 라인',
    /* 대리키를 보이면 실물 라벨과 대조할 수 없다. 라벨에는 품목 코드와 LOT 번호가 찍혀 있다. */
    name: (item: string, lotNo: string) => (item === '' ? lotNo : `${item} · ${lotNo}`),
    /** 부호를 사람에게 묻지 않는다. 모자란 것만 차이로 부른다. */
    short: (qty: string) => `차이 ${qty} 부족`,
    problem: {
      notNumber: '수량을 숫자로 입력해 주세요',
      negative: '수량은 0보다 작을 수 없습니다',
      /** 초과는 데이터베이스가 막는다. 화면이 통과시키면 확정이 서버에서 되돌아온다. */
      overIssued: (limit: string) => `출고 수량 ${limit} 보다 많이 받을 수 없습니다`,
    },
    /** 화면에 보이는 칸 이름. 어느 줄의 것인지는 바로 위에 품목과 LOT 으로 서 있다. */
    reason: '차이 사유',
    /** 읽어 주는 이름. 줄이 여럿이라 이름만으로 어느 줄인지 갈려야 한다. */
    reasonLabel: (item: string) => `${item} 차이 사유`,
    reasonPlaceholder: '사유를 선택해 주세요',
    /** 왜 모자란지를 아는 사람은 물건을 받은 그 자리에 있다. */
    reasonRequired: '모자란 품목은 사유를 선택해 주세요',
    /*
     * 막힌 사실만 말하면 물건을 손에 든 사람이 어디로 가야 하는지 모른 채 선다. 이 화면에는
     * 초과분을 담을 자리가 없어 출고 쪽을 고쳐야 풀린다. 설계 미결 1 이 새 화면을 만들지 않고
     * 기존 관리웹 화면 둘로 푼다고 정했다.
     */
    overIssuedTitle: '출고 수량보다 많이 받을 수 없습니다',
    overIssuedGuide:
      // ui-check-ignore: C-13 메뉴 이름 「물류 전표 조회·취소」 그대로
      '도착한 실물이 출고 수량보다 많으면 출고 전표를 먼저 정정해야 합니다. 관리웹 물류 전표 조회·취소에서 해당 전표의 취소를 요청하거나, 초과분은 추가 출고 요청으로 출고 전표를 새로 발행합니다.',
  },
  submit: '입고 확정',
  noWorker: '사번을 먼저 확인해 주세요',
  noLine: '받은 품목의 수량을 입력해 주세요',
  /** 단말 보관소가 거절한 경우. 적은 것이 어디에도 없으므로 기록되지 않았다고 말한다. */
  saveFailed: {
    title: '입고를 저장하지 못했습니다',
    description: '기록되지 않았습니다. 다시 시도해 주세요.',
  },
  sent: {
    title: '입고를 기록했습니다',
    /** 창고 보충을 구역 나눈 생산 창고로 받았다(모바일 적치로 이어진다). */
    putaway: (count: number) => `적치 지시 ${String(count)}건이 생겼습니다`,
  },
  held: {
    title: '입고를 전송 대기에 저장했습니다',
    description: '연결되면 보냅니다.',
  },
  rejected: {
    title: '입고를 전송하지 못했습니다',
    description: '전송 실패한 기록에서 사유를 확인해 주세요. ',
    action: '전송 실패한 기록 보기',
  },
  another: '다음 입고',
} as const;
