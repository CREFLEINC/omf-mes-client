/**
 * P-02-03 자재 투입. **POP(현장 단말) 화면**이라 관리웹과 어휘가 갈린다.
 *
 * - 화면 구성 규범 C-5, C-13을 따른다. 하단 바 「남은 일」 문장은 머리말 없이 그대로 보인다.
 *   라벨과 구획 제목은 명사형, 안내와 오류는 상황과 할 일을 한두 문장으로 쓴다. 가운뎃점으로
 *   항목을 잇지 않는다.
 * - 현장 화면 규칙 C-21: 대상은 품목 이름으로 가리키고 LOT 번호는 목록 줄에서만 보인다. 정상 값은
 *   두지 않고 예외만 칩으로 말한다.
 * - 말은 화면 용어집(C-13)을 따른다: 불출량, 투입량, 잔량, 과투입, 미투입, 투입 중, 투입 완료, 미전송,
 *   전송 완료, [투입 등록], [취소], [추가 투입].
 * - 품목 이름 뒤 조사는 화면이 `patterns/josa`로 붙여 넘긴다(인자 이름의 `WithObject`, `WithTopic`).
 * - 자재 투입 스캔 공정은 이 작업지시로 출고된 자재 LOT 만 받는다(피처 020 FR-021) — 거절 문구는 서버
 *   것을 그대로 옮긴다. 출고됐지만 아직 투입하지 않은 LOT 은 `issuedLots` 목록이 보인다.
 * - 판정 문구를 화면이 지어내지 않는다. 자재 상태와 오투입 판정은 서버가 하고 화면은 옮긴다.
 * - 머리줄 문구는 POP 공용(`popChrome.header`)이다.
 */
