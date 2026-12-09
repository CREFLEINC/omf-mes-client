/**
 * M-01-10 재고이동·불량 반출 — 창고에서 창고로 물건을 옮긴다.
 *
 * 반출과 도착 사이에 시간이 있다. 그 사이에 그만두거나 앱이 꺼지면 반쪽만 저장된 이동이
 * 남는데, 데이터베이스가 그것을 막지 않는다 - 화면이 되살려 보여야 한다.
 *
 * 같은 창고 안의 위치 이동도 여기서 한다 - 도착 창고로 자재가 있는 창고를 선택하고 도착 위치 라벨을 스캔한다.
 * 이 PDA 에 지정된 창고 안에서만 된다(사용자 결정 2026-12-09).
 * 파렛트 단위는 없다 - 단위 정책 값 목록이 아직 확정 전이다.
 */
export const stockTransfer = {
  title: '재고 이동',
  /** 전송 실패한 기록 목록에서 이 기록이 무엇인지 알리는 이름. */
  record: {
    shipped: '재고 이동 반출',
    arrived: '재고 이동 도착',
    moved: '재고 위치 이동',
  },
  /** 반출과 도착 사이에 남은 것. 진입에서 먼저 보이지 않으면 같은 물건을 또 반출한다. */
  unfinished: {
    legend: '도착이 남은 이동',
    loading: '도착이 남은 이동을 찾는 중입니다',
    loadFailed: '도착이 남은 이동을 확인하지 못했습니다. 연결을 확인하세요.',
    none: '도착이 남은 이동이 없습니다',
    item: (no: string, count: number) => `${no} (${String(count)}건)`,
    resume: '이어서 하기',
    /** 다른 단말이 반출한 것은 오프라인에서 오지 않는다. 없다고 단정하면 안 된다. */
    offline: '연결이 없어 다른 기기에서 반출한 이동은 보이지 않습니다.',
  },
  /**
   * 보내기 · 받기 탭(사용자 결정 2026-12-02, 시안 A). 받기 탭 이름표에 남은 건수는 적지 않는다. 스캔 칸은 탭 위 하나 —
   * 자재 LOT 라벨을 반출 목록에 담는다. 도착 위치는 받는 쪽이 정한다(QC 2026-12-09).
   */
  tabs: { label: '재고 이동', send: '보내기', receive: '받기' },
  scan: {
    label: '자재 LOT 라벨 스캔',
    prompt: '반출할 자재 LOT 라벨을 스캔하세요',
    manualLabel: '직접 입력',
    manualSubmit: '넣기',
    checking: '라벨을 확인하는 중입니다',
    /** 자재 LOT 이 아닌 값. 본문은 읽은 값. */
    unknown: '등록되지 않은 라벨입니다',
    close: '알림 닫기',
  },
  type: {
    legend: '이동 유형',
    normal: '일반 이동',
    defect: '불량 반출',
  },
  from: {
    /*
     * 번호를 붙이지 않는다. 화면은 도착을 먼저 세우고 그 아래에서 LOT 을 여러 번 스캔하는데,
     * 반출을 ①로 매기면 화면에 보이는 차례와 어긋나 어느 쪽을 먼저 하라는 말인지 갈린다.
     */
    legend: '반출 스캔',
    scanLabel: '반출 LOT 스캔',
    scanPlaceholder: 'LOT QR을 스캔하세요',
    manualLabel: '직접 입력',
    manualSubmit: '넣기',
    loading: 'LOT을 불러오는 중입니다',
    notFound: (code: string) => `${code} LOT을 찾지 못했습니다`,
    loadFailed: '자재 LOT을 확인하지 못했습니다. 연결 상태를 확인해 주세요.',
    already: '이미 추가한 LOT입니다',
    /** 재고가 없는 LOT을 옮기면 반출 수량이 재고를 넘어 서버가 되돌린다. */
    noStock: '옮길 재고가 없는 자재입니다',
    /** 반출만 되고 아직 도착하지 않은 LOT — 또 내면 앞 이동의 도착이 뺄 재고를 잃는다. */
    inTransit: '아직 도착하지 않은 자재입니다',
    inTransitWhy: '[받기]에서 도착 처리한 뒤 옮기세요.',
    /*
     * 재고가 없는 것과 사업장을 못 정한 것을 가른다. 앞의 것은 셈이 틀린 것이고 뒤의 것은
     * 창고 마스터가 덜 선 것이라, 현장이 할 일이 서로 다르다.
     */
    unknownBusinessUnit: '이 위치의 사업장을 확인할 수 없습니다',
    unknownBusinessUnitWhy:
      '재고는 있지만 창고 정보가 부족해 옮길 수 없습니다. 관리자에게 알려 주세요.',
    /** 이동 헤더는 출발 창고를 하나만 받는다. 섞으면 없는 자리에서 빼는 것이 된다. */
    mixedWarehouse: '서로 다른 창고의 자재는 한 번에 옮길 수 없습니다',
    /* 대리키를 보이면 실물 라벨과 대조할 수 없다. 라벨에는 품목 코드와 LOT 번호가 찍혀 있다. */
    name: (item: string, lotNo: string) => (item === '' ? lotNo : `${item} · ${lotNo}`),
    onHand: (qty: string, unit: string) => `재고 ${[qty, unit].join(' ').trim()}`,
    /* 여러 LOT 을 차례로 적는다. 숫자판을 닫았다 다시 열지 않고 옆으로 옮긴다. */
    previousLine: '앞 라인',
    nextLine: '다음 라인',
    qtyLabel: (name: string) => `${name} 반출 수량`,
    remove: '빼기',
    problem: {
      notNumber: '수량을 숫자로 적으세요',
      notPositive: '수량은 0보다 커야 합니다',
      overStock: (limit: string) => `재고 ${limit} 을(를) 넘을 수 없습니다`,
    },
  },
  /** 결정 14 — 보류는 막지 않고 알린다. 막으면 현장이 물건을 못 옮긴다. */
  hold: {
    title: (count: number) => `보류 중인 자재가 ${String(count)}건 있습니다`,
    description: '옮길 수는 있습니다. 보류는 품질 담당이 해제합니다.',
  },
  to: {
    /*
     * 보낼 때는 도착 창고만 고른다 — 자재창고와 생산창고는 부서가 달라 보내는 쪽이 받는 쪽의 위치를 모른다(QC 2026-12-09).
     * 위치는 받는 쪽이 도착할 때 찍는다.
     */
    warehouseLabel: '도착 창고',
    warehousePlaceholder: '창고를 고르세요',
    warehouseLoadFailed: '창고 목록을 불러오지 못했습니다. 연결을 확인하세요.',
    arrivedScanLabel: '도착 위치 스캔',
    scanPlaceholder: '위치 QR을 스캔하세요',
    manualLabel: '직접 입력',
    manualSubmit: '넣기',
    loading: '위치를 불러오는 중입니다',
    loadFailed: '도착 창고의 위치를 불러오지 못했습니다. 연결을 확인하세요.',
    /** 어느 창고에도 없는 코드 — 위치 코드는 모든 창고를 통틀어 찾는다(사용자 지적 2026-12-02). */
    notFound: (code: string) => `${code} 위치는 등록되어 있지 않습니다`,
    /** 이어서 하기(도착) — 이동의 도착 창고가 아닌 창고의 위치를 스캔했다. */
    otherWarehouse: (warehouse: string) => `${warehouse}의 위치가 아닙니다`,
    /** 위치를 나눈 창고는 스캔한 위치 코드, 나누지 않은 창고는 「창고 전체」. */
    picked: (place: string) => `도착 위치 ${place}`,
  },
  /**
   * 같은 창고 안 위치 이동 — 도착 창고로 자재가 있는 창고를 선택하면 스캔 칸이 위치 라벨도 받는다. 받는 쪽이 따로 없어
   * 반출과 도착으로 나뉘지 않고 한 번에 끝난다.
   */
  move: {
    scanPrompt: '자재 LOT 또는 도착 위치 라벨을 스캔해 주세요',
    placeLabel: '도착 위치',
    placeEmpty: '위치 라벨을 스캔해 주세요',
    /** 위치 라벨을 읽은 결과 알림. */
    picked: (place: string) => `${place} 위치가 도착 위치로 선택되었습니다`,
    submit: (count: number) => (count === 0 ? '위치 이동' : `위치 이동 (${String(count)}건)`),
    /** 자재가 있는 창고가 아닌 창고의 위치 — 다른 창고로 보낼 때는 위치를 받는 쪽이 정한다(QC 2026-12-09). */
    otherWarehouse: '다른 창고의 위치입니다',
    otherWarehouseWhy: '다른 창고로 보낼 때는 도착 창고만 선택해 주세요.',
    /** 하위 위치가 있는 위치(구역 등)와 적치 대기 위치에는 재고를 둘 수 없다. */
    notStockable: '자재를 둘 수 없는 위치입니다',
    notStockableWhy: '자재를 두는 위치의 라벨을 스캔해 주세요.',
    /** 스캔한 위치에 목록의 자재가 이미 있다 — 도착 위치로 받지 않는다. */
    samePlace: (no: number) => `이미 이 위치에 있는 자재입니다 (No ${String(no)})`,
    /** 도착 위치를 정한 뒤 스캔한 자재가 이미 그 위치에 있다 — 목록에 넣지 않는다. */
    alreadyThere: '이미 도착 위치에 있는 자재입니다',
    unknownStatus: (no: number) => `재고 상태를 확인할 수 없는 자재입니다 (No ${String(no)})`,
    /** 위치 이동은 이 PDA 에 지정된 창고 안에서만 한다(사용자 결정 2026-12-09). 창고가 지정되지 않은 PDA 도 여기 든다. */
    notMyWarehouse: '다른 창고의 자재는 위치를 옮길 수 없습니다',
    notMyWarehouseWhy: '위치 이동은 이 기기에 지정된 창고 안에서만 할 수 있습니다.',
    /** 이 PDA 에 창고가 지정되어 있지 않다 — 관리웹 단말 관리에서 창고를 지정해야 옮길 수 있다. */
    noWarehouse: '이 기기에는 창고가 지정되어 있지 않습니다',
    noWarehouseWhy: '위치 이동은 창고가 지정된 기기에서만 할 수 있습니다. 관리자에게 알려 주세요.',
    /** 이 PDA 의 창고를 아직 읽지 못했다. */
    unknownWarehouse: '이 기기의 창고를 확인하지 못했습니다',
    unknownWarehouseWhy: '잠시 뒤 다시 시도해 주세요.',
    heldDescription: '연결되면 전송됩니다.',
  },
  /** 바닥 단추 — 담은 자재 수를 함께(시안 A 「반출 (3건)」). */
  submitShip: (count: number) => (count === 0 ? '반출' : `반출 (${String(count)}건)`),
  submitArrive: '이동 완료',
  noWorker: '사번을 먼저 확인하세요',
  noLine: '반출할 LOT을 스캔하고 수량을 적으세요',
  /** 단말 보관소가 거절한 경우. 적은 것이 어디에도 없으므로 기록되지 않았다고 말한다. */
  saveFailed: {
    title: '이동을 저장하지 못했습니다',
    description: '기록되지 않았습니다. 다시 시도하세요.',
  },
  shipped: {
    title: '반출했습니다',
  },
  sent: {
    title: '이동을 마쳤습니다',
  },
  held: {
    title: '이동을 전송 대기에 넣었습니다',
    description: '연결되면 보냅니다. 반출과 도착은 순서대로 나갑니다.',
  },
  rejected: {
    title: '이동을 전송하지 못했습니다',
    description: '전송 실패한 기록에서 사유를 확인하세요. ',
    action: '전송 실패한 기록 보기',
  },
  another: '다음 이동',
  /**
   * 방금 찍은 결과 칸(사용자 지시 2026-11-20, 입하 등록 시안 A 를 재고 이동에도) — 담음 초록 · 이미 담음 회색(몇 번
   * 줄인지) · 담지 않음 빨강. 거절 까닭은 `from` 의 문구를 그대로 쓴다.
   */
  result: {
    /** 담은 결과 알림(문장 · ✕ 닫기, 사용자 지시 2026-12-02). 자재 LOT 번호는 적지 않는다. */
    added: (itemCode: string, qty: string) => `${itemCode} ${qty} 반출 목록에 담았습니다`,
    duplicate: (no: number) => `이미 담은 자재입니다 (No ${String(no)})`,
  },
  /** 담은 자재 표 — No · 품목 · 수량, 한 줄(시안 A). 수량은 재고 전량으로 채워 둔다(사용자 결정 2026-11-20). */
  tally: {
    title: '담은 자재',
    total: (count: number) => `${String(count)}건`,
    columns: { no: 'No', item: '품목', qty: '수량' },
    open: (itemCode: string, lotNo: string) => `${itemCode} ${lotNo} 열기`,
  },
  /** 반출 LOT 시트 — 이름표 칸과 [목록에서 빼기]. */
  sheet: {
    title: '반출 LOT',
    fields: {
      itemCode: '품목코드',
      itemName: '품목명',
      lot: 'LOT',
      from: '출발',
      onHand: '재고',
      qty: '반출 수량',
    },
    remove: '목록에서 빼기',
  },
  /** 보낼 곳을 정하면 맨 위 한 줄로 접는다. */
  destination: {
    change: '바꾸기',
  },
  /**
   * 도착(이어서 하기) — 무엇을 옮기는 중인지 보이고 놓은 자리만 찍는다(사용자 지시 2026-11-20, 반출 화면과 같은 모양).
   * LOT 을 하나씩 다시 찍지는 않는다 — 계약상 도착은 위치 하나와 반출한 라인 전체다.
   */
  arrive: {
    route: (from: string, to: string) => `${from} → ${to}`,
    lots: '도착할 LOT',
  },
  /** 바닥 바 — 담은 LOT 수와 합계. */
  summary: {
    count: (count: number) => `${String(count)}개`,
  },
} as const;
