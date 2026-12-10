/**
 * 위치 이동 — 이 PDA 에 지정된 창고 안에서 자재 LOT 의 위치를 바꾼다.
 *
 * 재고 이동의 「보내기」 탭에 섞여 있던 것을 홈 메뉴 하나로 떼어 냈다(사용자 결정 2026-12-10, 개선안 A). 받는 쪽이 따로
 * 없어 반출과 도착으로 나뉘지 않고 한 번에 끝난다. 다른 창고로 옮기는 일은 재고 이동이 맡는다.
 */
export const locationMove = {
  title: '위치 이동',
  /** 스캔 칸 하나가 자재 LOT 라벨과 도착 위치 라벨을 함께 받는다. 어느 쪽을 먼저 스캔해도 된다. */
  scan: {
    label: '자재 LOT 또는 위치 라벨 스캔',
    prompt: '자재 LOT 또는 도착 위치 라벨을 스캔해 주세요',
    manualLabel: '직접 입력',
    manualSubmit: '입력',
    checking: '라벨을 확인하는 중입니다',
    unknown: '등록되지 않은 라벨입니다',
    close: '알림 닫기',
  },
  place: {
    label: '도착 위치',
    empty: '위치 라벨을 스캔해 주세요',
    /** 위치 라벨을 읽은 결과 알림. */
    picked: (place: string) => `${place} 위치가 도착 위치로 선택되었습니다`,
    loadFailed: '위치를 확인하지 못했습니다. 연결을 확인해 주세요.',
  },
  /** 담은 자재 표 — No · 품목 · 현재 위치 · 수량. 현재 위치로 어디서 빼는지 대조한다. */
  tally: {
    title: '이동 목록',
    empty: '옮길 자재 LOT 을 스캔해 주세요',
    from: '현재 위치',
    qtyLabel: (name: string) => `${name} 이동 수량`,
  },
  /** 담은 결과 알림. 자재 LOT 번호는 적지 않는다. */
  added: (itemCode: string, qty: string) => `${itemCode} ${qty} 이동 목록에 추가했습니다`,
  submit: (count: number) => (count === 0 ? '위치 이동' : `위치 이동 (${String(count)}건)`),
  sheet: {
    title: '이동 LOT',
    qty: '이동 수량',
  },
  problem: {
    /** 이 PDA 의 창고가 아닌 창고의 위치 — 다른 창고로 옮기는 일은 재고 이동이 맡는다. */
    otherWarehouse: '이 창고의 위치가 아닙니다',
    otherWarehouseWhy: '다른 창고로는 재고 이동에서 보내 주세요.',
    /** 하위 위치가 있는 위치(구역 등)와 적치 대기 위치에는 재고를 둘 수 없다. */
    notStockable: '자재를 둘 수 없는 위치입니다',
    notStockableWhy: '자재를 두는 위치의 라벨을 스캔해 주세요.',
    /** 스캔한 위치에 목록의 자재가 이미 있다 — 도착 위치로 받지 않는다. */
    samePlace: (no: number) => `이미 이 위치에 있는 자재입니다 (No ${String(no)})`,
    /** 도착 위치를 정한 뒤 스캔한 자재가 이미 그 위치에 있다 — 목록에 넣지 않는다. */
    alreadyThere: '이미 도착 위치에 있는 자재입니다',
    /** 자재가 이 PDA 의 창고가 아닌 창고에 있다(사용자 결정 2026-12-09). */
    notMyWarehouse: '이 창고의 자재가 아닙니다',
    notMyWarehouseWhy: '위치 이동은 이 기기에 지정된 창고 안에서만 할 수 있습니다.',
    /** 이 PDA 에 창고가 지정되어 있지 않다 — 관리웹 단말 관리에서 창고를 지정해야 옮길 수 있다. */
    noWarehouse: '이 기기에는 창고가 지정되어 있지 않습니다',
    noWarehouseWhy: '위치 이동은 창고가 지정된 기기에서만 할 수 있습니다. 관리자에게 알려 주세요.',
    /** 이 PDA 의 창고를 아직 읽지 못했다. */
    unknownWarehouse: '이 기기의 창고를 확인하지 못했습니다',
    unknownWarehouseWhy: '잠시 뒤 다시 시도해 주세요.',
    /** 반출만 되고 아직 도착하지 않은 LOT — 재고 이동의 받기에서 끝내야 위치가 생긴다. */
    inTransitWhy: '재고 이동의 받기에서 도착 처리한 뒤 옮겨 주세요.',
  },
  held: {
    title: '이동을 전송 대기에 저장했습니다',
    description: '연결되면 전송됩니다.',
  },
};
