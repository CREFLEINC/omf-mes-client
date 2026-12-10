/**
 * ERP 새로고침 — ERP 에서 내려온 목록(입고 관리 발주 · 작업계획 · 출하작업지시 생성)의 목록 제목 줄 단추.
 *
 * 누르면 그 자료의 ERP 받기를 다음 주기를 기다리지 않고 한 번 돌리고(「ERP 연동 현황·이력 > ERP 수신」의 「지금 읽기」와 같은 요청),
 * 다 받으면 목록을 다시 불러온다. 결과는 알림 한 줄로 알린다.
 */
export const erpRefresh = {
  button: 'ERP 새로고침',
  /** 받기를 기다리는 동안 단추 글자. */
  busy: 'ERP 확인 중',
  /** 알림 문장에 넣는 자료 이름. 그 화면 목록이 부르는 이름과 같다(구매발주 목록 · ERP W/O 번호 · ERP S/O 목록). */
  targets: {
    purchaseOrder: '구매발주',
    productionOrder: 'ERP W/O',
    salesOrder: 'ERP S/O',
  },
  done: {
    applied: (name: string, count: number): string =>
      `${name} ${count.toLocaleString()}건을 반영했습니다.`,
    none: (name: string): string => `${name} 변경 사항이 없습니다.`,
    withFailures: (name: string, applied: number, failed: number): string =>
      `${name} ${applied.toLocaleString()}건을 반영했고 ${failed.toLocaleString()}건은 반영하지 못했습니다.`,
    failed: (name: string): string => `${name} 받기에 실패했습니다. 잠시 후 다시 시도해 주세요.`,
    /** 기다리는 시간을 넘겼다. 목록은 그때까지 받은 것으로 다시 불러왔다. */
    slow: (name: string): string =>
      `${name} 받기가 아직 끝나지 않았습니다. 잠시 후 다시 새로고침해 주세요.`,
    /** 받기 결과를 알 수 없이 끝났다(서버가 결과를 적지 못한 경우). 목록은 다시 불러왔다. */
    reloaded: '목록을 다시 불러왔습니다.',
  },
  /** 받기를 걸지 못했다. 세 경우 모두 목록은 다시 불러온다. */
  requestFailed: {
    forbidden: 'ERP 새로고침 권한이 없어 목록만 다시 불러왔습니다.',
    disabled: 'ERP 연동이 꺼져 있어 목록만 다시 불러왔습니다.',
    other: 'ERP에 요청하지 못해 목록만 다시 불러왔습니다.',
  },
} as const;
