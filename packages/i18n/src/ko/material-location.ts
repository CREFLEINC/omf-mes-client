export const materialLocation = {
  title: '자재 위치 확인',
  scan: {
    label: '자재 LOT 라벨 스캔',
    placeholder: '자재 LOT 라벨을 스캔해 주세요',
    manualEntry: '직접 입력',
    manualSubmit: '입력',
  },
  head: {
    item: '품목',
    itemName: '품목명',
    lotNo: 'LOT No.',
  },
  lot: {
    noLot: '(LOT 관계없음)',
  },
  location: {
    title: '위치',
    total: (count: number): string => `${String(count)}곳`,
    depleted: '소진',
    emptyTitle: '재고가 있는 위치가 없습니다',
    emptyDescription: '등록된 LOT이지만 지금 재고가 있는 위치가 없습니다.',
  },
  quantity: {
    onHand: '보유',
    available: '가용',
    reserved: '예약',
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
