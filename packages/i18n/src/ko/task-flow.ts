/**
 * 모바일 작업 화면이 함께 쓰는 틀의 문구 — 작업 헤더와 단계 표시.
 *
 * 화면마다 따로 적으면 같은 자리가 화면마다 다른 말이 된다.
 */
export const taskFlow = {
  header: {
    /** 작업 헤더의 접근명. 지금 무엇을 처리 중인지 묶는 자리다. */
    label: '처리 중인 작업',
    more: '자세히',
    less: '접기',
    /** 진행 표시. 「몇 개 중 몇 개를 했는가」 */
    progress: (done: number, total: number) => `${String(done)}/${String(total)} 완료`,
  },
  /**
   * 스캔 구역에 서는 한 낱말. 무엇을 쏘는지는 단계 제목이 말한다 - 구역에 지시 · 형식을 또 적으니
   * 어수선했다(사용자 지시 2026-10-21). 단말 스캐너 단추에 적힌 글자와 같다.
   */
  scanZone: 'SCAN',
  /** 단계 표시. 한 화면에 지시 하나가 서고, 지금 몇 번째인지 함께 보인다. */
  step: (index: number, total: number) => `단계 ${String(index)}/${String(total)}`,
  /**
   * 저장하지 않은 스캔 · 입력이 있는데 뒤로가기나 홈으로 나가려 할 때 한 번 묻는 창. 전에는 묻지 않고 비워,
   * LOT 을 여러 개 스캔한 사람이 뒤로가기 한 번에 처음부터 다시 스캔했다.
   */
  /**
   * 전송 대기 · 전송 실패 목록에서 그 기록이 무엇인지 알리는 한 줄에 쓴다. 대상이 여럿이면 첫 대상과
   * 나머지 건수만 적는다 - 이름만으로는 어느 LOT 의 기록인지 알 수 없어 다시 처리할 수 없었다.
   */
  record: {
    andMore: (first: string, rest: number) => `${first} 외 ${String(rest)}건`,
    count: (count: number) => `${String(count)}건`,
  },
  discard: {
    title: '작업 중인 내용을 지울까요?',
    body: '스캔하거나 입력한 내용이 저장되지 않습니다.',
    cancel: '취소',
    proceed: '지우기',
  },
} as const;
