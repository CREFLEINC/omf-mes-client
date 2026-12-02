/**
 * M-01-14 적치 기록 — 서버에 남은 적치를 「내 기록」 또는 「이 기기」로 영업일 하루씩 다시 본다.
 *
 * 적치 화면 아래에 쌓던 「적치됨」 목록은 화면을 나가면 사라졌다. 이 화면은 서버에 반영된 적치만
 * 보인다 - 전송 대기는 건수만, 전송하지 못한 것은 「전송 실패한 기록」에서 본다. 줄은 읽기 전용이다.
 */
export const putawayHistory = {
  title: '적치 기록',
  /** 탭 묶음의 이름(낭독기용). */
  tabsLabel: '조회 기준',
  tabs: {
    mine: '내 기록',
    terminal: '이 기기',
  },
  /** 일요일부터. 날짜 옆 괄호에 선다. */
  weekdays: ['일', '월', '화', '수', '목', '금', '토'],
  /** 날짜 줄 — 「12월 2일 (화) 오늘」(시안 A · 사용자 결정 2026-12-02). `date` 는 `YYYY-MM-DD`. */
  dateLabel: (date: string, weekday: string, today: boolean) =>
    `${String(Number(date.slice(5, 7)))}월 ${String(Number(date.slice(8, 10)))}일 (${weekday})${today ? ' 오늘' : ''}`,
  prevDay: '이전 날',
  nextDay: '다음 날',
  /** 표 위 제목 — 그 날 적치 건수(불러온 목록이 있을 때만). */
  count: (count: number) => `적치 ${String(count)}건`,
  listLabel: '적치 기록 목록',
  /**
   * 한 줄 표(시안 A · 사용자 결정 2026-12-02) — No · 시각 · 품목코드 · 위치 · 수량. 품목명 · LOT · 경로 · 방식 · 전표 번호 ·
   * 작업자는 줄을 누르면 올라오는 시트에서 본다.
   */
  /** 위치 칸 — 서버가 만든 자리는 코드 대신 역할 이름. */
  systemPlace: { PUTAWAY_STAGING: '적치 대기', WAREHOUSE_WHOLE: '창고 전체' },
  columns: { no: 'No', time: '시각', item: '품목', location: '위치', qty: '수량' },
  open: (itemCode: string, locationCode: string) => `${itemCode} ${locationCode} 적치 기록 보기`,
  sheet: {
    title: '적치 기록',
    itemCode: '품목코드',
    itemName: '품목명',
    lot: '자재 LOT',
    location: '위치',
    qty: '수량',
    mode: '적치 방식',
    status: '상태',
    documentNo: '전표 번호',
    time: '시각',
    worker: '작업자',
  },
  loading: '적치 기록을 불러오는 중입니다',
  loadFailed: '적치 기록을 불러오지 못했습니다. 연결 상태를 확인해 주세요.',
  more: (loaded: number, total: number) => `더 보기 (${String(loaded)} / ${String(total)})`,
  empty: {
    title: '이 날 적치한 기록이 없습니다',
  },
  /** 서버에 아직 없는 적치 — 목록에 넣지 않고 건수와 입구만. */
  queued: {
    title: (count: number) => `전송 대기 ${String(count)}건은 전송되면 이 목록에 나타납니다`,
    action: '전송 대기 보기',
  },
  offline: {
    title: '연결이 끊겼습니다',
    loadedAt: (time: string) => `${time} 에 불러온 목록입니다. 연결되면 새로 불러옵니다.`,
    none: '연결되면 불러옵니다.',
  },
  /** 적치 방식. 지시 적치는 지시가 어디서 생겼는지를 괄호로. */
  mode: {
    DESIGNATED: '지정 위치',
    UNDESIGNATED: '미지정 위치',
    TEMPORARY: '임시 적치',
    TASK: (source: string) => `지시 적치(${source})`,
    TASK_TEMPORARY: (source: string) => `지시 임시 완료(${source})`,
  },
  source: {
    PURCHASE: '구매',
    PRODUCT: '제품',
    REPLENISHMENT: '보충',
    MATERIAL_RETURN: '반납',
  },
  defective: '불량',
  cancelled: '입고 취소됨',
  cancelRequested: '취소 요청 중',
  /** 아래 단추 — 적치 화면 이름을 받아 「…로」. */
  back: (screen: string) => `${screen}로`,
} as const;
