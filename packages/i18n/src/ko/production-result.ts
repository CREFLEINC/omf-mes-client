/**
 * P-02-04 작업실적 등록(LOT·제품 선택).
 *
 * 이 화면의 말은 「실적」이고 받는 수량은 양품과 불량 유형별 수량이다(불량은 기록만 — 재고를 움직이지 않는다).
 */
export const productionResult = {
  /* 화면 이름은 「생산 작업」이다(사용자 지시 2026-10-19 · omf-all-around#107). 실적은 그 안의 한 구획이다. */
  title: '생산 작업',

  flow: {
    /**
     * 왼쪽 「현재 LOT」 구획(C-21). 제목 줄은 품목 이름, 정보 영역은 「라벨 값」 쌍, 수량은 「실적 / 기준」과
     * 막대 하나로 보인다. 음수를 보이지 않는다(초과는 칩).
     */
    work: {
      /** 라벨을 낸 뒤 왼쪽에 보이는 이 LOT 실적(사용자 지시 2026-11-16). */
      enteredResult: '입력한 실적',
      enteredGood: (qty: string, uom: string): string =>
        `양품 ${qty}${uom === '' ? '' : ` ${uom}`}`,
      /** 정정본에 유형 없이 남은 불량 몫의 이름표. */
      untypedDefect: '유형 없음',
      /** 수량 정정 뒤 이 LOT 누계를 다시 읽는 동안·실패 — 그동안 라벨에는 수량을 싣지 않는다. */
      correctionRereading: '정정한 LOT 수량을 확인하는 중입니다.',
      correctionRereadFailed:
        '정정한 LOT 수량을 불러오지 못했습니다. 「다시 시도」를 누르세요. 그때까지 라벨에는 수량이 찍히지 않습니다.',
      enteredDefect: (qty: string, uom: string): string =>
        `불량 ${qty}${uom === '' ? '' : ` ${uom}`}`,
      /** [추가 투입](omf-all-around#480) — 투입 기록이 있는 작업지시는 자재 투입을 건너뛰고 이 화면으로 온다. 더 넣을 때 확인 뒤 자재 투입으로. */
      extraInput: {
        action: '추가 투입',
        title: '추가 투입',
        lead: (workOrderNo: string): string => `${workOrderNo}에 자재를 추가 투입하시겠습니까?`,
        note: '자재 투입 화면으로 이동합니다.',
        confirm: '추가 투입',
        cancel: '취소',
      },
      workOrderProgress: '작업지시 전체 진행',
      /** 왼쪽 구획 제목 아래 이름표(사용자 지시 2026-12-09 — 품목 코드가 제목 말줄임에 가려졌다). */
      itemCode: '품목 코드',
      workOrder: '작업지시',
      process: '공정',
      workOrderProgressText: (good: string, target: string, uom: string): string =>
        `양품 ${good} / 계획 ${target}${uom === '' ? '' : ` ${uom}`}`,
      /** 단계 표시(C-5). LOT마다 처음부터 반복한다. */
      stepsLabel: 'LOT 작업 단계',
      steps: { input: '실적 입력', defect: '불량 등록', scan: '라벨 스캔' },
      /** ② 라벨 스캔의 [이전](사용자 지시 2026-11-19, omf-all-around#481). ① 의 [확인]은 공통 문구(`common.confirm`)다. */
      toGood: '이전',
      /** 잔량은 지금 넣을 칸 곁에만 둔다(C-21). */
      remaining: (qty: string): string => `잔량 ${qty}`,
      /* 아래 셋은 오른쪽 위 파란 안내 줄이다(개선 명세 §1 「안내 문구」). 하단 바에는 두지 않는다. */
      noLot: '생산 가능한 LOT이 없어 불량 등록만 가능합니다.',
      /** 작업 지시량 달성 + LOT 없음 — 두 안내를 한 줄로(사용자 지시 2026-11-16). */
      planReachedNoLot:
        '계획량을 달성했고 생산 가능한 LOT이 없습니다. 작업지시 마감 또는 불량 등록만 가능합니다.',
      /** 계획량 미달 + 마감된 LOT 이 있고 남은 LOT 없음 — 작업지시 마감으로 이끈다(omf-all-around#477). */
      finishedNoLot: '생산 가능한 LOT이 없습니다. 작업지시 마감 또는 불량 등록만 가능합니다.',
      noWorkOrder: '작업지시가 지정되지 않았습니다.',
      /** 작업지시 없이 들어왔을 때 왼쪽 빈 구획의 할 일(#295 시안). */
      noWorkOrderHint: '작업지시 목록에서 작업지시를 선택해 주세요.',
      planReached: '계획량을 달성했습니다. 작업지시를 마감할 수 있습니다.',
      /** 머리줄 프린터 칩 — 짧게(개선 명세 ② 11). */
      printerNone: '프린터 미연결',
      printerUnknown: '프린터 확인 불가',
      closed: '작업지시 마감이 완료되었습니다.',
    },
    /**
     * 하단 바 「남은 일」(C-5). 머리말 없이 문장만, 끝 마침표 없이 쓴다. 앞의 것이 먼저다.
     */
    next: {
      noWorkOrder: '작업지시가 지정되지 않았습니다. 작업지시 목록에서 작업지시를 골라 주세요',
      noWorker: '사번을 입력해 주세요',
      queued: '실적을 단말에 저장했습니다. 연결되면 보내고 LOT 라벨을 발행합니다',
      saving: '실적을 저장하고 있습니다',
      issuing: 'LOT 라벨을 발행하고 있습니다',
      completing: 'LOT을 마감하고 있습니다',
      completed: '다음 LOT을 불러오고 있습니다',
      shell: 'POP 프로그램의 인쇄 통로를 확인할 수 없습니다. 관리자에게 알려 주세요',
      tagUnknown: '인식표 대상인지 확인할 수 없습니다. 연결을 확인한 뒤 화면을 다시 열어 주세요',
      tag: '인식표를 모두 출력해야 LOT 라벨을 출력할 수 있습니다. 관리자에게 알려 주세요',
      defectDuplicate: '같은 불량 유형이 두 줄에 있습니다. 한 줄을 삭제해 주세요',
    },
    /**
     * 왼쪽 「LOT별 현황」(사용자 지시 2026-12-09) — 작업지시의 LOT 마다 기준 · 양품 · 불량 · 상태를 한 표로.
     * 첫 열은 차수가 아니라 행 번호 「No.」다(사용자 지시 2026-12-09). 불량만 등록한 실적은 어느 LOT 에도 붙지 않아
     * 따로 한 줄로 둔다.
     */
    rounds: {
      title: 'LOT별 현황',
      progress: (done: number, total: number): string => `마감 ${String(done)} / ${String(total)}`,
      round: 'No.',
      planned: '기준',
      good: '양품',
      defect: '불량',
      state: '상태',
      states: { done: '마감', current: '진행 중', waiting: '대기', voided: '폐번' },
      unassigned: 'LOT 없이 등록한 불량',
      total: '합계',
      empty: 'LOT이 없습니다.',
      pageNav: 'LOT 페이지 이동',
      loadFailed: 'LOT을 불러오지 못했습니다.',
    },
    currentLot: {
      current: '현재 LOT',
      /** 이 화면에서 방금 마감한 LOT 표시(사용자 지시 2026-11-16). */
      justCompleted: '마감 완료',
      /** 서버가 현재 LOT 을 한 건으로 정하지 못했다(옛 서버) — 엉뚱한 LOT 에 실적이 붙지 않게 막는다. */
      unreliable: (lotNos: string): string =>
        `현재 LOT을 하나로 정하지 못했습니다(LOT ${lotNos}). 다른 LOT에 실적이 붙지 않도록 입력을 막았습니다. 관리자에게 알려 주세요.`,
      loadFailed: '현재 LOT을 불러오지 못했습니다. 연결을 확인하고 「다시 시도」를 눌러 주세요.',
    },
    quantity: {
      actual: '양품 수량',
      invalid: '0보다 큰 수량을 입력해 주세요.',
    },
    defects: {
      title: '불량 입력',
      add: '불량 추가',
      row: (index: number): string => `불량 ${String(index)}`,
      type: '불량 유형',
      /** 칸 이름 줄의 수량 머리. 읽는 이름은 「유형 이름 수량」이다. */
      qty: '수량',
      /** 제목 옆 — 지금 넣은 불량 수량의 합. */
      total: (qty: string): string => `이번 입력 ${qty}`,
      /** 제목 옆은 작업지시 전체 누적(서버 진행 값), 칸 안은 그 유형의 누적(사용자 지시 2026-12-09). */
      cumulative: (qty: string): string => `누적 ${qty}`,
      remove: (label: string): string => `${label} 삭제`,
      noProcess: '공정이 없는 W/O라 전체 불량 유형이 표시됩니다.',
      /** 공정에 연결된 불량 유형이 없을 때 — 전체로 대신한다(사용자 결정 2026-12-09). */
      unlinked: '이 공정에 연결된 불량 유형이 없어 전체 불량 유형이 표시됩니다.',
      /** 라벨 스캔에서 [이전]으로 본 ① — 이 LOT 에 보낸 불량이 없을 때. */
      emptyRows: '등록한 불량이 없습니다',
      pageNav: '불량 줄 페이지 이동',
      cancel: '취소',
      loading: '불량 유형을 불러오는 중입니다.',
      loadFailed: '불량 유형을 불러오지 못했습니다.',
      empty: '이 공정에 정해진 불량 유형이 없습니다.',
      saveOnly: '불량 등록',
      /** [불량 등록] 확인 창(사용자 지시 2026-11-16). */
      confirmTitle: '불량 등록',
      confirmLead: '다음 불량을 등록하시겠습니까?',
      confirmNote: '불량 등록 시 LOT 라벨은 출력되지 않습니다.',
      confirmSave: '등록',
      saved: '불량을 등록했습니다.',
      queued: '불량을 단말에 저장했습니다. 연결되면 보냅니다.',
    },
    tag: {
      title: '인식표',
      issued: '출력한 인식표',
      count: (count: number) => `${String(count)}개`,
      issueMissing: (count: number) => `부족한 인식표 ${String(count)}장 출력`,
      matched: '실제 생산량과 인식표 개체 수가 일치합니다.',
      tooMany: '이미 만든 인식표 개체 수보다 실제 생산량을 작게 낮출 수 없습니다.',
      summaryFailed: '인식표 발행 이력을 확인할 수 없어 LOT 라벨 출력을 열지 않습니다.',
      restoreDocuments: (count: number) => `발행 기록이 없는 인식표 ${String(count)}장 복구`,
      printIncomplete: (count: number) =>
        `인쇄 대기 또는 실패 인식표 ${String(count)}장을 확인해 재출력해 주세요.`,
      printOutcome: {
        PENDING: '인쇄 대기',
        SUCCEEDED: '인쇄 성공',
        FAILED: '인쇄 실패',
      },
      reissue: '선택한 인식표 재출력',
      reissueReason: '인식표 재출력 사유',
      reissueReasonPlaceholder: '사유를 골라 주세요',
      reasonLoadFailed: '재출력 사유를 불러오지 못했습니다.',
      reasonEmpty: '고를 수 있는 재출력 사유가 없어 재출력할 수 없습니다.',
      issuing: '인식표를 발행하고 있습니다.',
      printFailed: '인식표 발행 기록은 남았지만 물리 인쇄에 실패했습니다.',
      reportFailed:
        '인식표는 인쇄됐지만 결과를 보고하지 못했습니다. 다시 인쇄하지 말고 보고만 다시 보내 주세요.',
      loadFailed: '인식표 개체를 확인할 수 없어 LOT 라벨 출력을 열지 않습니다.',
      targetUnknown: '인식표 대상 여부를 확인할 수 없어 출력을 열지 않습니다.',
      printerUnavailable: '인식표를 지원하는 프린터가 없습니다.',
    },
    output: {
      template: '생산 LOT 라벨',
      issue: 'LOT 라벨 출력',
      /** 라벨 스캔을 기다리는 동안 하단 버튼(사용자 지시 2026-11-16). */
      reprint: 'LOT 라벨 재인쇄',
      retryIssue: '라벨 발행 다시 시도',
      retryPrint: '라벨 다시 인쇄',
      retryReport: '결과 다시 전송',
      /** 라벨 스캔 단계의 결과 한 줄(C-21). 할 일까지 이 한 줄이 말한다(하단 바는 비운다). */
      printed: 'LOT 라벨을 출력했습니다. 라벨을 붙인 뒤 스캔해 주세요.',
      issueFailed: '실적은 저장했지만 LOT 라벨을 발행하지 못했습니다.',
      renditionFailed: 'LOT 라벨을 발행했지만 인쇄 데이터를 받지 못했습니다.',
      printFailed: 'LOT 라벨을 발행했지만 인쇄하지 못했습니다.',
      reportFailed:
        'LOT 라벨을 인쇄했지만 결과를 보내지 못했습니다. 다시 인쇄하지 말고 결과만 다시 보내 주세요.',
      legacyMismatch: '실적 없이 만든 이전 라벨 이력이 있습니다.',
      shellUnavailable: 'POP 프로그램의 인쇄 통로를 확인할 수 없습니다.',
    },
    scan: {
      title: '라벨 스캔',
      label: 'LOT 번호',
      /*
       * ⚠ **한 줄로 합친 문구다**(사용자 지시 2026-09-10). 스캔이 어긋났을 때 「지금 무엇이
       * 잘못됐나」와 「그래서 무엇을 하나」가 두 줄로 갈려 있었다.
       */
      mismatch: (lotNo: string): string =>
        `방금 출력한 LOT 라벨이 아닙니다. ${lotNo} 라벨을 찾아 스캔하세요.`,
      completed: 'LOT을 마감했습니다.',
      failed: 'LOT을 마감하지 못했습니다. 같은 라벨을 다시 스캔해 주세요.',
      alreadyCompleted: '이미 마감된 LOT입니다. 현재 LOT 상태를 다시 불러옵니다.',
      noAllocation: '이 LOT에 저장된 실적이 없어 마감할 수 없습니다. 실적을 먼저 저장해 주세요.',
      /* 마감된 작업지시는 다시 열 수 없고(서버에 재오픈이 없다) 수량 정정도 마감 전까지만 받는다 — 보낼 곳이 없다. */
      workOrderClosed:
        '이 작업지시는 이미 마감돼 LOT 을 미달로 마감할 수 없습니다. 마감된 작업지시는 다시 열 수 없고 수량도 정정할 수 없으니 관리자에게 알려 주세요.',
    },
    /**
     * 마감 전 실적 수량 정정 — 원본은 두고 정정 실적을 더한다. 현장 말은 「오기입」「수량 정정」「입고 취소 후 정정」으로
     * 맞춘다. 막힌 까닭은 서버 문구를 그대로 보인다.
     */
    correction: {
      button: '수량 정정',
      title: (workOrderNo: string): string => `수량 정정 ${workOrderNo}`,
      lead: '원본 실적은 그대로 두고 정정 실적을 더합니다. 입고, 포장, 출하, 제품 분리된 LOT 은 그 처리를 취소한 뒤 정정합니다.',
      pickLabel: '정정할 실적',
      pickHint: '정정할 실적을 누르세요.',
      truncated: (count: number): string => `최근 ${String(count)}건만 보입니다.`,
      loading: '실적을 불러오는 중입니다.',
      loadFailed: '실적을 불러오지 못했습니다. 연결을 확인하고 「다시 시도」를 눌러 주세요.',
      empty: '정정할 실적이 없습니다.',
      columns: { sequence: '순번', occurredAt: '입력 시각', goodQty: '양품', defectQty: '불량' },
      correctedChip: '정정본',
      pick: (sequence: number): string => `순번 ${String(sequence)} 실적 고르기`,
      selected: (sequence: number, occurredAt: string): string =>
        `순번 ${String(sequence)}, ${occurredAt}`,
      fields: {
        goodQty: '양품',
        defects: '불량',
        lot: '양품 LOT',
        reason: '정정 사유',
        note: '내용',
      },
      /** 불량은 유형 줄로 고친다 — 원본의 유형별 불량이 처음 값이다. */
      defects: {
        add: '불량 추가',
        type: '불량 유형',
        qty: '불량 수량',
        choose: '유형을 선택하세요',
        row: (index: number): string => `불량 ${String(index)}번 줄`,
        remove: (row: string): string => `${row} 지우기`,
        empty: '불량이 없습니다.',
        loadFailed: '불량 유형을 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
        untyped: '유형 없이 남은 불량이 있습니다. 불량을 고치려면 그 줄의 유형도 골라 주세요.',
      },
      before: (qty: string): string => `입력값 ${qty}`,
      /** 양품이 없던 실적에 양품을 넣을 때 — 서버가 나눌 LOT 을 모른다. */
      lotHint: '양품이 없던 실적이라 정정한 양품을 받을 LOT 을 고릅니다.',
      lotPlaceholder: 'LOT 을 선택하세요',
      lotsLoading: 'LOT 을 불러오는 중입니다.',
      lotsFailed: 'LOT 을 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      lotsEmpty: '양품을 받을 LOT 이 없습니다. 관리자에게 LOT 발행을 요청해 주세요.',
      notePlaceholder: '무엇을 고쳤는지 적어 주세요',
      noteRequiredHint: '「기타」는 내용을 적어야 정정할 수 있습니다.',
      reasonPlaceholder: '사유를 선택하세요',
      reasonsLoading: '사유를 불러오는 중입니다.',
      reasonsFailed: '사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      reasonsEmpty: '고를 수 있는 사유가 없습니다. 관리자에게 사유 등록을 요청해 주세요.',
      errors: {
        qty: '0 이상의 수량을 입력하세요.',
        reason: '정정 사유를 선택하세요.',
        note: '「기타」는 내용을 적어 주세요.',
        lot: '양품을 받을 LOT 을 선택하세요.',
        defects: '불량 줄마다 유형과 0보다 큰 수량을 넣고, 같은 유형은 한 줄로 적어 주세요.',
      },
      failTitle: '정정하지 못했습니다.',
      back: '이전',
      next: '다음',
      cancel: '취소',
      submit: '정정',
      close: '닫기',
      done: '수량을 정정했습니다.',
      doneDetail: (good: string, defect: string): string => `양품 ${good}, 불량 ${defect}`,
      blocked: {
        denied: (terminalMenu: string): string =>
          `이 단말은 실적 입력이 허용되지 않아 수량을 정정할 수 없습니다. 관리자에게 ${terminalMenu}에서 「실적 입력」을 켜 달라고 요청해 주세요.`,
        checking: '이 단말의 실적 입력 권한을 확인하는 중입니다.',
        unavailable:
          '이 단말의 실적 입력 권한을 확인하지 못했습니다. 연결을 확인하고 화면을 다시 열어 주세요.',
        unidentified:
          '이 단말이나 공정을 확인하지 못해 수량을 정정할 수 없습니다. 관리자에게 단말 등록과 공정 매핑을 확인해 달라고 요청해 주세요.',
        offline: '연결이 끊겨 수량을 정정할 수 없습니다. 연결을 확인한 뒤 다시 눌러 주세요.',
        pending: (count: number): string =>
          `아직 보내지 못한 실적 ${String(count)}건이 있습니다. 실적이 모두 보내진 뒤 정정해 주세요.`,
      },
      /** 정정 직후 그 자리에서 낸다 — 관리웹은 프린터가 없어 이 창만 라벨을 다시 낸다. */
      reprint: {
        title: 'LOT 라벨 재출력',
        lead: '붙어 있는 LOT 라벨의 수량이 바뀌었으면 정정한 수량으로 다시 출력해 주세요.',
        lot: 'LOT',
        lotPlaceholder: 'LOT 을 선택하세요',
        lotsEmpty: '라벨을 다시 낼 LOT 이 없습니다.',
        zeroed: (lotNos: string): string => `수량이 0이 된 LOT ${lotNos}의 라벨은 떼어 폐기하세요.`,
        qty: (qty: string): string => `라벨 수량 ${qty}`,
        /** 정정 뒤 LOT 누계를 다시 읽는 동안·실패 — 정정 전 수량으로 찍지 않게 인쇄를 잠근다. */
        qtyChecking: '정정한 LOT 수량을 확인하는 중입니다.',
        qtyFailed:
          '정정한 LOT 수량을 불러오지 못해 라벨을 출력할 수 없습니다. 「다시 시도」를 눌러 주세요.',
        reason: '재발행 사유',
        reasonPlaceholder: '사유를 선택하세요',
        reasonsFailed: '재발행 사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
        button: '라벨 재출력',
        sending: '라벨을 출력하는 중입니다.',
        printed: 'LOT 라벨을 다시 출력했습니다.',
        failed: (reason: string): string => `라벨을 출력하지 못했습니다. ${reason}`,
        reportFailed:
          '라벨은 나왔지만 출력 결과를 보내지 못했습니다. 「다시 보내기」를 눌러 주세요.',
        retry: '다시 출력',
        retryReport: '다시 보내기',
        shellUnavailable: '이 단말에서는 라벨을 출력할 수 없습니다.',
        printerNone: '연결된 프린터가 없어 라벨을 출력할 수 없습니다.',
        gate: '이 단말은 라벨 출력이 허용되지 않았습니다. 관리자에게 「라벨 출력」을 켜 달라고 요청해 주세요.',
      },
    },
    /** 작업지시 마감 — 관리웹 W/O 마감과 같은 판정·입력을 현장에서 한다. 온라인에서만 된다. */
    woClose: {
      button: '작업지시 마감',
      title: (workOrderNo: string): string => `작업지시 마감 ${workOrderNo}`,
      loading: '마감할 작업지시를 확인하는 중입니다.',
      loadFailed: '작업지시를 불러오지 못했습니다. 연결을 확인하고 「다시 시도」를 눌러 주세요.',
      fields: {
        orderQty: '계획량',
        goodQty: '양품 누계',
        judgment: '판정',
        shortfallQty: '미달량',
        overageQty: '초과량',
        remainder: '잔량 처리',
        reason: '마감 사유',
        remarks: '소멸 사유(비고, 선택)',
      },
      judgments: { UNDER: '미달', NORMAL: '정상', OVER: '초과' },
      remainder: { CARRY_OVER: '이월', WRITE_OFF: '소멸' },
      /** 마감 사유 선택 칸의 회색 글(시안). */
      reasonPlaceholder: '사유를 선택하세요',
      reasonsLoading: '사유를 불러오는 중입니다.',
      reasonsFailed: '사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      reasonsEmpty: '고를 수 있는 사유가 없습니다. 관리자에게 사유 등록을 요청해 주세요.',
      /** 폐번될·마감되지 않은 LOT 묶음 — 제목 오른쪽에 건수, 아래 번호 상자. */
      voidedTitle: '폐번될 LOT',
      openTitle: '마감되지 않은 LOT',
      lotCount: (count: number): string => `${String(count)}건`,
      /** 경고 한 줄(사용자 지시 2026-11-16 시안 문구 그대로). */
      irreversible:
        '마감 후에는 취소할 수 없고 실적을 추가하거나 수량을 정정할 수도 없습니다. ERP 실적은 전송 대기열에 등록됩니다.',
      /**
       * 반제품 대조 대상 W/O 에서 반제품 투입 합이 실적 합보다 적을 때(피처 018 FR-008d · 시안 ⑤). 알리기만 하고 마감은
       * 막지 않는다 — 막는 곳은 최종 마감이다.
       */
      wipShortage: (shortage: string): string =>
        `반제품 투입이 실적보다 ${shortage} 적습니다. 자재 정산 전에 투입해 주세요.`,
      wipShortageDetail: (produced: string, input: string, operation: string): string =>
        `실적 ${produced}, 반제품 투입 ${input} (앞 공정 ${operation}). 마감은 그대로 할 수 있습니다.`,
      needRemainder: '미달이라 잔량 처리(이월 또는 소멸)를 골라야 마감할 수 있습니다.',
      needReason: '미달이나 초과라 사유를 골라야 마감할 수 있습니다.',
      judgmentMissing:
        '판정을 불러오지 못해 마감할 수 없습니다. 연결을 확인하고 「다시 시도」를 눌러 주세요.',
      openLotsChecking: '진행 중인 LOT 을 확인하는 중입니다. 확인이 끝나면 마감할 수 있습니다.',
      openLotsUnknown:
        '진행 중인 LOT 을 확인하지 못했습니다. 마감해도 진행 중인 LOT 은 그 상태로 남습니다.',
      uncheckedLots: (count: number): string =>
        `확인하지 못한 미완료 LOT ${String(count)}건이 더 있습니다. 마감해도 그 LOT 은 그 상태로 남습니다.`,
      sessions: {
        checking: '이 작업지시의 진행 중인 작업을 확인하는 중입니다.',
        loadFailed:
          '진행 중인 작업을 확인하지 못했습니다. 연결을 확인하고 「다시 시도」를 눌러 주세요.',
        blocked:
          '아래 작업이 끝나지 않아 마감할 수 없습니다. 끝낼 곳에서 작업을 종료한 뒤 다시 눌러 주세요.',
        listLabel: '끝나지 않은 작업',
        terminal: '단말',
        worker: '작업자',
        state: '작업 상태',
        where: '끝낼 곳',
        RUNNING: '진행',
        STOPPED: '중단',
        unknown: '확인할 수 없음',
        workerValue: (name: string, workerNo: string): string => `${name}(${workerNo})`,
        here: (holdScreen: string): string => `이 단말의 「${holdScreen}」 화면`,
        other: (webMenu: string): string => `그 단말, 또는 관리웹 ${webMenu}의 강제 종료`,
      },
      endForbidden:
        '이 단말은 작업을 종료할 권한이 없어 마감하지 않았습니다. 관리자에게 관리웹에서 작업을 강제 종료해 달라고 요청해 주세요.',
      endNotFound:
        '이 단말의 진행 중인 작업을 찾지 못해 마감하지 않았습니다. 이미 끝났을 수 있으니 창을 닫고 다시 열어 주세요.',
      endedButNotClosed:
        '이 단말의 작업은 종료했지만 작업지시는 마감되지 않았습니다. 아래 까닭을 확인한 뒤 다시 눌러 주세요.',
      cancel: '취소',
      confirm: '마감',
      done: (workOrderNo: string): string =>
        `${workOrderNo}를 마감했습니다. 작업지시 목록으로 돌아갑니다.`,
      blocked: {
        denied: (webMenu: string, terminalMenu: string): string =>
          `이 단말은 작업지시 마감이 허용되지 않았습니다. 관리웹 ${webMenu}에서 마감하거나, 관리자에게 ${terminalMenu}에서 「작업지시 마감」을 켜 달라고 요청해 주세요.`,
        checking: '이 단말의 마감 권한을 확인하는 중입니다.',
        unavailable:
          '이 단말의 마감 권한을 확인하지 못했습니다. 연결을 확인하고 화면을 다시 열어 주세요.',
        offline: '연결이 끊겨 마감할 수 없습니다. 연결을 확인한 뒤 다시 눌러 주세요.',
        pending: (count: number): string =>
          `아직 보내지 못한 실적 ${String(count)}건이 있습니다. 실적이 모두 보내진 뒤 마감해 주세요.`,
        status:
          '이 작업지시는 아직 작업이 시작되지 않아 마감할 수 없습니다. 작업을 시작한 작업지시만 마감할 수 있습니다.',
        unidentified:
          '이 단말이나 공정을 확인하지 못해 마감할 수 없습니다. 관리자에게 단말 등록과 공정 매핑을 확인해 달라고 요청해 주세요.',
        cancelled: '취소된 작업지시는 마감할 수 없습니다.',
      },
      endFailed:
        '이 단말의 작업을 종료하지 못해 마감하지 않았습니다. 연결을 확인하고 다시 눌러 주세요.',
    },
    /** 목표에 못 미친 LOT 을 마감할 때 — 서버가 사유를 필수로 받는다. */
    underReason: {
      title: '미달 사유',
      /** 창 위 숫자 두 칸(사용자 지시 2026-11-16 시안 「LOT 수량 10 EA | 생산 실적 1 EA」). */
      lotQty: 'LOT 수량',
      actualQty: '생산 실적',
      cancel: '취소',
      loading: '미달 사유를 불러오는 중입니다.',
      loadFailed: '미달 사유를 불러오지 못했습니다.',
      empty: '고를 수 있는 미달 사유가 없습니다.',
    },
    /**
     * 작업 세션 자동 종료 — 마지막 LOT 을 마감해 더 생산할 것이 남지 않았을 때 닫는다.
     *
     * ⛔ **잘 닫힌 것을 알리는 문구는 두지 않는다**(사용자 지시 2026-09-16). 그 자리에는 이미
     *    `currentLot.none` 이 서 있고, 성공 안내를 얹으면 같은 사건이 두 줄로 겹친다. 여기 남는
     *    것은 **어긋났을 때 할 일을 말하는 문구**뿐이다.
     *
     * ⛔ **서버 오류 원문을 그대로 쓰지 않는다.** 작업자에게는 「다음에 무엇을 하면 되는가」만
     *    말한다 — 실패했을 때 손으로 닫을 자리가 작업 중단 화면이라는 것이 그 「다음」이다.
     */
    session: {
      /** 다시 시도해서 풀릴 수 있는 실패 — 무엇을 하면 되는지까지 적는다. */
      failed: '작업을 종료하지 못했습니다. 다시 시도해 주세요.',
      /**
       * ⛔ **다시 눌러도 풀리지 않는 실패.** 재시도는 같은 요청을 그대로 다시 보내므로 서버가
       * 상태·권한·대상 때문에 거절한 것이면 답이 같다 — 재시도 대신 «갈 곳»을 말한다.
       */
      unrecoverable: '작업을 종료할 수 없습니다. [작업 중단] 화면에서 작업 상태를 확인해 주세요.',
      retry: '작업 종료 재시도',
      /**
       * 권한이 «거부»된 경우에만 쓴다. ⛔ 조회 중·조회 실패·단말 미식별에 이 문구를 쓰지
       * 않는다 — 그것은 «모른다»이지 «없다»가 아니라, 권한 있는 단말에 「권한 없음」이 뜬다.
       */
      denied: '이 단말은 이 공정의 작업 완료 권한이 없습니다. 작업은 종료하지 않고 둡니다.',
      offline: '연결이 끊겨 작업을 종료하지 못했습니다. 연결된 뒤 다시 시도해 주세요.',
    },
    gate: {
      input: '이 단말은 생산 실적 입력을 사용할 수 없습니다.',
      print: '이 단말은 라벨 출력을 사용할 수 없습니다.',
      complete: '이 단말은 LOT 마감을 사용할 수 없습니다.',
      unknown: '단말 기능 구성을 확인할 수 없습니다.',
    },
    retry: '다시 시도',
    close: '닫기',
    /** 맨 오른쪽 키패드 구획(#295 규칙 8) — 양품·불량 수량이 같은 키패드를 쓴다. */
    keypad: {
      title: '입력',
      unit: (uom: string): string => `단위 ${uom}`,
    },
  },

  /** 생산 작업 「퍼지」 탭(사용자 결정 2026-12-11 · 서버 계약 12-11). 퍼지는 이 W/O 에 남은 LOT 양에서 빠진다. */
  purge: {
    lots: '수지 LOT',
    lotsHint: '이 작업지시로 나온 자재 LOT',
    lotsEmpty: '이 작업지시로 나온 자재 LOT 이 없습니다',
    lotsFailed: '자재 LOT 을 불러오지 못했습니다',
    left: (qty: string, uom: string): string => `남은 양 ${qty} ${uom}`,
    entry: '퍼지 입력',
    reason: '퍼지 사유',
    reasonsEmpty: '등록된 퍼지 사유가 없습니다. 관리자에게 사유 등록을 요청하세요.',
    qty: '퍼지량',
    pickLot: '왼쪽에서 LOT 을 고르세요',
    over: (qty: string, uom: string): string => `남은 양(${qty} ${uom})보다 많습니다`,
    keypadTarget: '퍼지량',
    submit: '퍼지 등록',
    saved: '퍼지를 등록했습니다',
    history: '이 작업지시 퍼지',
    historyEmpty: '등록한 퍼지가 없습니다',
    historyFailed: '퍼지 기록을 불러오지 못했습니다',
    total: (qty: string, uom: string): string => `합계 ${qty} ${uom}`,
    columns: { at: '시각', lot: 'LOT', reason: '사유', qty: '퍼지량' },
    cancel: '취소',
    cancelled: '취소됨',
    cancelDone: '퍼지를 취소했습니다',
    cancelTitle: '퍼지 취소',
    cancelBody: (lotNo: string, qty: string): string =>
      `${lotNo} 의 퍼지 ${qty} 을 취소합니다. 남은 양이 그만큼 돌아옵니다.`,
    cancelConfirm: '퍼지 취소',
    cancelKeep: '닫기',
    errors: {
      exceeded: (qty: string): string =>
        `남은 양보다 많습니다. 지금 퍼지할 수 있는 양은 ${qty} 입니다.`,
      locked: '마감된 작업지시이거나 이미 취소된 퍼지라 처리할 수 없습니다.',
    },
  },
  entry: {
    workOrderLabel: '작업지시',
    itemLabel: '품목',
    workerLabel: '사번',
    /**
     * 작업지시 없이 들어왔을 때 — **다음 행동까지 말한다**(#1151).
     *
     * ⚠ 공통 [화면 이동](G-34)은 작업지시를 싣지 않는다 — 설계가 정한 것은 「고르면 그 화면으로
     *   이동」까지다. 그 길로 들어오면 모든 값이 비는데, 이유와 할 일을 말하지 않으면 고장처럼
     *   보인다. 문장은 `work-hold-register` 와 같은 꼴로 맞춘다.
     */
    missingWorkOrder:
      '작업지시를 받지 못해 실적을 등록할 수 없습니다. 작업지시 목록에서 작업지시를 고른 뒤 들어와 주세요.',
    loadFailed: '작업지시를 불러오지 못했습니다.',
  },

  /** 단말 기능 구성 판정. 「확인할 수 없다」와 「권한이 없다」를 다르게 말한다. */
  gate: {
    checking: '실적 입력 권한을 확인하는 중입니다.',
    denied: '이 단말은 이 공정의 실적 입력 권한이 없습니다. 담당자에게 문의해 주세요.',
    unavailable: '실적 입력 권한을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    unidentified: '단말이 확인되지 않아 실적을 등록할 수 없습니다.',
    retry: '다시 시도',
  },

  /** 연결 상태와 미동기 건수 — 상시 표시가 필수 요건이다(공유계약 C-1). */
  sync: {
    pending: (count: number) => `미전송 ${String(count)}건`,
  },

  lot: {
    sectionLabel: '대상 LOT',
    lotLabel: '대상 LOT',
    itemLabel: '제품',
    change: '변경',
    select: '선택',
    empty: '이 작업지시에 대상 LOT 이 없습니다.',
    loadFailed: '대상 LOT 을 불러오지 못했습니다.',
  },

  quantity: {
    sectionLabel: '실적 입력',
    goodQtyLabel: '양품 수량',
    remarksLabel: '비고',
    keypadLabel: '수량 키패드',
    quickAdd: (step: number) => `＋${String(step)}`,
  },

  /**
   * 초과 생산은 허용이다 — **막지도, 되묻지도 않고 «말한다»**(✓확정 QA #27 · 사용자 결정
   * 2026-09-11).
   *
   * ⭐ 설계가 정한 것은 「초과 달성으로 **표시**하고 허용한다」까지다(`P-02-06` §5-4). 낱말을
   * 그 문서에서 그대로 가져온다.
   *
   * ⛔ **확인 팝업을 세우지 않는다.** 되묻는 형태의 근거로 `P-02-04` §6 이 적혀 있었으나,
   * 고정본의 그 절은 API 매핑이고 초과 조항이 없다 — 없는 근거였다. 되묻는 손짓은 정상
   * 작업마다 한 번씩 늘어나는데, 초과가 허용인 이상 그 손짓이 막아 주는 것도 없다.
   *
   * ⛔ **「지시」라고 적지 않는다** — 뒤 숫자에 그 낱말을 덧대 읽기 어려워진 지적이 두 번
   * 있었다(아래 `quantity.remaining` 머리말). 이 화면이 재는 축은 잔여다.
   */
  overrun: {
    notice: (over: string, remaining: string) =>
      `잔량 ${remaining}보다 ${over} 많습니다. 초과 생산도 등록할 수 있습니다.`,
    /** 잔량이 0인 지시. 「잔량 0보다 …」는 뺄셈처럼 읽힌다. 숫자를 빼고 사실만 적는다. */
    noticeNoRemaining: '이 작업지시에 잔량이 없습니다. 초과 생산도 등록할 수 있습니다.',
    /**
     * 이 LOT 의 기준 수량보다 많이 쳤다 — 한 LOT 에 작업지시 전량을 넣는 잘못 입력을 알린다. 막지 않는다(QA #27).
     * 작업지시 잔량을 넘는 안내(`notice`)가 서 있으면 이 줄은 두지 않는다(알림은 한 자리에 하나).
     */
    lotExcess: (over: string, planned: string) =>
      `이 LOT 기준 수량 ${planned}보다 ${over} 많습니다.`,
    /** 양품 누계가 지시 수량에 이르렀다. 서버의 완료 판정(정상, 초과)이 근거다. 칩 이름이다(C-21). */
    achieved: '계획량 달성',
    /** 음수 대신 넘은 양을 칩으로 보인다(C-21). */
    achievedOver: (over: string): string => `초과 달성 ${over}`,
  },

  actions: {
    save: '저장',
    /*
     * ⚠ **「취소」가 아니라 「다시 입력」이다**(사용자 결정 2026-09-07). 스펙 §3·§5-2 는 이 자리를
     *    「취소」로 적었지만, 같은 일을 하는 자리를 다른 POP 화면 셋이 「다시 입력」으로 부른다
     *    (`P-04-03`·`P-05-01`·`P-05-02` — 그쪽 스펙이 그렇게 적었다). 낱말이 화면마다 갈리면
     *    같은 단말을 쓰는 작업자가 둘을 다른 조작으로 읽는다. **요청서로 알렸다.**
     *
     * ⛔ 이 조작은 **화면 안의 입력을 비우는 것**이지 저장된 것을 무르는 것이 아니다 —
     *    「취소」는 후자로 읽힐 여지가 있어 바꾼 쪽이 뜻에도 가깝다.
     */
    cancel: '다시 입력',
  },

  save: {
    successTitle: '실적을 저장했습니다',
    /** 오프라인이어도 즉시 성공이다 — 큐에 담긴 사실을 함께 말한다(C-1 #2·#4). */
    queuedBody: '연결되면 자동으로 보냅니다.',
    failTitle: '실적을 저장하지 못했습니다',
    /** 저장 후 분기 — 잔여가 남으면 이어서, 0 이면 LOT 완료로. */
    continueBody: '잔여량이 남아 있습니다. 이어서 입력해 주세요.',
    lotDoneTitle: '이 LOT 의 잔여량이 없습니다',
    lotDoneBody: '생산LOT 완료 처리로 넘어가 주세요.',
  },
} as const;
