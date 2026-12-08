/** Lot Status 현황·변경이력 조회 화면. LOT의 현재 상태를 찾고 보류 사건 이력을 되짚는다. */
export const lotStatusHistory = {
  title: 'Lot Status 현황·변경이력 조회',
  breadcrumbRoot: '품질 관리',
  /** 두 조회 모드가 함께 쓰는 컨트롤 이름. */
  actions: {
    search: '조회',
    reset: '초기화',
    retry: '다시 시도',
    /** 다시 시도 단추가 여럿이라 어느 패널을 다시 부르는지 이름으로 가른다. */
    retryLabel: (name: string): string => `${name} 다시 시도`,
    previousPage: '이전',
    nextPage: '다음',
  },
  /** 쪽 이동 줄의 건수 표기. 숫자 서식은 부르는 쪽이 맞춘다. */
  range: {
    total: (total: string): string => `전체 ${total}건`,
    span: (start: string, end: string, total: string): string =>
      `${start}–${end} / 전체 ${total}건`,
  },
  /** 기준값 목록이 아직 덜 왔음을 알리는 공통 안내. 목록 이름은 부르는 쪽이 넣는다. */
  optionNotes: {
    loading: (name: string): string => `${name} 목록을 불러오는 중입니다.`,
    failed: (name: string): string => `${name} 목록을 불러오지 못했습니다.`,
    truncated: (name: string): string => `일부 ${name}만 표시됩니다.`,
  },
  values: {
    all: '전체',
    /** 현재 상태 단추의 건수(사용자 지시 2026-11-24 「N건」). */
    chipCount: (count: number): string => `${String(count)}건`,
    /** 더 쓰지 않는 기준값. 지난 자료에는 남아 있어 목록에서 감추지 않는다. */
    inactive: (label: string): string => `${label} (미사용)`,
    /** 기준값 목록에 없는 코드. 코드를 감추면 무엇이 어긋났는지 알 길이 없다. */
    unlisted: (value: string): string => `${value} (목록 미확정)`,
    /** 값이 없는 칸 — 품목을 못 풀었을 때의 품목명 칸. */
    empty: '—',
  },
  lotFilter: {
    pane: 'LOT 조회 조건',
    /** 칸 안 안내 글자(사용자 시안 2026-10-30). 이력 방식의 LOT 번호 칸이 쓴다. */
    lotNoPlaceholder: 'LOT 번호',
    /** 조회 조건 칸 이름 — 검사 조회·판정 조회 줄과 같은 말투(사용자 2026-10-30). */
    labels: {
      lotType: 'LOT 유형',
      lotNo: 'LOT 번호',
      item: '품목 검색',
      /* 검색해서 고르는 칸은 「검색」(omf-all-around#228). */
      warehouse: '창고 검색',
      location: '위치 검색',
      /** 005 FR-035 — 입하 LOT 번호 정확 일치(목록 · 요약에 `inboundLotNo`). */
      inboundLotNo: '입하 LOT 번호',
      /** 최종 변경일 기간 — 종전 「LOT 상태 변경」 탭의 기간 조건(탭 통합 · 사용자 결정 2026-12-08). */
      changedFrom: '변경 시작일',
      changedTo: '변경 종료일',
    },
    /** 최종 변경일 기간 칸 — 안내 글자와 조회를 막는 까닭. 둘 다 비우면 기간 없이 조회한다. */
    changedPeriod: {
      fromPlaceholder: '연도-월-일',
      toPlaceholder: '연도-월-일',
      missing: '변경 시작일과 종료일을 모두 고르세요.',
      invalid: '변경일에 올바른 날짜를 입력하세요.',
      reversed: '변경 시작일은 종료일보다 늦을 수 없습니다.',
    },
    inboundLotNoPlaceholder: 'IL-YYYYMMDD-NNNN',
    /** 행의 입하 LOT 번호를 눌러 건 거르기 표시(screens/W-03-01.md). */
    inboundLotChip: (inboundLotNo: string): string => `입하 LOT ${inboundLotNo}`,
    inboundLotChipRemove: '입하 LOT 거르기 제거',
    /** 피처 018 FR-017 — LOT 유형 반제품일 때만 보이는 체크(기본 켬). */
    wipRemainingOnly: '남은 수량 있는 것만',
    /** LOT 상태 묶음 네 탭의 LOT 조회 칸 이름(사용자 2026-11-02). */
    lotScanLabel: 'LOT 스캔',
    lotNoScanPlaceholder: 'LOT 바코드 스캔 또는 번호를 입력하세요',
    /** 창고 검색 칸의 흐린 문구(사용자 2026-11-02). */
    warehousePlaceholder: '창고를 입력하세요',
    /** 품목은 검색해서 고른다 — 품목 선택 창을 여는 단추와 고른 값을 지우는 단추. */
    itemPlaceholder: '품목을 입력하세요',
    itemClear: '품목 지우기',
    itemPick: '선택',
    /** 창고는 검색 팝업에서 고른다(사용자 2026-10-30). */
    warehousePicker: { title: '창고 선택', code: '창고 코드', name: '창고명' },
    fields: {
      lotType: 'LOT 유형',
      lotNo: 'LOT 번호',
      item: '품목',
      status: '현재 상태',
      warehouse: '창고',
      location: '위치',
      changed: '최종 변경일',
    },
    notes: {
      lotTypeTruncated: '일부 LOT 유형만 표시됩니다.',
      lotTypeUnseeded: '등록된 LOT 유형이 없습니다.',
      lotStatusUnseeded: '등록된 상태 값이 없습니다.',
      locationNeedsWarehouse: '창고를 먼저 선택하세요',
      locationFailed: '위치 목록을 불러오지 못했습니다.',
      locationTruncated: '일부 위치만 표시됩니다.',
    },
  },
  current: {
    pane: 'LOT 현황',
    columns: {
      lot: 'LOT 번호',
      item: '품목',
      /** 품목은 코드 · 이름 두 칸으로 나눠 보인다(사용자 지시 2026-11-20). */
      itemCode: '품목코드',
      itemName: '품목명',
      status: '상태',
      onHand: '보유 수량',
      /** 보류량 — 종전 「LOT 상태 변경」 탭 목록의 열(탭 통합 · 사용자 결정 2026-12-08). */
      held: '보류량',
      latestTransition: '최종 변경일',
      reason: '상태 사유',
      /** 005 FR-035 — 입하 LOT(없으면 빈칸). */
      inboundLot: '입하 LOT',
    },
    /** 행의 입하 LOT 번호 단추 — 누르면 그 입하 LOT 으로 거른다. */
    filterInboundLot: (inboundLotNo: string): string => `입하 LOT ${inboundLotNo}로 거르기`,
    /** 품목 이름을 아직 못 붙였을 때 왜 못 붙였는지를 칸에 그대로 적는다. */
    itemLabel: {
      loading: '불러오는 중…',
      failed: '품목 목록 조회 실패',
      unknown: '알 수 없음',
    },
    summary: {
      pane: '현재 상태 요약',
      loading: '현재 상태 요약을 불러오는 중',
      failed: '현재 상태 요약을 불러오지 못했습니다.',
      unknownCount: '집계 불가',
      unit: '건',
      /** 마지막으로 조회가 성공한 시각과 다시 부르는 단추 — 대시보드와 같은 문구(자동 갱신은 없다). */
      lastUpdated: (at: string): string => `마지막 갱신 ${at}`,
      refresh: '갱신',
      outOfScope: (count: number): string =>
        `조회 권한이 없는 LOT ${String(count)}건을 제외했습니다.`,
    },
    list: {
      title: 'LOT 목록',
      total: (total: string): string => `총 ${total}건`,
      loading: 'LOT 목록을 불러오는 중',
      failed: 'LOT 목록을 불러오지 못했습니다.',
      refreshing: 'LOT 목록 갱신 중',
      refreshingText: 'LOT 목록을 갱신하는 중입니다.',
      emptyPage: '이 쪽에는 결과가 없습니다',
      empty: '조건에 맞는 LOT이 없습니다',
      /** 빈 목록 소제목 — 검사 조회·판정과 같은 문구(omf-all-around#228). */
      emptyHint: '검색 조건을 변경하거나 필터를 초기화하세요.',
      firstPage: '첫 쪽으로',
      pagination: 'LOT 목록 쪽 이동',
    },
  },
  /** 보류 등록·해제와 상태 변경을 한 표에 시간순으로 보인다(omf-all-around#24). */
  history: {
    pane: 'LOT 이력',
    columns: {
      occurredAt: '처리 일시',
      lot: 'LOT 번호',
      event: '처리 유형',
      status: '상태',
      change: '상태 변경',
      actor: '처리자',
      reason: '처리 사유',
    },
    events: {
      held: '보류 등록',
      released: '보류 해제',
      statusChanged: '상태 변경',
    },
    /** 상태 변경의 까닭. 서버 전이 코드 13종(W-03-01 §5-1 · 서버 C17~C20). */
    transitions: {
      C4: '합격',
      C5: '검사 보류',
      C6: '불합격',
      C7: '재판정 합격',
      C8: '재판정 불합격',
      C9: '클레임·리콜',
      C10: '의심자재 등록',
      C14: '합격판정개수 초과',
      C15: '전수 재검 양품',
      C17: '처분 재작업',
      C18: '처분 폐기',
      C19: '처분 정상',
      C20: '재고 재등록',
      C25: '특채 적용',
      C26: 'PQC 생략',
      C27: 'OQC 생략',
    },
    /** 최초 등록 전이는 이전 상태가 없다. */
    initialStatus: '최초',
    actorUnknown: '이름 미확인',
    beforeSearch: {
      title: '기간을 선택하고 조회하세요',
      description: '조회 기간을 모두 적용하면 보류 등록·해제와 상태 변경 이력이 표시됩니다.',
    },
    loading: 'LOT 이력을 불러오는 중',
    failed: 'LOT 이력을 불러오지 못했습니다.',
    refreshing: 'LOT 이력 갱신 중',
    refreshingText: 'LOT 이력을 갱신하는 중입니다.',
    empty: {
      /* 다른 LOT 화면과 같은 문구(omf-all-around#228). */
      title: '조건에 맞는 LOT이 없습니다.',
      description: '검색 조건을 변경하거나 필터를 초기화하세요.',
    },
    truncated: '보류 사건이 많아 일부만 표시합니다. 기간을 좁혀 조회하세요.',
    pagination: 'LOT 이력 쪽 이동',
  },
  /** LOT 상세의 이력. 표 모양은 「이력으로 찾기」와 같고 LOT 열만 없다. */
  timeline: {
    pane: 'LOT 변경 이력',
    loading: 'LOT 이력을 불러오는 중',
    failed: 'LOT 이력을 불러오지 못했습니다.',
    empty: '변경 이력이 없습니다',
    truncated: '보류 사건이 많아 일부만 표시합니다.',
    /** LOT 상세의 이력 표 머리 — 「이력으로 찾기」 표는 종전 이름 그대로다. */
    columns: {
      occurredAt: '처리 일시',
      event: '처리 유형',
      change: '변경 내용',
      actor: '처리자',
      reason: '처리 사유',
    },
    /** 처리자 없이 남은 기록 — 서버가 스스로 한 일(LOT 등록 때 거는 수입검사 대기 보류 등 · 사용자 결정 2026-12-08). */
    actorAuto: '자동',
    /**
     * 변경 내용 칸에 보류를 적는 말 — 상태 변경에 붙이면 「검사 대기 → 정상, 보류 해제」, 혼자 서면 「검사 대기, 전량 보류」
     * (사용자 지시 2026-12-08). 수량을 비우고 건 보류는 전량이다.
     */
    change: {
      heldFull: '전량 보류',
      held: (qtyWithUnit: string): string => `${qtyWithUnit} 보류`,
      released: '보류 해제',
    },
  },
  detail: {
    title: 'LOT 상세',
    loading: 'LOT 상세를 불러오는 중',
    failed: 'LOT 상세 정보를 불러오지 못했습니다.',
    /** LOT 상세 안의 다시 부르기 단추. */
    retry: '재시도',
    retryLabel: (name: string): string => `${name} 재시도`,
    /** 아직 고른 LOT 이 없을 때 상세 칸 안내. */
    pick: '목록에서 LOT을 선택해 주세요.',
    /** 고르기 전 소제목(omf-all-around#228). */
    pickHint: '선택한 LOT의 상세 정보가 표시됩니다.',
    trace: '생산 이력 조회',
    /** LOT 상세 아래 이력 탭 묶음 이름(화면 읽기용). */
    historyTabs: 'LOT 이력',
    attributes: 'LOT 속성',
    /** 부분 출고 분할(008 · omf-all-around#289). */
    split: {
      label: '분할',
      chip: '분할 LOT',
      note: '부분 출고로 원래 LOT 에서 떼어 낸 LOT 입니다.',
      parent: '원래 LOT',
      parentView: '원래 LOT 상세 보기',
      parentAlsoSplit: '이것도 분할 LOT',
      qty: '분할 수량',
      at: '분할일시',
      issue: '분할 출고',
      issueText: (goodsIssueNo: string, lineNo: number): string =>
        `${goodsIssueNo} · 라인 ${String(lineNo)}`,
      childrenUsage: '이 LOT 에서 분할된 LOT 에 투입된 생산 LOT 도 함께 보입니다.',
    },
    /** 피처 013 — 생산 LOT 분리(P-04-08)로 생긴 LOT 의 분할 칸. 008 자재 분할 칸을 그대로 쓰고 출고 대신 이 줄들을 보인다. */
    productSplit: {
      note: '생산 LOT 분리로 원래 LOT 에서 떼어 낸 LOT 입니다.',
      unconfirmedChip: 'PDA 확인 전',
      qty: '분리 수량',
      at: '분리 시각',
      atText: (at: string, terminal: string | null, worker: string | null): string =>
        [at, terminal, worker].filter((part) => part !== null && part !== '').join(', '),
      location: '분리 위치',
      // ui-check-ignore: C-13 시안 W0301 확정 표기(창고 · 위치)
      locationText: (warehouseCode: string, locationCode: string): string =>
        `${warehouseCode} · ${locationCode}`, // ui-check-ignore: C-13 시안 W0301 확정 표기
      confirmed: 'PDA 확인',
      confirmedText: (at: string, worker: string | null): string =>
        worker === null ? at : `${at}, ${worker}`,
      notConfirmed: '아직. 확인 전에는 출하 피킹이 되지 않습니다',
      workOrder: 'W/O',
      workOrderText: (workOrderNo: string): string => `${workOrderNo} (원래 LOT)`,
    },
    /**
     * 공정 반제품 LOT(피처 016 · 시안 2판 ③) — 반제품 상세에만 두 줄. 유형 칩은 코드값 이름(「반제품」)이라 따로 두지 않는다.
     */
    wip: {
      operation: '생산 공정',
      operationText: (
        operationSeq: number,
        processCode: string,
        processName: string,
        workOrderNo: string | null,
      ): string =>
        `공정 ${String(operationSeq)} · ${processCode} ${processName}${workOrderNo === null ? '' : ` (${workOrderNo})`}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「공정 10 · P10 가공 (WO-…)」(016 screens/W-03-01)
      remaining: '남은 투입 가능',
      remainingText: (remainingWithUnit: string, produced: string, consumed: string): string =>
        `${remainingWithUnit} (실적 ${produced} − 투입 ${consumed})`,
    },
    /**
     * 반제품 수량 상자(피처 018 FR-019 · 시안 ③) — 실적 · 투입(길별) · 옛 자동 연결 · 조정 · 남은. 숫자는 서버 LOT 상세
     * 그대로다(남은 = 실적 − 투입 − 옛 자동 연결 + 조정, 0 아래 없음).
     */
    wipQty: {
      title: '반제품 수량',
      produced: '실적',
      input: '투입',
      byPath: (scan: string, list: string, admin: string): string =>
        `스캔 ${scan}, 목록 ${list}, 관리자 확인 ${admin}`,
      byPathLegacy: (legacy: string): string => `, 예전 투입 ${legacy}`,
      chained: '옛 자동 연결',
      adjusted: '조정',
      remaining: '남은 수량',
      minus: (qtyWithUnit: string): string => `− ${qtyWithUnit}`,
      chainedNote:
        '옛 자동 연결은 이 기능 배포 전 작업지시의 최종 마감이 생산 순서로 이은 양입니다.',
      producedOn: '생산일',
      adjust: '조정',
    },
    /** 「수량 이력」 탭(피처 018 FR-019 · 계약 §9) — 반제품 LOT 에만. 최신이 위. */
    wipHistory: {
      tab: '수량 이력',
      columns: {
        at: '시각',
        kind: '구분',
        path: '길, 사유',
        qty: '수량',
        workOrder: 'W/O',
        actor: '작업자, 처리자',
        memo: '메모',
      },
      kinds: { RESULT: '실적', INPUT: '투입', CHAIN: '옛 자동 연결', ADJUST: '조정' },
      paths: { SCAN: '스캔', LIST: '목록', ADMIN_CONFIRM: '관리자 확인' },
      /** 옛 자동 연결 줄의 처리자 칸 — 사람이 아니라 최종 마감이 이었다. */
      chainActor: '(최종 마감)',
      loading: '수량 이력을 불러오는 중입니다.',
      failed: '수량 이력을 불러오지 못했습니다.',
      empty: '수량 이력이 없습니다.',
    },
    /** [조정] 창(피처 018 FR-010~013 · FR-020 · 계약 §10). */
    wipAdjust: {
      title: '반제품 조정',
      lot: '반제품 LOT',
      remaining: '남은 수량',
      direction: '구분',
      decrease: '줄이기',
      increase: '늘리기',
      reason: '사유',
      reasonsLoading: '사유를 불러오는 중입니다.',
      reasonsFailed: '사유를 불러오지 못했습니다.',
      qty: (uom: string): string => (uom === '' ? '수량' : `수량 (${uom})`),
      decreaseHint: (remaining: string): string => `줄이기는 남은 ${remaining} 까지`,
      increaseHint: (max: string): string => `늘리기는 앞서 줄인 만큼까지(최대 ${max})`,
      overRemaining: (remaining: string): string => `남은 수량을 넘습니다 (남은 ${remaining})`,
      overIncrease: (max: string): string => `늘릴 수 있는 양을 넘습니다 (최대 ${max})`,
      memo: '메모',
      memoHint: '500자까지',
      memoTooLong: '메모는 500자까지 적을 수 있습니다.',
      note: '조정은 취소할 수 없습니다 — 잘못 줄였으면 늘리기로 되돌립니다. 재고 원장과 ERP 로는 보내지 않습니다.',
      cancel: '취소',
      submit: '조정 등록',
      saved: (lotNo: string): string => `${lotNo} 반제품 조정을 등록했습니다.`,
      failed: '조정을 등록하지 못했습니다. 다시 시도하세요.',
    },
    fields: {
      lotNo: 'LOT 번호',
      itemCode: '품목코드',
      itemName: '품목명',
      lotType: 'LOT 유형',
      status: '상태',
      initialQty: '초기 수량',
      expiryDate: '유효기한',
      manufacturedAt: '제조일시',
      fourMChange: '4M 변경품',
    },
  },
  holdDocuments: {
    pane: '보류 이력',
    columns: {
      times: '등록·해제 내역',
      reason: '사유',
      holdStatus: '상태',
      holdQty: '수량',
      releaseCondition: '해제 조건',
    },
    /** 등록·해제 칸의 줄 이름. */
    times: {
      held: '등록',
      released: '해제',
    },
    holdStates: {
      open: '보류 중',
      released: '해제',
    },
    /** 수량을 비운 보류는 적용 시점의 전량을 뜻한다. */
    fullQty: '전량',
    actorPending: '확인 중…',
    loading: '보류 문서를 불러오는 중',
    failed: '보류 문서를 불러오지 못했습니다.',
    refreshingText: '보류 문서를 갱신하는 중입니다.',
    empty: '보류 문서가 없습니다',
    pagination: '보류 문서 쪽 이동',
    actorsLimited: '일부 처리자 이름을 확인하지 못해 사용자 번호를 표시합니다.',
  },
} as const;
