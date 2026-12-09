/**
 * M-01-04 자재 위치 확인. 모바일 조회 전용이라 쓰기 어휘가 하나도 없다.
 *
 * (LOT 무관)은 빈 값이 아니라 확정된 뜻이다. 대시나 알 수 없음으로 두면 자료가
 * 빠졌다는 뜻이 되어 정반대로 읽힌다.
 *
 * 소진은 행을 감추는 대신 보유 칸에 적는다. 수량 0 인 위치도 재고가 지나간 곳이라
 * 감추면 작업자가 그 위치를 찾아보지 않는다.
 */
export const materialLocation = {
  title: '자재 위치 확인',
  scan: {
    label: '자재 LOT 라벨 스캔',
    placeholder: '자재 LOT 라벨을 스캔해 주세요',
    /* 스캔 칸은 스캐너 전용이라 손 입력을 여기서 받는다. */
    manualEntry: '직접 입력',
    manualSubmit: '입력',
  },
  /** 스캔한 자재 — 품목 코드가 제목, 품목명과 LOT 번호가 그 아래. 이름은 낭독기에 준다. */
  head: {
    item: '품목',
    itemName: '품목명',
    lotNo: 'LOT No.',
  },
  lot: {
    /** 잔액이 LOT 단위로 나뉘지 않는다는 뜻이다. 없다는 뜻이 아니다. */
    noLot: '(LOT 관계없음)',
  },
  location: {
    title: '위치',
    /** 한 LOT이 여러 위치에 나뉘어 있을 때 첫 줄만 보면 나머지를 못 찾는다. 제목 옆에 몇 곳인지 적는다. */
    total: (count: number): string => `${String(count)}곳`,
    /** 보유 칸에 수량 대신 적는다. 0 인 위치도 재고가 지나간 곳이라 감추지 않는다. */
    depleted: '소진',
    emptyTitle: '재고가 있는 위치가 없습니다',
    emptyDescription: '등록된 LOT이지만 지금 재고가 있는 위치가 없습니다.',
  },
  quantity: {
    onHand: '보유',
    available: '가용',
    reserved: '예약',
    /** 마이너스 재고가 정상인 품목이 있다. 오류가 아니라 확인이 필요한 값이다. */
    negativeNotice: '보유 수량이 음수입니다',
  },
  hold: {
    title: '보류 중',
    checking: '보류 여부를 확인하는 중입니다',
    unconfirmed: '보류 여부를 확인하지 못했습니다',
    unconfirmedDescription: '묶여 있을 수 있으니 연결된 뒤에 확인하고 옮겨 주세요.',
    /** 연결이 아닌 이유로 확인하지 못했을 때 그 이유 뒤에 붙인다. 주의는 이유와 상관없다. */
    unconfirmedCaution: '묶여 있을 수 있으니 확인한 뒤에 옮겨 주세요.',
    wholeLot: '전량 보류',
    quantity: (amount: string): string => `${amount} 보류`,
    releaseCondition: (condition: string): string => `해제 조건: ${condition}`,
  },
  loading: '조회 중입니다',
  /**
   * 읽은 값을 함께 보인다. 스캐너 설정에 따라 구분자 `|` 가 다른 글자로 들어오는데, 읽은 값이 없으면 잘못 읽은
   * 것인지 등록이 안 된 것인지 가릴 수 없다. 번호 형식으로 미리 막지는 않는다 — 분할 LOT(…-S1)처럼 형식이 다른
   * 번호도 등록되어 있으면 찾아야 한다.
   */
  notFound: (lotNo: string) => `등록되지 않은 LOT입니다. 읽은 번호: ${lotNo}`,
  loadFailed: {
    title: '조회하지 못했습니다',
    retry: '다시 시도',
  },
  offline: {
    title: '오프라인이라 조회할 수 없습니다',
    description: '저장해 둔 자료가 없습니다. 연결되면 다시 시도해 주세요.',
    retry: '다시 시도',
  },
} as const;
