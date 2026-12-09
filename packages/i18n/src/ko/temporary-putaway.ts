/**
 * M-01-07 임시 위치 적재 — 제자리에 둘 수 없는 것을 임시로 두고 그 사실을 남긴다.
 *
 * 정상 적치와 상태가 갈려야 정위치로 옮길 대상을 골라낼 수 있다.
 *
 * 사유와 비고 중 하나는 있어야 한다. 둘 다 비면 왜 임시로 두었는지가 남지 않는다.
 */
export const temporaryPutaway = {
  title: '임시 위치 적재',
  /*
   * 이 화면은 닫히지 않는다 - 임시 상태를 만들고 끝나며 정위치로 옮기는 일이 남는다. 말하지
   * 않으면 작업자는 적치를 끝낸 것으로 안다.
   */
  banner: {
    title: '임시 적치입니다',
    description: '정위치로 옮기는 일이 남습니다. 이 화면에서는 하지 않습니다.',
  },
  /** 전송 실패한 기록 목록에서 이 기록이 무엇인지 알리는 이름. */
  record: '임시 적치',
  /** 지시는 앞 화면이 들고 온다. 이 화면이 따로 찾지 않는다. */
  noTask: {
    title: '적치 지시를 가지고 와 주세요',
    description: '적치 화면에서 지시를 선택한 뒤에 와 주세요.',
    action: '적치로 가기',
  },
  task: {
    legend: '대상 지시',
    qty: (qty: string) => `수량 ${qty}`,
    /*
     * 라벨과 눈으로 대조할 값이다. 지시 번호만으로는 무엇을 집는지 알 수 없다.
     *
     * 세 값에 각각 이름을 붙인다. 값만 늘어놓으면 어느 것이 품목이고 어느 것이 지시 번호인지
     * 형식을 아는 사람만 읽는다(배치 규범 9).
     */
    itemLabel: '품목',
    taskNoLabel: '지시 번호',
    qtyLabel: '수량',
    /** 어디가 막혀서 여기 왔는지가 대상 정보의 일부다. */
    origin: (code: string) => `원 지시 ${code}`,
    /** 보관 위치를 정하지 않은 품목. 정한 품목은 보관 위치 코드가 그대로 선다. */
    anywhere: '창고 내 아무 위치',
    /** 실제 적치 위치는 완료된 건에만 채워진다. 또 적으면 두 기록이 남는다. */
    already: '이미 임시 적치되었습니다',
    alreadyAt: (code: string) => `현재 위치 ${code}`,
    /** 담아 둔 채 아직 못 간 등록. 서버는 모르지만 이 단말은 안다. */
    queued: '이 지시의 임시 적치가 이미 전송 대기 중입니다',
    queuedWhy: '연결되면 보냅니다. 한 번 더 적으면 두 건이 됩니다.',
  },
  location: {
    legend: '임시 위치',
    scanLabel: '임시 위치 코드 스캔',
    scanPlaceholder: '위치 라벨을 스캔해 주세요',
    pickLabel: '목록에서 선택',
    pickPlaceholder: '위치를 선택해 주세요',
    loading: '위치를 불러오는 중입니다',
    loadFailed: '위치를 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '이 창고에 등록된 위치가 없습니다',
    notFound: (code: string) => `${code} 위치를 이 창고에서 찾지 못했습니다`,
    chosen: (code: string, name: string) => `${code} ${name}`,
    pickAction: '목록에서 선택',
    /** 위치가 정해진 뒤의 스캔 대기 줄. */
    standby: '다른 위치면 다시 스캔',
    manual: '직접 입력',
    manualSubmit: '입력한 위치로',
    /** 「임시 적치 등록」이 잠긴 이유(공유계약 G-1) — 자리가 아직 없다. */
    locked: '임시 위치를 스캔하거나 목록에서 선택하면 진행합니다',
  },
  reason: {
    legend: '적치 사유',
    label: '사유',
    loading: '사유를 불러오는 중입니다',
    loadFailed: '사유를 불러오지 못했습니다',
    /** 값이 없으면 고를 것이 없다. 비고로 적게 두고 그 사실을 말한다. */
    empty: '선택할 사유가 아직 없습니다. 비고에 입력해 주세요.',
    remarksLabel: '비고',
    /** 서버가 둘 다 비면 막는다. 무엇이 있어야 하는지를 먼저 말한다. */
    needsOne: '사유를 선택하거나 비고를 입력해 주세요',
  },
  submit: '임시 적치 등록',
  sent: {
    title: '임시 적치를 기록했습니다',
    /** 이 화면은 닫히지 않는다. 정위치로 옮기는 것은 다른 화면이 한다. */
    description: '정위치로 옮기는 것은 이 화면에서 하지 않습니다.',
  },
  queued: {
    title: '임시 적치를 전송 대기에 저장했습니다',
    description: '연결되면 보냅니다. 아직 보내지 않았습니다.',
  },
  rejected: {
    title: '임시 적치를 전송하지 못했습니다',
    description: '전송 실패한 기록에서 사유를 확인해 주세요. ',
    action: '전송 실패한 기록 보기',
  },
  /** 단말 보관소가 거절한 경우. 적은 것이 어디에도 없으므로 기록되지 않았다고 말한다. */
  saveFailed: {
    title: '임시 적치를 저장하지 못했습니다',
    description: '기록되지 않았습니다. 다시 시도해 주세요.',
  },
  noWorker: '사번을 먼저 확인해 주세요',
  done: '적치 화면으로',
  /**
   * 피처 009 — LOT 모드. M-01-05 의 적치 대기 LOT 화면 [임시 적치]가 LOT 을 넘겨 연다. 위치 없이 창고만 고르고,
   * 사유를 받지 않으며, 그 창고의 「창고 전체」 자리로 입고한다(FR-020).
   */
  lot: {
    /** M-01-05 LOT 화면의 단추. */
    open: '임시 적치',
    notice: '위치 없이 선택한 창고의 「창고 전체」 위치로 입고합니다.',
    warehouseLegend: '창고',
    designatedCount: (count: string) => `지정 위치 ${count}곳`,
    noDesignated: '이 품목 지정 위치 없음',
    /** 불량 LOT 은 불량창고만 고른다(US4-4). */
    defectOnly: '불량 LOT 은 불량창고만 선택할 수 있습니다.',
    none: '선택할 수 있는 창고가 없습니다',
    chosen: (warehouse: string, qty: string) => `${warehouse}, 창고 전체 위치에 ${qty}`,
    locked: '창고를 선택하면 진행합니다',
    /** 등록 뒤 — LOT → 창고. */
    row: (lotNo: string, warehouse: string, qty: string) =>
      `${lotNo} → ${warehouse}, 창고 전체 ${qty}`,
    receipt: (receiptNo: string) => `입고 ${receiptNo}`,
  },
} as const;