export const materialInputScan = {
  title: '자재 투입',
  /** 본문 맨 위 작업지시 띠(POP 통일 시안 #295). */
  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    planQty: '계획량',
    mold: '금형',
  },
  /** 오른쪽 「투입 수량」 구획(키패드 열). 단위는 고른 자재 → 작업지시 단위 순으로 늘 보인다. */
  qty: {
    title: '투입량',
    unit: (uom: string): string => `단위 ${uom}`,
  },
  /**
   * 수량(C-21 「진행 / 기준」): 라벨 「투입량」과 값 「30 / 100 KG」(투입량 / 불출량), 진행 막대. 잔량은
   * 이번 투입 곁에만, 음수는 보이지 않는다(과투입은 칩과 한 줄).
   */
  pairs: {
    /** 정보 영역의 「라벨 값」 쌍(C-21). 투입량의 값은 「투입량 / 불출량」이다(PI-33). */
    lotLabel: 'LOT 번호',
    progressLabel: '투입 수량',
    /** 수령 일시 — 목록 정렬 기준(사용자 지시 2026-11-19). 받지 않은(스캔만 한) 자재에는 두지 않는다. */
    receivedAtLabel: '수령일시',
    progress: (recorded: string, issued: string | null, uom: string): string =>
      `${recorded}${issued === null ? '' : ` / ${issued}`}${uom === '' ? '' : ` ${uom}`}`,
  },
  /**
   * 수령 상태의 예외 칩(C-21 정상은 숨김). 서버가 계산한 차이 수량을 옮긴 것이다. 막지 않는다.
   * `matched`는 화면에 두지 않는다.
   */
  receiptStatus: {
    matched: '받음',
    short: '덜 받음',
    none: '못 받음',
  },
  loading: {
    receipt: '불출 자재를 불러오는 중',
  },
  empty: {
    /* 불출된 자재도 담은 자재도 없을 때. */
    receiptTitle: '불출된 자재가 없습니다.',
    receiptHint: '자재 LOT을 스캔하면 목록에 담깁니다.',
    /* 조회 자체가 나가지 않은 상태. 「불출된 자재가 없다」와 다른 말을 한다. */
    notQueriedTitle: '작업지시가 지정되지 않았습니다.',
    notQueriedHint: '작업지시 목록에서 작업지시를 선택해 주세요.',
  },

  /** 스캔 칸 — 자재 LOT과 금형을 **같은 칸**에서 받는다(스펙 §3). 대상은 안내 문구에 적는다(C-13). */
  scan: {
    label: '자재 LOT 번호 또는 금형 코드',
    /** 「자재 투입 스캔」 끔 공정의 반제품 대조 대상 W/O — 반제품만 받는다(피처 018). */
    wipLabel: '반제품 LOT 번호',
    /**
     * 스캔 한 번의 결과 한 줄(C-21). 대상은 품목 이름으로 말하고 LOT 번호를 다시 쓰지 않는다.
     * 오타 확인이 필요한 경우(못 찾음)만 읽은 코드를 담는다.
     */
    outcomes: {
      material: (itemWithObject: string): string => `${itemWithObject} 담았습니다.`,
      /* 「물렸습니다」를 쓰지 않는다. 화면이 한 일은 이 투입에 딸린 금형으로 정한 것뿐이다. */
      mold: (moldWithObject: string): string => `금형 ${moldWithObject} 지정했습니다.`,
      duplicate: (itemWithTopic: string): string => `${itemWithTopic} 이미 담겨 있습니다.`,
      /* 상태 «이름»은 코드값 조회로 받은 것을 그대로 넣는다(스펙 §5-2). */
      blockedStatus: (itemWithTopic: string, statusName: string): string =>
        `${itemWithTopic} 「${statusName}」 상태라 담을 수 없습니다.`,
      /** 상태 자체를 받지 못한 경우. 모르는 것을 「정상」으로 그리지 않는다(스펙 §5-2). */
      blockedStatusUnknown: (item: string): string =>
        `${item}의 상태를 확인하지 못했습니다. 다시 스캔해 주세요.`,
      /**
       * 005 — 미리 만든 대기 자재 관리 LOT · 폐기된 자재 관리 LOT(US1-6). 모바일 LOT 조회 도우미와 같은 말이다.
       */
      waitingLot: '아직 입하되지 않은 LOT',
      voidedLot: '폐기된 LOT',
      ambiguous: (count: number): string =>
        `${String(count)}건이 함께 검색되었습니다. 라벨의 코드 전체를 스캔해 주세요.`,
      notFound: (code: string): string =>
        `${code}에 해당하는 자재 LOT이나 금형이 없습니다. 코드를 확인해 주세요.`,
      /** 이 작업지시로 출고되지 않은 자재 LOT(omf-all-around#480). 서버 거절 문구와 같은 말이다. */
      notIssued: '투입할 수 없는 자재입니다 — 이 작업지시로 출고된 자재 LOT 이 아닙니다.',
      failed: '조회하지 못했습니다. 다시 스캔해 주세요.',
      /** 끊긴 상태에서 「다시 스캔하세요」만 쓰면 될 것처럼 읽힌다. 연결이 먼저다. */
      offline: '연결이 끊겨 자재를 조회할 수 없습니다. 연결된 뒤 다시 스캔해 주세요.',
      /** 투입을 보낸 뒤 결과 한 줄(다음 동작에서 보냈든 [투입 등록]이든). */
      recorded: (item: string, qty: string): string => `${item} ${qty} 투입`,
      /** 반제품 — 남은 투입 가능 수량보다 많이 넣으려 할 때. 보내지 않는다(서버도 거부한다 · omf-all-around#376 10번). */
      overWipLeft: (left: string): string =>
        `남은 투입 가능 수량(${left})보다 많이 투입할 수 없습니다. 수량을 고쳐 주세요.`,
      /** 미전송 투입의 [취소] 뒤. 아무것도 보내지 않았다. */
      undone: (item: string): string => `${item} 미전송 투입을 취소했습니다.`,
      /** 다 투입한 LOT(스캔 칸 아래 한 줄, [추가 투입]과 함께). 정보만이다(PI-28). */
      allInput: (item: string): string => `${item} 불출량을 모두 투입했습니다.`,
      /** 화면을 다시 열 때 앞서 남은 미전송 투입을 보냈다(PI-31). 한 번만 보인다. */
      leftoversSent: (count: number): string =>
        `앞서 스캔한 미전송 투입 ${String(count)}건을 전송했습니다.`,
    },
  },

  /** 자재 목록(불출된 LOT과 담은 LOT)과 편집 영역. */
  scanned: {
    materialsLabel: '자재 목록',
    /** 스캔했지만 기록하지 않은 LOT을 목록에서 되돌린다(사용자 화면 확인 결정 2026-10-23, PI-08). */
    remove: '스캔 취소',
    removeMaterial: (lotNo: string): string => `${lotNo} 스캔 취소`,
    removed: (item: string): string => `${item} 스캔을 취소했습니다.`,
    /**
     * 미전송(PI-26). 스캔하면 잔량으로 투입을 잡고 다음 동작에서 보낸다. 그 사이 수량을 고치거나
     * [취소]로 버린다.
     */
    pendingItem: (item: string, qty: string): string => `${item} ${qty}`,
    pendingHint: '담음 · 다음 스캔이나 생산 작업으로 넘어갈 때 전송합니다.',
    /** 고른 목록 줄 안 투입 기록(PI-30) — 최근 3건 + 「외 N건」. */
    recordsTitle: '투입 내역',
    recordsMore: (count: number): string => `외 ${String(count)}건`,
    pendingState: '미전송',
    sentState: '전송 완료',
    extraInput: '추가 투입',
    undo: '취소',
    undoMaterial: (lotNo: string): string => `${lotNo} 미전송 투입 취소`,
    /** 자동으로 보내지 않고 직접 입력으로 돌리는 까닭 한 줄(PI-28). */
    manualReasons: {
      unknown: '불출 수량을 확인할 수 없습니다. 실제 투입 수량을 입력해주세요.',
      none: '불출량을 모두 투입했습니다. 더 넣으려면 투입량을 직접 입력해 주세요.',
      unit: '단위가 달라 투입량을 직접 입력합니다.',
    },
    /** 직접 입력 중인데 까닭이 따로 없을 때(단말 판정 전 등). */
    manualDefault: '투입량을 직접 입력합니다.',
    /** 직접 입력 안내의 제목 줄(시안 2026-12-08). 설명은 까닭별 문장. */
    manualTitle: '투입 수량 직접 입력',
    /** 투입 수량 칸. 보이는 이름은 구획 제목 「투입 수량」이고 접근 이름에 LOT 번호를 붙인다. */
    qtyLabel: (lotNo: string): string => `${lotNo} 투입량`,
    qtyProblems: {
      empty: '투입량을 입력해 주세요.',
      format: '투입량은 숫자로 입력해 주세요.',
      notPositive: '투입량은 0보다 커야 합니다.',
      /** 반제품 남은 투입 가능 수량 초과 — 칸 아래 한 줄이라 짧게(키패드와 겹치지 않게). */
      overWipLeft: (left: string): string => `${left} 이하로 입력해 주세요.`,
      /** 단위의 소수 자릿수를 넘었을 때(omf-all-around#466). 0이면 정수 단위다. */
      tooManyDecimals: (scale: number): string =>
        scale === 0
          ? '소수점 없이 입력해 주세요.'
          : `소수점 아래 ${String(scale)}자리까지 입력해 주세요.`,
    },
    /** 고른 LOT 한 건을 기록한다(건별 저장, 스펙 §5-8). 아래 작업 줄 버튼이다. */
    keypadSubmit: '투입 등록',
    /** 목록 아래 한 줄(C-21). 투입 완료는 과투입을 포함한다(PI-32). */
    /** 목록 아래 정렬 옆 건수(시안 2026-12-08) — 대기 · 완료(초록). */
    summaryWaiting: (count: number): string => `투입 대기 ${String(count)}건`,
    summaryDone: (count: number): string => `투입 완료 ${String(count)}건`,
    /** 목록 줄 진행 칩(C-21 상태 하나). 불출량에 닿으면 투입 완료, 넘으면 과투입(경고). */
    completeMark: '투입 완료',
    overMark: (qty: string): string => `과투입 ${qty}`,
    pendingMark: '투입 중',
    /** 예외 칩. 이름은 그 상태에서 할 일이 보이게 짓는다(C-17, C-21). */
    heldMark: '보류 확인 필요',
    /* IQC 에서 적은 4M 변경품(omf-all-around#63) — 투입을 막지 않고 알린다. */
    fourMChangeMark: '4M 변경품',
    fourMChangeLine: (detail: string): string => `4M 변경: ${detail}`,
    /** 불출 줄의 단위와 LOT의 단위가 다르면 잔량을 셀 수 없다. */
    unitMismatch: '단위 다름',
    /* 넘어도 막지 않는다(미결 #6 — 경고만). 그 사실을 문구가 함께 말한다. */
    shotCountExceeded: (mold: string): string =>
      `금형 ${mold} 적정 타수를 넘었습니다. 투입할 수 있지만 교체를 검토해 주세요.`,
  },

  /** 하단 바 「남은 일」(C-5). 문장 끝에 마침표를 두지 않는다. */
  remaining: {
    workOrderMissing: '작업지시가 지정되지 않았습니다. 작업지시 목록에서 작업지시를 선택해 주세요',
    scan: '자재 LOT을 스캔해 주세요',
    /** 기록하지 않은 LOT이 하나면 품목 이름으로 가리킨다. LOT 번호 전체를 쓰지 않는다(C-5 한 줄). */
    record: (item: string): string => `${item}의 투입을 등록해 주세요`,
    recordMany: (count: number): string => `스캔한 자재 ${String(count)}건의 투입을 등록해 주세요`,
    /** 막힘 없음(C-5). 주 동작 [생산 작업으로]가 하는 일을 말한다. */
    done: '투입을 마쳤으면 생산 작업으로 이동할 수 있습니다',
    /** 미전송 투입이 있을 때. 막힘이 아니라 곧 일어날 일이다. */
    sending: (item: string, qty: string): string => `${item} ${qty} 투입을 다음 스캔 때 전송합니다`,
    /** 「자재 투입 스캔」 끔 공정의 반제품 대조 대상 W/O 에서 아직 투입이 없을 때(피처 018 · 시안 ①). */
    wip: '앞 공정 반제품을 투입하세요',
  },

  /**
   * 투입 등록과 다음 작업. 저장은 LOT마다 [투입 등록] 하나다. 따로 닫는 확정 동작은 없다
   * (사용자 화면 확인 결정 2026-10-23, 두 번 확정하지 않는다).
   */
  confirm: {
    /**
     * 잠긴 사유. 하단 바 「남은 일」 자리에 그대로 선다.
     *
     * ⛔ 아래 셋을 한 문장으로 합치지 않는다(공유계약 F-6). 「권한이 없다」와 「확인할 수 없다」는
     * 작업자가 할 일이 다르다.
     */
    reasons: {
      unavailable: '투입 권한을 확인하지 못했습니다. 투입 권한 다시 조회를 눌러 주세요',
      unidentified:
        '단말이나 작업지시의 공정을 확인하지 못했습니다. 작업지시 목록에서 작업지시를 다시 고른 뒤 들어와 주세요.',
      checking: '투입 권한을 확인하는 중입니다',
      /* 건별 저장이라 「아직 기록되지 않은 줄」이 남아 있다는 뜻이다 — 닫으면 그 줄이 버려진다. */
      qtyMissing: '등록하지 않은 자재가 있습니다. 투입량을 입력해 등록하거나 스캔 취소해 주세요',
      /* 이 화면에서 사번 입력 창을 연다(PI-17). 다른 화면으로 돌려보내지 않는다(C-13). */
      workerMissing: '사번을 입력해 주세요',
    },
    /** 이 버튼이 하는 일은 **권한 조회 한 번**이다. */
    retry: '투입 권한 다시 조회',
    /** 다음 작업. 화면 이름 그대로 적는다(`pop-screen-catalog` 의 `P-02-04`). */
    goToProductionResult: '생산 작업으로',
    failed: '투입을 등록하지 못했습니다.',
  },

  /**
   * 공정 반제품 LOT(피처 016 · 시안 2판 ①). 다음 공정 W/O 에서 앞 공정 반제품 라벨을 스캔한다. 판정(같은 품목 ·
   * 바로 앞 공정 · 남은 수량)은 서버가 하고 화면은 근거만 보인다. 투입량 처음 값은 남은 전량이다(사용자 결정
   * 2026-11-25 — 대부분 전량, 나눠 넣을 때만 줄인다).
   */
  /**
   * 「자재 투입 스캔」을 끈 공정(피처 017 FR-028 · 018 FR-014 · screens/P-02-03 노트) — W/O 공정 줄
   * `materialInputManaged=false`. 단말 공정 배정 막힘(`canInputMaterial`)과 다른 축이다.
   */
  inputScanOff: {
    title: '이 공정은 자재 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다.',
    body: '자재 투입을 하지 않아도 됩니다. 출고된 자재는 자재 정산 때 출고 순서로 생산 LOT 에 이어집니다.',
    field: '스캔 안 함',
    /** 반제품 대조 대상 W/O(피처 018 FR-004) — 스캔 칸은 열고 앞 공정 반제품만 받는다(시안 ①). */
    wipOnlyTitle: '이 공정은 자재 투입 스캔을 쓰지 않습니다 — 앞 공정 반제품만 투입하세요.',
    wipOnlyBody:
      '자재는 자재 정산 때 출고 순서로 생산 LOT 에 이어집니다. 반제품은 투입해야 자재 정산할 수 있습니다.',
    /** 자재 LOT 을 스캔했다(FR-015) — 서버 거절 문구와 같은 첫 문장, 뒤에 무엇을 읽었는지. */
    materialRejected: (itemWithTopic: string): string =>
      `이 공정은 자재 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다. ${itemWithTopic} 자재 LOT 입니다.`,
  },
  /**
   * 「반제품 목록에서 고르기」(피처 018 FR-009a~c · 시안 ① 화면 가운데 큰 창 · ② 생산일 날짜 칸 하나). 라벨을 잃은
   * 반제품을 같은 품목·바로 앞 공정 반제품 LOT 목록에서 고른다. 고른 줄은 스캔한 것과 같고 기록 길만 「목록」이다.
   */
  wipPick: {
    open: '반제품 목록에서 고르기',
    title: '투입할 반제품 LOT 선택',
    /** 창 머리 한 줄 요약 — 품목 · 이전 공정(사용자 지시 2026-12-02). */
    scope: (item: string, operation: string): string => `품목 ${item} · 이전 공정 ${operation}`,
    producedOn: '생산일',
    producedOnAll: '전체',
    count: (count: number): string => `${String(count)}건`,
    columns: {
      lotNo: 'LOT 번호',
      producedOn: '생산일',
      workOrder: 'W/O (생산계획)',
      /** 서버의 반제품 남은 수량 = 이 LOT 에 넣을 수 있는 최대 투입량(투입량 칸 경고와 같은 값). */
      remaining: '투입 가능 수량',
    },
    /** 한 줄(고르기 단추)의 읽어 주는 이름. */
    rowLabel: (lotNo: string, remainingWithUnit: string): string =>
      `${lotNo} 선택, 투입 가능 수량 ${remainingWithUnit}`,
    loading: '반제품 목록을 불러오는 중입니다',
    loadFailed: '반제품 목록을 불러오지 못했습니다.',
    emptyTitle: '넣을 수 있는 반제품이 없습니다',
    emptyDayHint: (day: string): string =>
      `${day} 에 만든 반제품이 없습니다. 생산일을 비우면 전체를 봅니다.`,
    truncated: '200건까지만 보입니다. 생산일로 좁히세요.',
    /** 오프라인이면 창을 열지 않는다(목록은 서버에서 읽는다). */
    offline: '연결이 끊겨 목록을 열 수 없습니다. 라벨을 스캔하거나 연결된 뒤 다시 여세요.',
    /** 목록에서 고른 줄의 작은 칩(시안 가정) — 기록 길 「목록」을 현장에서도 알아보게. */
    listMark: '목록에서 고름',
  },
  wip: {
    /** 목록 줄 칩 「반제품 · 공정 10 가공」. 공정을 모르면 「반제품」만. */
    chip: (operationSeq: number | null, processName: string | null): string =>
      operationSeq === null
        ? '반제품'
        : `반제품 · 공정 ${String(operationSeq)}${processName === null || processName === '' ? '' : ` ${processName}`}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「반제품 · 공정 10 가공」(016 screens/P-02-03)
    /** 목록 줄 근거 「실적 100 · 투입 60 · 남은 수량 40 EA」(투입 = 실적 − 남은). */
    basis: (produced: string, consumed: string, remainingWithUnit: string): string =>
      `실적 ${produced} · 투입 ${consumed} · 남은 수량 ${remainingWithUnit}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「실적 100 · 투입 60 · 남은 수량 40 EA」(016 screens/P-02-03)
    /** 409 `WIP_QTY_EXCEEDED` — 서버 meta 의 수량으로 말한다(이미 투입 = 실적 − 남은). */
    exceeded: (remainingWithUnit: string, produced: string, consumed: string): string =>
      `남은 수량(${remainingWithUnit})보다 많이 넣었습니다. 실적 ${produced} 중 ${consumed} 은 이미 투입했습니다.`,
    /** 남은 수량이 0 인 반제품(스캔 칸 아래 한 줄, [추가 투입]과 함께). */
    allInput: (item: string): string => `${item} 반제품 남은 수량을 모두 투입했습니다.`,
    /** 남은 수량을 받지 못했다 — 직접 입력으로 돌린다. */
    unknown: '반제품 남은 수량을 몰라 투입량을 직접 입력합니다.',
  },
  /**
   * 「이 작업지시로 출고됐지만 아직 투입 안 한 LOT」(피처 020 FR-022 · 시안 ④). 관리자가 투입 확인·채움한 LOT 도
   * 남기고 「관리자 확인」 칩을 단다(시안 「정한 것」 ②).
   */
  /** 보낸 투입 취소(omf-all-around#479). 판정(작업 중 · 실적 전)은 서버가 하고 거절 문구를 그대로 보인다. */
  cancelInput: {
    open: '투입 취소',
    openLabel: (lotNo: string): string => `${lotNo} 투입 취소`,
    title: '투입 취소',
    scope: (item: string, lotNo: string): string => `${item} ${lotNo}`,
    record: '취소할 투입',
    recordLabel: (time: string, qtyWithUnit: string): string => `${time} ${qtyWithUnit}`,
    reason: '취소 사유',
    reasons: { WRONG_LOT: '잘못된 LOT', WRONG_QTY: '잘못된 수량', OTHER: '기타' },
    remarks: '사유 내용',
    remarksPlaceholder: '사유 내용을 입력하세요',
    hint: '작업 중이고 실적을 등록하기 전인 투입만 취소할 수 있습니다. 실적 뒤에는 자재 반납으로 처리하세요.',
    submit: '투입 취소',
    close: '닫기',
    done: (item: string): string => `${item} 투입을 취소했습니다.`,
    failed: '투입을 취소하지 못했습니다. 다시 시도하세요.',
    offline: '연결이 끊겨 취소할 수 없습니다. 연결된 뒤 다시 하세요.',
  },
  issuedLots: {
    title: '투입 대기 LOT',
    count: (count: number): string => `${String(count)}건`,
    adminConfirmed: '관리자 확인',
    item: (code: string, name: string): string => (name === '' ? code : `${code} ${name}`),
    issuedAt: (at: string): string => `출고 ${at}`,
    remaining: (qtyWithUnit: string): string => `남은 ${qtyWithUnit}`,
    note: '목록의 LOT 을 스캔해 투입하세요. 이 작업지시로 출고되지 않은 LOT 은 받지 않습니다.',
    emptyTitle: '모든 자재 투입이 완료되었습니다.',
    loadFailed: '출고된 LOT 을 불러오지 못했습니다.',
  },
} as const;
