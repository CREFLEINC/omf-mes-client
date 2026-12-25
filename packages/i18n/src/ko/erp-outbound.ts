export const erpOutbound = {
  /** 송신 항목 이름·보내는 시점 번역표(코드별). 한국어 화면은 서버 문구 그대로(omf-all-around#501). */
  itemNames: {} as Readonly<Record<string, string>>,
  itemNotes: {} as Readonly<Record<string, string>>,
  title: 'ERP 송신',
  panes: {
    items: '송신 항목',
    list: 'ERP 송신 목록',
    pending: '송신 대기 목록',
    failed: '송신 실패 목록',
    listStatus: '송신 목록 구분',
    detail: '송신 항목 상세',
  },
  filters: {
    label: '조회 조건',
    search: '송신 항목 검색',
    searchPlaceholder: '송신 항목 이름을 입력하세요',
    state: '송신 상태 선택',
    all: '전체',
    sendOff: '송신 OFF',
  },
  splitter: '끌어서 송신 항목과 송신 예정 폭 조절',
  listCollapse: '송신 항목 접기',
  listExpand: '송신 항목 펼치기',
  table: {
    item: '송신 항목',
    send: '송신 여부',
    pending: '송신 대기',
    failed: '송신 실패',
    messageKey: '문서 번호',
    createdAt: '등록 일시',
    availableAt: '송신 예정 일시',
    dayBundleWaiting: '하루 묶음 대기',
    retryCount: '재전송 횟수',
    lastErrorMessage: '실패 사유',
    sendTiming: '송신 시점',
    lockReason: '송신 중지 제한',
  },
  counts: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
  times: (count: number): string => `${String(count)}회`,
  send: {
    on: 'ON',
    off: 'OFF',
    required: '필수',
  },
  pickRow: (name: string): string => `${name} 선택`,
  lockedNote: '필수 송신 항목이므로 중지할 수 없습니다.',
  empty: {
    pickItem: '송신 항목을 선택하세요.',
    pickItemDescription: '선택한 항목의 송신 대기 건을 확인할 수 있습니다.',
    noMatch: '조건에 맞는 송신 항목이 없습니다',
    noInterface: '아직 ERP로 송신하지 않는 항목입니다',
    noPending: '송신 대기 건이 없습니다',
    noFailed: '송신 실패 건이 없습니다',
    beyondLast: '이 쪽에는 송신 대기 건이 없습니다',
    beyondLastFailed: '이 쪽에는 송신 실패 건이 없습니다',
  },
  created: {
    label: '등록일',
    week: '최근 1주일',
    month: '최근 1개월',
    from: '시작일',
    to: '종료일',
    reasons: {
      searchNeedsPeriod: '시작일과 종료일을 모두 선택해 주세요.',
      periodReversed: '종료일은 시작일보다 앞설 수 없습니다.',
    },
  },
  chips: {
    sendOn: '송신 ON',
    sendOff: '송신 OFF',
    label: 'ERP 송신 상태',
    pending: (count: number): string => `송신 대기 ${String(count)}`,
    failed: (count: number): string => `송신 실패 ${String(count)}`,
  },
  plants: {
    label: '공장별 ERP 송수신 상태',
    state: (plant: string, receive: boolean, send: boolean, held: number): string => {
      const off =
        !receive && !send ? '송수신 OFF' : !receive ? '수신 OFF' : !send ? '송신 OFF' : '';
      if (off === '') return `${plant} 송수신 ON`;
      return held > 0 ? `${plant} ${off} (대기 ${String(held)}건)` : `${plant} ${off}`;
    },
    open: '공장별 송수신',
    title: '공장별 ERP 송수신',
    loading: '공장별 설정을 불러오는 중',
    table: {
      label: '공장별 ERP 송수신 설정',
      plant: '공장',
      receive: '수신',
      send: '송신',
      held: '송신 대기',
    },
    held: (count: number): string => `${String(count)}건`,
    switchLabel: (plant: string, direction: string): string => `${plant} ${direction}`,
    on: 'ON',
    off: 'OFF',
    serverReceiveOff: '이 서버는 ERP 수신이 꺼져 있어 공장 설정과 상관없이 받지 않습니다.',
    serverSendOff: '이 서버는 ERP 송신이 꺼져 있어 공장 설정과 상관없이 보내지 않습니다.',
    receiveNote:
      '수신을 끄면 그 공장의 품목, BOM, 구매발주, 수주, ERP W/O 를 받지 않습니다. 공통코드, 거래처, 사원은 계속 받습니다.',
    sendNote: '송신을 끄면 생산 실적을 포함한 그 공장의 송신이 ERP 로 나가지 않고 대기로 남습니다.',
    confirm: {
      receiveOnTitle: (plant: string): string => `${plant} 수신 켜기`,
      receiveOffTitle: (plant: string): string => `${plant} 수신 끄기`,
      sendOnTitle: (plant: string): string => `${plant} 송신 켜기`,
      sendOffTitle: (plant: string): string => `${plant} 송신 끄기`,
      receiveOn: '켜면 받지 않고 남아 있던 품목, BOM, 구매발주, 수주, ERP W/O 를 다시 받습니다.',
      receiveOff:
        '끄면 이 공장의 품목, BOM, 구매발주, 수주, ERP W/O 를 ERP 에서 받지 않습니다. 공통코드, 거래처, 사원은 계속 받습니다.',
      sendOnHeld: (count: number): string =>
        `켜면 기다리던 송신 ${String(count)}건이 바로 ERP 로 나갑니다. 나간 송신은 되돌릴 수 없습니다.`,
      sendOn: '켜면 이 공장의 송신을 다시 ERP 로 보냅니다.',
      sendOff:
        '끄면 생산 실적을 포함한 이 공장의 송신이 ERP 로 나가지 않고 대기로 남습니다. 이미 나간 송신은 그대로입니다.',
      cancel: '취소',
      turnOn: '켜기',
      turnOff: '끄기',
    },
    saved: (plant: string, direction: string, on: boolean): string =>
      `${plant} ${direction}을 ${on ? '켰습니다' : '껐습니다'}`,
    heldRow: (plants: string): string => `${plants} 송신 OFF`,
  },
  loading: {
    items: '송신 항목을 불러오는 중',
    pending: '송신 대기 목록을 불러오는 중',
    failed: '송신 실패 목록을 불러오는 중',
  },
  values: {
    empty: '—',
  },
} as const;
