export const productionResult = {
  title: '생산 작업',

  flow: {
    work: {
      enteredResult: '입력한 실적',
      enteredGood: (qty: string, uom: string): string =>
        `양품 ${qty}${uom === '' ? '' : ` ${uom}`}`,
      untypedDefect: '유형 없음',
      correctionRereading: '정정한 LOT 수량을 확인하는 중입니다.',
      correctionRereadFailed:
        '정정한 LOT 수량을 불러오지 못했습니다. 다시 시도해 주세요. 수량을 불러오기 전에는 라벨에 수량이 인쇄되지 않습니다.',
      enteredDefect: (qty: string, uom: string): string =>
        `불량 ${qty}${uom === '' ? '' : ` ${uom}`}`,
      extraInput: {
        action: '추가 투입',
        title: '추가 투입',
        lead: (workOrderNo: string): string => `${workOrderNo}에 자재를 추가 투입하시겠습니까?`,
        note: '자재 투입 화면으로 이동합니다.',
        confirm: '추가 투입',
        cancel: '취소',
      },
      workOrderProgress: 'W/O 전체 진행',
      stepsLabel: 'LOT 작업 단계',
      inputTitle: '실적 입력',
      lotStep: (round: number, label: string): string => `LOT ${String(round)} ${label}`,
      steps: { input: '수량 입력', defect: '불량 등록', scan: '라벨 스캔' },
      toGood: '이전',
      goodOfPlan: '양품 수량 / 계획 수량',
      noLot: '생산 가능한 LOT이 없어 불량 등록만 가능합니다.',
      planReachedAddLot: '계획 수량을 다 채웠습니다. 더 만들려면 LOT을 추가하세요.',
      addLot: 'LOT 추가',
      planReachedNoLot:
        '계획 수량을 달성했고 생산 가능한 LOT이 없습니다. W/O 마감 또는 불량 등록만 가능합니다.',
      finishedNoLot: '생산 가능한 LOT이 없습니다. W/O 마감 또는 불량 등록만 가능합니다.',
      noWorkOrder: 'W/O가 지정되지 않았습니다.',
      noWorkOrderHint: 'W/O 목록에서 W/O를 선택해 주세요.',
      planReached: '계획 수량을 달성했습니다. W/O를 마감할 수 있습니다.',
      printerNone: '프린터 미연결',
      printerUnknown: '프린터 확인 불가',
      closed: 'W/O 마감이 완료되었습니다.',
      resultOnly: {
        title: '실적 입력 완료',
        body: '이 단말은 실적 입력만 합니다. 자재 투입 스캔은 투입 단말에서 합니다.',
      },
    },
    next: {
      noWorkOrder: 'W/O가 지정되지 않았습니다. W/O 목록에서 W/O를 선택해 주세요',
      noWorker: '사번을 입력해 주세요',
      notStarted: '작업을 시작한 W/O에만 실적을 입력할 수 있습니다. 먼저 작업을 시작해 주세요',
      queued: '실적을 단말에 저장했습니다. 연결되면 자동 전송되고 LOT 라벨이 발행됩니다',
      saving: '실적을 저장하고 있습니다',
      issuing: 'LOT 라벨을 발행하고 있습니다',
      completing: 'LOT을 마감하고 있습니다',
      completed: '다음 LOT을 불러오고 있습니다',
      shell: 'POP 프로그램의 인쇄 기능을 확인할 수 없습니다. 관리자에게 알려 주세요',
      printer:
        '이 단말에 LOT 라벨 프린터가 연결되지 않아 실적을 확정할 수 없습니다. 관리자에게 알려 주세요',
      printerUnknown:
        'LOT 라벨 프린터를 확인하지 못했습니다. 연결을 확인한 뒤 화면을 다시 열어 주세요',
      tagUnknown: '인식표 대상인지 확인할 수 없습니다. 연결을 확인한 뒤 화면을 다시 열어 주세요',
      tag: '인식표를 모두 인쇄해야 LOT 라벨을 인쇄할 수 있습니다. 관리자에게 알려 주세요',
      defectDuplicate: '같은 불량 유형이 두 행에 있습니다. 한 행을 삭제해 주세요',
    },
    carried: {
      loading: '앞 교대가 채운 수량을 확인하는 중입니다.',
      loadFailed: '앞 교대가 채운 수량을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
      belowCarried: (qty: string): string =>
        `앞 교대가 이미 ${qty}를 채웠습니다. LOT에 들어 있는 전체 수량을 입력해 주세요.`,
      refill: (filled: string, added: string, total: string): string =>
        `이 LOT에는 이미 ${filled}가 담겨 있습니다. 저장하면 ${added}를 더해 모두 ${total}가 됩니다.`,
      belowRefill: (qty: string): string =>
        `이 LOT에는 이미 ${qty}가 담겨 있습니다. LOT에 들어 있는 전체 수량을 입력해 주세요.`,
    },
    rounds: {
      title: 'LOT별 현황',
      progress: (done: number, total: number): string => `마감 ${String(done)} / ${String(total)}`,
      round: 'No.',
      planned: 'LOT 크기',
      good: '양품',
      defect: '불량',
      state: '상태',
      enteredAt: '입력 일시',
      states: { done: '마감', current: '진행', waiting: '대기', voided: '폐번' },
      unassigned: 'LOT 없이 등록한 불량',
      empty: 'LOT이 없습니다.',
      loadFailed: 'LOT을 불러오지 못했습니다.',
      left: (count: number): string => `남은 LOT ${String(count)}개`,
    },
    currentLot: {
      current: '현재 LOT',
      unreliable: (lotNos: string): string =>
        `현재 LOT을 하나로 확정하지 못했습니다(LOT ${lotNos}). 다른 LOT에 실적이 등록되지 않도록 입력을 잠갔습니다. 관리자에게 알려 주세요.`,
      loadFailed: '현재 LOT을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
    },
    lotResize: {
      open: '변경',
      title: 'LOT 크기 변경',
      current: '지금 LOT 크기',
      next: '새 LOT 크기',
      submit: '변경',
      effect: (round: number, before: number, after: number, size: string): string =>
        before === after
          ? `LOT ${String(round)}부터 남은 LOT ${String(after)}개의 크기가 ${size}로 바뀝니다.`
          : `LOT ${String(round)}부터 크기가 ${size}로 바뀌고, 남은 LOT이 ${String(before)}개에서 ${String(after)}개로 바뀝니다.`,
      belowFilled: (filled: string): string =>
        `이미 채운 수량이 ${filled}입니다. 그보다 작게 바꿀 수 없습니다.`,
      failed: 'LOT 크기를 바꾸지 못했습니다. 다시 시도해 주세요.',
    },
    quantity: {
      actual: '양품 수량',
      planned: (qty: string): string => `LOT 크기 ${qty}`,
      invalid: '0보다 큰 수량을 입력해 주세요.',
    },
    defects: {
      title: '불량 수량',
      padTitle: (name: string): string =>
        name.endsWith('불량') ? `${name} 수량` : `${name} 불량 수량`,
      add: '불량 추가',
      row: (index: number): string => `불량 ${String(index)}`,
      type: '불량 유형',
      major: '불량 분류',
      search: '불량 유형 검색',
      qty: '수량',
      cumulative: (qty: string): string => `누적 ${qty}`,
      remove: (label: string): string => `${label} 삭제`,
      noProcess: '공정이 없는 W/O라 전체 불량 유형이 표시됩니다.',
      unlinked: '이 공정에 연결된 불량 유형이 없어 전체 불량 유형이 표시됩니다.',
      emptyRows: '등록한 불량이 없습니다',
      cancel: '취소',
      loading: '불량 유형을 불러오는 중입니다.',
      loadFailed: '불량 유형을 불러오지 못했습니다.',
      empty: '이 공정에 정해진 불량 유형이 없습니다.',
      saveOnly: '불량 등록',
      confirmTitle: '불량 등록',
      confirmLead: '다음 불량을 등록하시겠습니까?',
      confirmNote: '불량 등록 시 LOT 라벨은 인쇄되지 않습니다.',
      confirmSave: '등록',
      saved: '불량을 등록했습니다.',
      queued: '불량을 단말에 저장했습니다. 연결되면 자동 전송됩니다.',
    },
    tag: {
      title: '인식표',
      issued: '인쇄한 인식표',
      count: (count: number) => `${String(count)}개`,
      issueMissing: (count: number) => `부족한 인식표 ${String(count)}장 인쇄`,
      matched: '실제 생산 수량과 인식표 수가 일치합니다.',
      tooMany: '이미 인쇄한 인식표 수보다 생산 수량을 적게 입력할 수 없습니다.',
      summaryFailed: '인식표 발행 이력을 확인할 수 없어 LOT 라벨을 인쇄할 수 없습니다.',
      restoreDocuments: (count: number) => `발행 기록이 없는 인식표 ${String(count)}장 복구`,
      printIncomplete: (count: number) =>
        `인쇄 대기 또는 실패 인식표 ${String(count)}장을 확인해 재인쇄해 주세요.`,
      printOutcome: {
        PENDING: '인쇄 대기',
        SUCCEEDED: '인쇄 성공',
        FAILED: '인쇄 실패',
      },
      reissue: '선택한 인식표 재인쇄',
      reissueReason: '인식표 재인쇄 사유',
      reissueReasonPlaceholder: '사유를 선택하세요',
      reasonLoadFailed: '재인쇄 사유를 불러오지 못했습니다.',
      reasonEmpty: '선택할 수 있는 재인쇄 사유가 없어 재인쇄할 수 없습니다.',
      issuing: '인식표를 발행하고 있습니다.',
      printFailed: '인식표는 발행했지만 인쇄하지 못했습니다.',
      reportFailed:
        '인식표는 인쇄했지만 인쇄 결과를 전송하지 못했습니다. 재인쇄하지 말고 결과만 다시 전송해 주세요.',
      loadFailed: '인식표를 확인할 수 없어 LOT 라벨을 인쇄할 수 없습니다.',
      targetUnknown: '인식표 대상인지 확인할 수 없어 인쇄할 수 없습니다.',
      printerUnavailable: '인식표를 지원하는 프린터가 없습니다.',
    },
    output: {
      template: '생산 LOT 라벨',
      issue: 'LOT 라벨 인쇄',
      saveAndIssue: '저장 후 라벨 인쇄',
      reprint: 'LOT 라벨 재인쇄',
      retryIssue: '라벨 발행 다시 시도',
      retryPrint: '라벨 재인쇄',
      retryReport: '결과 다시 전송',
      printed: 'LOT 라벨을 인쇄했습니다. 라벨을 붙인 뒤 스캔해 주세요.',
      issueFailed: '실적은 저장했지만 LOT 라벨을 발행하지 못했습니다.',
      issueMissing: '이 LOT은 라벨이 발행되지 않았습니다. 라벨을 발행한 뒤 스캔해 주세요.',
      renditionFailed: 'LOT 라벨을 발행했지만 인쇄 데이터를 받지 못했습니다.',
      printFailed: 'LOT 라벨을 발행했지만 인쇄하지 못했습니다.',
      reportFailed:
        'LOT 라벨을 인쇄했지만 결과를 전송하지 못했습니다. 재인쇄하지 말고 결과만 다시 전송해 주세요.',
      legacyMismatch: '실적 없이 발행한 이전 라벨 이력이 있습니다.',
      shellUnavailable: 'POP 프로그램의 인쇄 기능을 확인할 수 없습니다.',
    },
    scan: {
      title: '라벨 스캔',
      label: 'LOT 번호',
      mismatch: (lotNo: string): string =>
        `방금 인쇄한 LOT 라벨이 아닙니다. ${lotNo} 라벨을 찾아 스캔해 주세요.`,
      completed: 'LOT을 마감했습니다.',
      failed: 'LOT을 마감하지 못했습니다. 같은 라벨을 다시 스캔해 주세요.',
      alreadyCompleted: '이미 마감된 LOT입니다. 현재 LOT 상태를 다시 불러옵니다.',
      noAllocation: '이 LOT에 저장된 실적이 없어 마감할 수 없습니다. 실적을 먼저 저장해 주세요.',
      workOrderClosed:
        '이 W/O는 이미 마감되어 LOT을 미달로 마감할 수 없습니다. 마감된 W/O는 다시 열거나 수량을 정정할 수 없습니다. 관리자에게 알려 주세요.',
    },
    overCheck: {
      title: '지시 수량 초과',
      lead: (order: string, projected: string, over: string): string =>
        `저장하면 누계가 ${projected}로 지시 수량 ${order}보다 ${over} 많아집니다. 저장할까요?`,
      save: '저장',
      cancel: '취소',
    },
    wipShortageCheck: {
      title: '반제품 부족',
      lead: (input: string, projected: string, shortage: string): string =>
        `반제품 투입은 ${input}인데 저장하면 실적이 ${projected}가 되어 ${shortage} 모자랍니다. 앞 공정 반제품을 먼저 투입해 주세요.`,
      ok: '확인',
    },
    materialShortageCheck: {
      title: '자재 부족',
      startTitle: '자재 부족 — 작업을 시작할 수 없습니다',
      inputLead:
        '투입 스캔한 자재가 모자라 저장할 수 없습니다. 자재를 투입 스캔한 뒤 다시 저장해 주세요.',
      lead: '이 W/O 가 가진 자재가 모자라 저장할 수 없습니다. 보충한 자재를 투입 스캔하거나 PDA 생산창고 출고로 이 W/O 에 올린 뒤 다시 저장해 주세요.',
      startLead:
        '이 W/O 의 자재가 제품 1개를 더 만들기에 모자랍니다. PDA 생산창고 출고나 POP 자재 넘김으로 이 W/O 에 자재를 올린 뒤 다시 시작해 주세요.',
      columns: { item: '자재', required: '필요', held: '보유', input: '투입', shortage: '부족' },
      goInput: '투입 스캔하러 가기',
      ok: '확인',
    },
    correction: {
      button: '수량 정정',
      title: (workOrderNo: string): string => `수량 정정 ${workOrderNo}`,
      lead: '원본 실적은 그대로 두고 정정 실적을 추가합니다. 입고, 포장, 출하, 제품 분할된 LOT은 해당 처리를 취소한 뒤 정정해 주세요.',
      pickLabel: '정정할 실적',
      pickHint: '정정하거나 취소할 실적을 선택해 주세요.',
      truncated: (count: number): string => `최근 ${String(count)}건만 보입니다.`,
      loading: '실적을 불러오는 중입니다.',
      loadFailed: '실적을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
      empty: '정정할 실적이 없습니다.',
      columns: { sequence: '순번', occurredAt: '입력 시각', goodQty: '양품', defectQty: '불량' },
      correctedChip: '정정본',
      cancelledChip: '취소됨',
      pick: (sequence: number): string => `순번 ${String(sequence)} 실적 선택`,
      selected: (sequence: number, occurredAt: string): string =>
        `순번 ${String(sequence)}, ${occurredAt}`,
      fields: {
        goodQty: '양품',
        defects: '불량',
        lot: '양품 LOT',
        reason: '정정 사유',
        note: '내용',
      },
      defects: {
        add: '불량 추가',
        type: '불량 유형',
        qty: '불량 수량',
        choose: '유형을 선택하세요',
        row: (index: number): string => `불량 ${String(index)}행`,
        remove: (row: string): string => `${row} 삭제`,
        empty: '불량이 없습니다.',
        loadFailed: '불량 유형을 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
        untyped: '유형이 없는 불량이 있습니다. 불량을 수정하려면 해당 행의 유형도 선택해 주세요.',
      },
      before: (qty: string): string => `입력값 ${qty}`,
      lotHint: '양품이 없던 실적입니다. 정정한 양품을 등록할 LOT을 선택해 주세요.',
      newLot: '새 LOT',
      lotPlaceholder: 'LOT 을 선택하세요',
      lotsLoading: 'LOT 을 불러오는 중입니다.',
      lotsFailed: 'LOT 을 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      lotsEmpty: '양품을 등록할 LOT이 없습니다. 관리자에게 LOT 발행을 요청해 주세요.',
      notePlaceholder: '정정 내용을 입력하세요',
      noteRequiredHint: '사유가 기타이면 내용을 입력해야 정정할 수 있습니다.',
      reasonPlaceholder: '사유를 선택하세요',
      reasonsLoading: '사유를 불러오는 중입니다.',
      reasonsFailed: '사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      reasonsEmpty: '선택할 수 있는 사유가 없습니다. 관리자에게 사유 등록을 요청해 주세요.',
      errors: {
        qty: '0 이상의 수량을 입력해 주세요.',
        reason: '정정 사유를 선택해 주세요.',
        note: '사유가 기타이면 내용을 입력해 주세요.',
        lot: '양품을 등록할 LOT을 선택해 주세요.',
        defects:
          '불량 행마다 유형과 0보다 큰 수량을 입력하고, 같은 유형은 한 행으로 입력해 주세요.',
      },
      failTitle: '정정하지 못했습니다.',
      back: '이전',
      next: '다음',
      cancel: '취소',
      submit: '정정',
      close: '닫기',
      done: '수량을 정정했습니다.',
      doneDetail: (good: string, defect: string): string => `양품 ${good}, 불량 ${defect}`,
      cancelResult: {
        button: '실적 취소',
        lead: '이 실적을 취소할까요? 취소한 실적은 되살릴 수 없으니 필요하면 새로 입력해 주세요.',
        reason: '취소 사유',
        notePlaceholder: '취소 내용을 입력하세요',
        noteRequiredHint: '사유가 기타이면 내용을 입력해야 취소할 수 있습니다.',
        submit: '실적 취소',
        failTitle: '취소하지 못했습니다.',
        done: '실적을 취소했습니다.',
      },
      blocked: {
        denied: (terminalMenu: string): string =>
          `이 단말은 실적 입력이 허용되지 않아 수량을 정정할 수 없습니다. 관리자에게 ${terminalMenu}에서 실적 입력 기능을 켜 달라고 요청해 주세요.`,
        checking: '이 단말의 실적 입력 권한을 확인하는 중입니다.',
        unavailable:
          '이 단말의 실적 입력 권한을 확인하지 못했습니다. 연결을 확인하고 화면을 다시 열어 주세요.',
        unidentified:
          '이 단말이나 공정을 확인하지 못해 수량을 정정할 수 없습니다. 관리자에게 단말 등록과 사용 공정을 확인해 달라고 요청해 주세요.',
        offline: '연결이 끊겨 수량을 정정할 수 없습니다. 연결을 확인한 뒤 다시 눌러 주세요.',
        pending: (count: number): string =>
          `전송 대기 실적 ${String(count)}건이 있습니다. 모두 전송된 뒤 정정해 주세요.`,
      },
      reprint: {
        title: 'LOT 라벨 재인쇄',
        lead: '붙어 있는 LOT 라벨의 수량이 바뀌었으면 정정한 수량으로 재인쇄해 주세요.',
        lot: 'LOT',
        lotPlaceholder: 'LOT 을 선택하세요',
        lotsEmpty: '라벨을 재인쇄할 LOT이 없습니다.',
        zeroed: (lotNos: string): string =>
          `수량이 0이 된 LOT ${lotNos}의 라벨은 떼어 폐기해 주세요.`,
        qty: (qty: string): string => `라벨 수량 ${qty}`,
        qtyChecking: '정정한 LOT 수량을 확인하는 중입니다.',
        qtyFailed: '정정한 LOT 수량을 불러오지 못해 라벨을 인쇄할 수 없습니다. 다시 시도해 주세요.',
        reason: '재인쇄 사유',
        reasonPlaceholder: '사유를 선택하세요',
        reasonsFailed: '재인쇄 사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
        button: '라벨 재인쇄',
        sending: '라벨을 인쇄하는 중입니다.',
        printed: 'LOT 라벨을 재인쇄했습니다.',
        failed: (reason: string): string => `라벨을 인쇄하지 못했습니다. ${reason}`,
        reportFailed:
          '라벨은 인쇄했지만 인쇄 결과를 전송하지 못했습니다. 결과를 다시 전송해 주세요.',
        retry: '재인쇄',
        retryReport: '다시 전송',
        shellUnavailable: '이 단말에서는 라벨을 인쇄할 수 없습니다.',
        printerNone: '연결된 프린터가 없어 라벨을 인쇄할 수 없습니다.',
        gate: '이 단말은 라벨 인쇄가 허용되지 않았습니다. 관리자에게 라벨 인쇄 기능을 켜 달라고 요청해 주세요.',
      },
    },
    woClose: {
      button: 'W/O 마감',
      title: (workOrderNo: string): string => `W/O 마감 ${workOrderNo}`,
      loading: '마감할 W/O를 확인하는 중입니다.',
      loadFailed: 'W/O를 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
      fields: {
        orderQty: '계획 수량',
        goodQty: '양품 누계',
        judgment: '판정',
        shortfallQty: '미달 수량',
        overageQty: '초과 수량',
        remainder: '잔량 처리',
        reason: '마감 사유',
        remarks: '소멸 사유(비고, 선택)',
        directReason: '직접 입력',
      },
      judgments: { UNDER: '미달', NORMAL: '정상', OVER: '초과' },
      remainder: { CARRY_OVER: '이월', WRITE_OFF: '소멸' },
      reasonPlaceholder: '사유를 선택하세요',
      reasonsLoading: '사유를 불러오는 중입니다.',
      reasonsFailed: '사유를 불러오지 못했습니다. 연결을 확인하고 창을 다시 열어 주세요.',
      reasonsEmpty: '선택할 수 있는 사유가 없습니다. 관리자에게 사유 등록을 요청해 주세요.',
      reasonSuggested: '수량과 날짜로 골랐습니다. 다르면 바꿔 주세요.',
      voidedTitle: '폐번될 LOT',
      openTitle: '마감되지 않은 LOT',
      lotCount: (count: number): string => `${String(count)}건`,
      irreversible:
        '마감 후에는 취소할 수 없고 실적을 추가하거나 수량을 정정할 수도 없습니다. ERP 실적은 전송 대기에 등록됩니다.',
      uninput: (count: number): string =>
        `출고 후 투입하지 않은 자재가 ${String(count)}종 있습니다. 마감은 진행할 수 있습니다.`,
      wipShortage: (shortage: string): string =>
        `반제품 투입이 실적보다 ${shortage} 적습니다. 자재 사용을 확정하기 전에 투입해 주세요.`,
      wipShortageDetail: (produced: string, input: string, operation: string): string =>
        `실적 ${produced}, 반제품 투입 ${input} (앞 공정 ${operation}). 마감은 진행할 수 있습니다.`,
      needReason: '미달 또는 초과이므로 사유를 선택해야 마감할 수 있습니다.',
      needDirectReason: '사유를 입력해야 마감할 수 있습니다.',
      directReason: '직접 입력',
      fill: {
        label: '채우던 LOT에 들어 있는 수량',
        help: '채우던 LOT이 없으면 0을 입력하세요.',
        lot: (position: number | null, size: string): string =>
          position === null ? `LOT 크기 ${size}` : `LOT ${String(position)}, 크기 ${size}`,
        checking: '채우던 LOT을 확인하는 중입니다.',
        checkingQty: '입력한 수량을 확인하는 중입니다.',
        loadFailed: '채우던 LOT을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
        needQty: '채우던 LOT에 들어 있는 수량을 입력해야 마감할 수 있습니다.',
        belowCarried: (qty: string): string =>
          `앞 교대가 이미 ${qty}를 채웠습니다. LOT에 들어 있는 전체 수량을 입력해 주세요.`,
        full: (size: string): string =>
          `LOT 크기 ${size}를 다 채웠습니다. 실적 입력에서 라벨을 먼저 인쇄한 뒤 마감하세요.`,
        shortage: '투입한 자재가 모자라 이 수량을 저장할 수 없습니다.',
        changed: '그사이 LOT 상태가 바뀌었습니다. 수량을 확인하고 다시 마감해 주세요.',
        savedNotClosed:
          '수량은 저장했지만 W/O는 마감되지 않았습니다. 내용을 확인하고 다시 마감해 주세요.',
      },
      judgmentMissing:
        '판정을 불러오지 못해 마감할 수 없습니다. 연결을 확인하고 다시 시도해 주세요.',
      openLotsChecking: '진행 중인 LOT을 확인하는 중입니다. 확인이 완료되면 마감할 수 있습니다.',
      openLotsUnknown:
        '진행 중인 LOT 을 확인하지 못했습니다. 마감해도 진행 중인 LOT 은 그 상태로 남습니다.',
      uncheckedLots: (count: number): string =>
        `확인하지 못한 미완료 LOT ${String(count)}건이 더 있습니다. 마감해도 그 LOT 은 그 상태로 남습니다.`,
      sessions: {
        checking: '이 W/O의 진행 중인 작업을 확인하는 중입니다.',
        loadFailed: '진행 중인 작업을 확인하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
        blocked:
          '아래 작업이 종료되지 않아 마감할 수 없습니다. 종료 위치에서 작업을 종료한 뒤 다시 마감해 주세요.',
        listLabel: '종료되지 않은 작업',
        terminal: '단말',
        worker: '작업자',
        state: '작업 상태',
        where: '종료 위치',
        RUNNING: '진행',
        STOPPED: '중단',
        unknown: '확인할 수 없음',
        workerValue: (name: string, workerNo: string): string => `${name}(${workerNo})`,
        here: (holdScreen: string): string => `이 단말의 ${holdScreen} 화면`,
        other: (webMenu: string): string => `해당 단말 또는 관리웹 ${webMenu}에서 강제 종료`,
      },
      endForbidden:
        '이 단말은 작업을 종료할 권한이 없어 마감하지 않았습니다. 관리자에게 관리웹에서 작업을 강제 종료해 달라고 요청해 주세요.',
      endNotFound:
        '이 단말의 진행 중인 작업을 찾지 못해 마감하지 않았습니다. 이미 종료되었을 수 있습니다. 창을 닫고 다시 열어 주세요.',
      endedButNotClosed:
        '이 단말의 작업은 종료했지만 W/O는 마감되지 않았습니다. 아래 사유를 확인한 뒤 다시 마감해 주세요.',
      cancel: '취소',
      confirm: '마감',
      done: (workOrderNo: string): string =>
        `${workOrderNo} W/O를 마감했습니다. W/O 목록으로 이동합니다.`,
      blocked: {
        denied: (webMenu: string, terminalMenu: string): string =>
          `이 단말은 W/O 마감이 허용되지 않았습니다. 관리웹 ${webMenu}에서 마감하거나, 관리자에게 ${terminalMenu}에서 W/O 마감 기능을 켜 달라고 요청해 주세요.`,
        checking: '이 단말의 마감 권한을 확인하는 중입니다.',
        unavailable:
          '이 단말의 마감 권한을 확인하지 못했습니다. 연결을 확인하고 화면을 다시 열어 주세요.',
        offline: '연결이 끊겨 마감할 수 없습니다. 연결을 확인한 뒤 다시 눌러 주세요.',
        pending: (count: number): string =>
          `전송 대기 실적 ${String(count)}건이 있습니다. 모두 전송된 뒤 마감해 주세요.`,
        unregisteredInputs: (count: number): string =>
          `등록하지 않은 투입 ${String(count)}건이 있습니다. 투입 화면에서 등록하거나 취소한 뒤 마감해 주세요.`,
        unsentInputs: (count: number): string =>
          `전송 대기 투입 ${String(count)}건이 있습니다. 투입 화면을 열어 모두 전송한 뒤 마감해 주세요.`,
        status:
          '이 W/O는 아직 작업이 시작되지 않아 마감할 수 없습니다. 작업을 시작한 W/O만 마감할 수 있습니다.',
        unidentified:
          '이 단말이나 공정을 확인하지 못해 마감할 수 없습니다. 관리자에게 단말 등록과 사용 공정을 확인해 달라고 요청해 주세요.',
        cancelled: '취소된 W/O는 마감할 수 없습니다.',
      },
      endFailed:
        '이 단말의 작업을 종료하지 못해 마감하지 않았습니다. 연결을 확인하고 다시 눌러 주세요.',
    },
    underReason: {
      title: '미달 사유',
      lotQty: 'LOT 수량',
      actualQty: '생산 실적',
      cancel: '취소',
      loading: '미달 사유를 불러오는 중입니다.',
      loadFailed: '미달 사유를 불러오지 못했습니다.',
      empty: '선택할 수 있는 미달 사유가 없습니다.',
    },
    session: {
      failed: '작업을 종료하지 못했습니다. 다시 시도해 주세요.',
      unrecoverable: '작업을 종료할 수 없습니다. 작업 중단 화면에서 작업 상태를 확인해 주세요.',
      retry: '작업 종료 재시도',
      denied: '이 단말은 이 공정의 작업 완료 권한이 없습니다. 작업은 종료되지 않습니다.',
      offline: '연결이 끊겨 작업을 종료하지 못했습니다. 연결된 뒤 다시 시도해 주세요.',
    },
    gate: {
      input: '이 단말은 생산 실적 입력을 사용할 수 없습니다.',
      print: '이 단말은 라벨 인쇄를 사용할 수 없습니다.',
      complete: '이 단말은 LOT 마감을 사용할 수 없습니다.',
      unknown: '단말 기능 구성을 확인할 수 없습니다.',
    },
    retry: '다시 시도',
    close: '닫기',
    keypad: {
      title: '입력',
    },
  },

  purge: {
    lots: '수지 LOT',
    lotsHint: '이 W/O로 출고된 자재 LOT',
    lotsEmpty: '이 W/O로 출고된 자재 LOT이 없습니다',
    lotsFailed: '자재 LOT 을 불러오지 못했습니다',
    left: (qty: string, uom: string): string => `잔량 ${qty} ${uom}`,
    entry: '퍼지 입력',
    reason: '퍼지 사유',
    reasonsEmpty: '등록된 퍼지 사유가 없습니다. 관리자에게 사유 등록을 요청해 주세요.',
    qty: '퍼지 수량',
    pickLot: '왼쪽에서 LOT을 선택해 주세요',
    over: (qty: string, uom: string): string => `잔량(${qty} ${uom})보다 많습니다`,
    keypadTarget: '퍼지 수량',
    submit: '퍼지 등록',
    saved: '퍼지를 등록했습니다',
    history: '이 W/O 퍼지 내역',
    historyEmpty: '등록한 퍼지가 없습니다',
    historyFailed: '퍼지 기록을 불러오지 못했습니다',
    total: (qty: string, uom: string): string => `합계 ${qty} ${uom}`,
    columns: { at: '시각', lot: 'LOT', reason: '사유', qty: '퍼지 수량' },
    cancel: '취소',
    cancelled: '취소됨',
    cancelDone: '퍼지를 취소했습니다',
    cancelTitle: '퍼지 취소',
    cancelBody: (lotNo: string, qty: string): string =>
      `${lotNo}의 퍼지를 취소합니다 (${qty}). 취소한 수량만큼 잔량이 늘어납니다.`,
    cancelConfirm: '퍼지 취소',
    cancelKeep: '닫기',
    errors: {
      exceeded: (qty: string): string => `잔량보다 많습니다. 퍼지할 수 있는 수량은 ${qty}입니다.`,
      locked: '마감된 W/O이거나 이미 취소된 퍼지라 처리할 수 없습니다.',
    },
  },
  entry: {
    workOrderLabel: 'W/O',
    itemLabel: '품목',
    workerLabel: '사번',
    missingWorkOrder:
      'W/O를 받지 못해 실적을 등록할 수 없습니다. W/O 목록에서 W/O를 선택해 주세요.',
    loadFailed: 'W/O를 불러오지 못했습니다.',
  },

  gate: {
    checking: '실적 입력 권한을 확인하는 중입니다.',
    denied: '이 단말은 이 공정의 실적 입력 권한이 없습니다. 담당자에게 문의해 주세요.',
    unavailable: '실적 입력 권한을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    unidentified: '단말이 확인되지 않아 실적을 등록할 수 없습니다.',
    retry: '다시 시도',
  },

  sync: {
    pending: (count: number) => `미전송 ${String(count)}건`,
  },

  lot: {
    sectionLabel: '대상 LOT',
    lotLabel: '대상 LOT',
    itemLabel: '제품',
    change: '변경',
    select: '선택',
    empty: '이 W/O에 대상 LOT 이 없습니다.',
    loadFailed: '대상 LOT 을 불러오지 못했습니다.',
  },

  quantity: {
    sectionLabel: '실적 입력',
    goodQtyLabel: '양품 수량',
    remarksLabel: '비고',
    keypadLabel: '수량 키패드',
    quickAdd: (step: number) => `＋${String(step)}`,
  },

  overrun: {
    notice: (over: string, remaining: string) =>
      `잔량 ${remaining}보다 ${over} 많습니다. 초과 생산도 등록할 수 있습니다.`,
    noticeNoRemaining: '이 W/O에 잔량이 없습니다. 초과 생산도 등록할 수 있습니다.',
    lotExcess: (over: string, planned: string) =>
      `LOT 크기 ${planned}보다 ${over} 많습니다. 수량을 고치거나 LOT 크기를 변경하세요.`,
    achieved: '계획량 달성',
    achievedOver: (over: string): string => `초과 달성 ${over}`,
  },

  actions: {
    save: '저장',
    cancel: '다시 입력',
  },

  save: {
    successTitle: '실적을 저장했습니다',
    queuedBody: '연결되면 자동 전송됩니다.',
    failTitle: '실적을 저장하지 못했습니다',
    unsavedGood: (qty: string, uom: string): string =>
      `저장하지 못한 양품은 ${qty}${uom === '' ? '' : ` ${uom}`}입니다.`,
    continueBody: '잔량이 있습니다. 이어서 입력해 주세요.',
    lotDoneTitle: '이 LOT의 잔량이 없습니다',
    lotDoneBody: '생산 LOT 마감을 진행해 주세요.',
  },
} as const;
