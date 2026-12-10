/**
 * POP 화면 위에 늘 서 있는 공통 조작 문구 — 모든 POP 화면이 함께 쓴다(공유계약 G-34).
 *
 * ⚠ 화면마다 다른 말을 만들지 않는다. 같은 조작이 화면마다 다르게 읽히면 작업자가 헷갈린다.
 */
import { named } from '../named';
import { common } from './common';

export const popChrome = {
  /**
   * 화면 위 공통 이동 메뉴(#291) — 맨 위 줄 · 업무 묶음 줄 · 화면 탭 줄. 묶음의 순서는
   * `patterns/pop-screen-catalog` 의 `POP_SCREEN_GROUPS` 가, 이름은 아래 `groups` 가 정한다.
   */
  nav: {
    brand: 'OMF-MES POP',
    home: '홈',
    /** 묶음 줄의 묶음 이름 — 단말 언어를 따른다(`patterns/pop-screen-catalog` 의 `POP_SCREEN_GROUPS`). */
    groups: { warehouse: '창고', production: '생산', quality: '품질', shipping: '출하' },
    /**
     * 화면 탭 이름 가운데 화면 문구에 같은 말의 제목이 없는 것. 나머지 화면은 화면 제목(`<화면>.title`)을
     * 그대로 탭 이름으로 쓴다.
     */
    screens: {
      locationLabel: '창고 적재 위치 라벨',
      downtime: '비가동 실적 입력',
      oqcInspection: 'OQC 출하검사',
    },
    groupsLabel: '업무 묶음',
    screensLabel: (group: string): string => `${group} 화면`,
    /** 묶음 이름 뒤 숫자의 숨은 글 — 보이는 것은 배지다. */
    groupCount: (group: string, count: number): string => `${group}, 남은 작업 ${String(count)}건`,
    /** 이동할 화면을 판정하지 못했을 때 묶음 자리에 서는 사유(G-2 — 감추지 않고 사유를 보인다). */
    unknown: '이동할 수 있는 화면을 확인하지 못했습니다',
    empty: '이동할 수 있는 화면이 없습니다',
  },
  /** 묶음 줄 오른쪽 끝 [남은 작업] 과 그 펼침 창(피처 002 의 남은 작업 수). */
  remaining: {
    button: '남은 작업',
    buttonLabel: (count: number): string => `남은 작업 ${String(count)}건`,
    title: (count: number): string => `남은 작업 ${String(count)}건`,
    hint: '누르면 그 화면으로 바로 이동합니다',
    none: '남은 작업이 없습니다',
    move: '이동',
    close: '닫기',
    count: (name: string, count: number): string => `${name}, 남은 작업 ${String(count)}건`,
  },
  /** 홈 화면(#291) — 사번 확인 뒤 처음 서는 화면. */
  /** 작업 단계 줄(#291) — 작업지시 목록 탭 아래 ①②③. */
  workSteps: {
    label: '작업 단계',
    pickWorkOrder: '작업지시 선택',
    /** 생산 작업 화면이 작업지시 마감 뒤 보이는 ④ 단계(주소 `step=leftover` · 사용자 결정 2026-12-10). */
    leftover: '남은 자재',
    /**
     * ② 생산 작업의 탭(사용자 결정 2026-12-11) — 실적 · 투입 · 퍼지 · 비가동을 생산 작업 한 단계 안에서 오간다.
     * 자재 투입은 더 이상 따로 된 단계가 아니다.
     */
    tabs: {
      label: '생산 작업 입력',
      result: '실적',
      input: '투입',
      purge: '퍼지',
      downtime: '비가동',
      /** 탭 이름 옆 짧은 상태 — 「140/230」 · 「3/4」 · 「3.7 kg」 · 「진행 23분」. */
      inputDone: (done: number, total: number): string => `${String(done)}/${String(total)}`,
      downtimeRunning: (minutes: number): string => `진행 ${String(minutes)}분`,
    },
    /** 단계 줄 오른쪽 작업 중 화면 버튼의 짧은 이름(승인 시안). 없는 화면은 화면 이름 그대로. */
    during: {
      '/pop/work-hold': '작업 중단',
      '/pop/running-change': '러닝체인지',
      '/pop/tool-usage': '툴 사용실적',
    } as Readonly<Record<string, string>>,
  },
  home: {
    title: '홈',
    greeting: (name: string): string => `${name} 님, 안녕하세요!`,
    /** 사번을 아직 모를 때 — 이름 자리를 비워 「님,」만 남기지 않는다. */
    greetingAnonymous: '안녕하세요!',
    /** 인사 아래 한 줄(시안). */
    greetingSub: '오늘도 안전하고 정확한 작업을 진행해 주세요.',
    /**
     * 사번이 없을 때 인사 아래 줄(`greetingSub` 대신 · 사용자 지시 2026-11-20 · #334). `{login}` 자리에 빨간 「로그인」 라벨이
     * 선다(말 순서가 다른 언어도 자리만 옮긴다).
     */
    greetingLoginHint: '상단 {login}을 눌러 사번을 입력해 주세요.',
    /** 인사 줄 오른쪽 시계의 요일(일요일부터). */
    weekdays: ['일', '월', '화', '수', '목', '금', '토'],
    remainingTitle: '남은 작업',
    remainingCount: (count: number): string => `${String(count)}건`,
    remainingNone: '지금 남은 작업이 없습니다.',
    shortcutsTitle: '바로가기',
    /** 오늘 작업 현황 — 이 단말 설비의 작업지시 수(작업지시 목록과 같은 조회). */
    statusTitle: '오늘 작업 현황',
    inProgress: '진행',
    waiting: '대기',
    done: '완료',
    statusCount: (count: number): string => `${String(count)}건`,
    nextTitle: '다음 작업',
    nextNone: '대기 중인 작업이 없습니다',
    nextPlan: (item: string, qty: string): string => `${item} · 계획 ${qty}개`,
    /** 설비가 없는 단말은 전체 설비로 센다(작업지시 목록의 「전체 설비」). */
    statusAllEquipment: '전체 설비 기준',
    /** 설비가 지정된 단말의 현황 범위 고르기 — 지정 설비 / 전체 설비. */
    statusScopeLabel: '현황 범위',
    statusMyEquipment: (name: string): string => `설비 ${name}`,
    statusEveryEquipment: '전체 설비',
    statusFailed: '작업 현황을 불러오지 못했습니다.',
    edit: '편집',
    editDone: '완료',
    editReset: '기본 설정',
    editHint: (max: number): string => `홈에 둘 화면을 최대 ${String(max)}개까지 선택하세요.`,
    /** [편집] 중 제목 옆 — 지금 고른 수 / 최대(사용자 지시 2026-11-19). */
    editCount: (count: number, max: number): string => `선택 ${String(count)} / ${String(max)}`,
    /** [완료]를 누른 뒤 알림(#295 시안). 고른 것은 누를 때마다 단말에 이미 남는다. */
    editSaved: '바로가기를 저장했습니다.',
    /** 남은 작업 쪽 넘김 이름. */
    remainingPageNav: '남은 작업 쪽 넘김',
    /** 「오늘 작업 현황」에서 고른 칸(진행 중 · 대기 · 완료)의 작업지시 줄(사용자 지시 2026-11-19). */
    listQty: (good: string, plan: string): string => `실적 ${good} / 계획 ${plan}`,
    listPlan: (plan: string): string => `계획 ${plan}`,
    listEmpty: '해당하는 작업지시가 없습니다.',
    listPageNav: '작업지시 쪽 넘김',
    editPicked: (name: string): string => `${name}, 바로가기에 있음`,
  },
  /** 머리줄의 사번 놓기 단추. */
  userSwitch: '사용자 전환',
  switchShort: '전환',
  /** 사번이 없을 때 사번 칩 — 「사번 미입력 | 로그인」, 누르면 사번 입력 창(#334). */
  login: '로그인',
  /** 맨 위 줄 [새로고침] — 지금 화면 자료를 서버에서 다시 받는다(#291). */
  refresh: '새로고침',
  /** [새로고침] 오른쪽 갱신 시각 — 화면 자료를 마지막으로 받은 때(MM-DD HH:mm:ss, #295 시안). */
  refreshedAt: (time: string): string => `갱신 ${time}`,
  /** 맨 위 줄 오른쪽 끝 톱니 단추 — [단말 재등록] · [종료]를 그 안에 모은다(사용자 지시 2026-11-23). */
  settings: '설정',
  /**
   * 설정 메뉴 안 [라벨지 설정] — 단말에 걸린 라벨지의 크기 · 장 구분 · 속도 · 농도를 맞춘다(사용자 지시 2026-11-24).
   * 숨은 단축키(보정 · 견본)를 대신한다. 서버와 무관하다 — 값은 단말에만 남고 다음 인쇄부터 바로 따른다.
   */
  labelMedia: {
    button: '라벨지 설정',
    title: '라벨지 설정',
    loading: '프린터 설정을 읽는 중입니다.',
    /** 읽지 못했을 때 할 일까지 — [다시 찾기]는 왼쪽 프린터 판 단추(omf-all-around#436). */
    loadFailed:
      '프린터 설정을 읽지 못했습니다. 프린터 전원과 연결을 확인한 뒤 [다시 찾기]를 누르거나 다른 프린터를 골라 주세요.',
    current: '지금 쓰는 값',
    printer: '프린터',
    printerDefault: '기본 프린터',
    noPrinter: '연결된 프린터가 없습니다.',
    size: '용지 크기',
    /** 숫자와 단위 사이는 줄바꿈 없는 칸 — 좁은 판에서 「0 / mm」로 갈리지 않게(omf-all-around#436). */
    mm: (value: number): string => `${String(value)}\u00a0mm`,
    sizeValue: (width: number, height: number): string => `${String(width)} × ${String(height)} mm`,
    /** 「지금 쓰는 값」의 크기가 어디서 왔는가. */
    source: {
      saved: '이 창에서 정함',
      env: '단말 환경값',
      driver: '프린터 설정',
      label: '라벨 기본 크기',
      default: '기본값',
    },
    sizeMode: '라벨지 규격',
    followDriver: '프린터 설정 따르기',
    manual: '직접 정하기',
    driverSize: (text: string): string => `프린터 설정: ${text}`,
    driverUnknown: '프린터 설정을 읽지 못했습니다.',
    envPinned: '단말 환경값으로 정한 크기가 프린터 설정보다 먼저 쓰입니다.',
    width: '가로',
    height: '세로',
    kind: '장 구분',
    kinds: { gap: '틈(갭)', bline: '검은 표시', continuous: '연속지' },
    gap: '장 사이 간격',
    offset: '경계 보정',
    speed: '속도',
    density: '농도',
    /** 라벨이 붙은 밑종이의 가로폭 — 셸이 `SIZE` 가로로 보낸다. */
    linerWidth: '이형지 가로폭',
    linerValue: (value: number): string => `이형지 ${String(value)} mm`,
    linerNarrow: '이형지 가로폭은 라벨 가로보다 좁을 수 없습니다.',
    separatorValue: (kind: string, gap: string, offset: string): string =>
      `${kind}, 간격 ${gap}, 보정 ${offset}`,
    printSettings: '인쇄 설정',
    printValue: (speed: number, density: number): string =>
      `속도 ${String(speed)}, 농도 ${String(density)}`,
    range: (min: number, max: number): string => `${String(min)}~${String(max)}`,
    outOfRange: (label: string, min: number, max: number): string =>
      `${label}은(는) ${String(min)}~${String(max)} 사이로 넣어 주세요.`,
    test: '시험 인쇄',
    calibrate: '라벨지 보정',
    sample: '견본 인쇄',
    saveFirst: '바꾼 값을 저장한 뒤 찍을 수 있습니다.',
    calibrated: '보정 명령을 보냈습니다.',
    sampled: '견본 라벨을 보냈습니다.',
    printFailed: '프린터로 보내지 못했습니다.',
    saved: '저장했습니다. 다음 인쇄부터 따릅니다.',
    saveFailed: '저장하지 못했습니다.',
    clear: '저장한 값 지우기',
    cleared: '저장한 값을 지웠습니다.',
    save: '저장',
    cancel: '취소',
    close: '닫기',
  },
  /** 설정 메뉴 안 [종료](#295 시안 규칙 17). */
  exit: {
    button: '종료',
    title: 'POP 화면을 종료할까요?',
    body: '입력 중이던 내용은 저장되지 않습니다.',
    confirm: '종료',
  },
  /**
   * 공용 머리줄(`patterns/pop-header`, C-11). 설비와 작업자는 「이름 (코드)」, 단말은 단말 코드.
   * 연결 상태 문구는 공용 어휘를 쓴다(`common.connection`).
   */
  header: {
    terminalUnknown: '단말 확인 전',
    terminalLabel: (code: string): string => `단말 ${code}`,
    /** 이 단말의 소속 창고 — 「창고 이름 (코드)」(사용자 지시 2026-12-04). */
    warehouseLabel: (code: string, name: string | null): string => `창고 ${named(name, code)}`,
    warehouseUnset: '창고 미지정',
    /** 프린터 아이콘 단추의 이름 — 머리 줄에는 아이콘과 상태 점만 보인다. */
    printerLabel: (name: string | null): string =>
      name === null ? '프린터 없음, 설정 열기' : `프린터 ${name}, 설정 열기`,
    /** 머리줄은 1024 폭에 고정 항목이 다 들어가게 설비 이름만 보인다. 코드는 툴팁(`equipmentTitle`). */
    equipmentLabel: (code: string, name: string): string =>
      `설비 ${name.trim() === '' ? code : name}`,
    equipmentTitle: (code: string, name: string): string => `설비 ${named(name, code)}`,
    workerUnset: '사번 미입력',
    /*
     * 머리줄의 작업자는 「이름 (사번)」만 보인다. 이름과 사번이 함께 서면 작업자임이 드러나고, 1024 폭에서
     * 설비 이름이 줄지 않게 「작업자」 라벨 낱말을 뺀다. 라벨은 툴팁과 접근 이름(`workerTitle`)이 말한다.
     */
    workerLabel: (workerNo: string, workerName?: string | null): string =>
      named(workerName, workerNo),
    workerTitle: (workerNo: string, workerName?: string | null): string =>
      `작업자 ${named(workerName, workerNo)}`,
    workOrderLabel: (workOrderNo: string): string => `W/O ${workOrderNo}`,
    /** 이 투입에 지정한 금형(C-21, 있을 때만). */
    moldLabel: (mold: string): string => `금형 ${mold}`,
    /** W/O에 계획 금형이 있는데 아직 스캔하지 않았을 때(예외만 보인다). */
    moldMissing: '금형 스캔 필요',
    emergency: '긴급',
    connected: common.connection.online,
    disconnected: common.connection.offline,
    unsent: (count: number): string => `미전송 ${String(count)}건`,
  },
  /**
   * 사번을 확인하지 못했을 때 맨 위 경고 띠(`patterns/pop-worker-missing-banner`). 모든 POP 화면이
   * 같은 말을 쓴다(사용자 지시 2026-09-17).
   */
  workerMissing: '사번이 확인되지 않았습니다. 사번 인증을 먼저 진행해 주세요.',
  /**
   * 공용 사번 입력 창(`patterns/worker-no-dialog`). 작업 시작과 자재 투입이 같은 창을 쓴다.
   * 칸은 읽기 전용이 아니라 키보드와 스캐너 입력을 받는다.
   */
  workerNoDialog: {
    title: '사번 입력',
    fieldLabel: '사번',
    keypadLabel: '사번 숫자 키패드',
    backspace: '한 자 지움',
    clear: '전체 삭제',
    confirm: '확인',
    cancel: '취소',
    checking: '확인 중',
    empty: '사번이 입력되지 않았습니다.',
    open: '사번 입력',
    unknown: '이 공장에 등록되지 않은 사번입니다. 사번을 다시 입력해 주세요.',
    inactive: '재직 중이 아닌 사번입니다. 사번을 다시 입력해 주세요.',
    lookupFailed: '사번을 확인하지 못했습니다. 다시 시도해 주세요.',
    retry: '다시 시도',
  },
  /**
   * 교대 시각이 지난 뒤 작업자를 다시 묻는 창(`patterns/pop-shift-worker-check`). [작업자 변경]은 맨 위 줄
   * [전환]과 같은 일이다.
   */
  shiftCheck: {
    title: '작업자를 확인해 주세요',
    body: (time: string, worker: string): string =>
      `교대 시각 ${time} 이 지났습니다. 지금도 ${worker} 님이 작업하고 있나요?`,
    keep: '계속 작업',
    change: '작업자 변경',
  },
  /** 단말 기능 판정(`patterns/pop-process-gate`) — 어느 공정의 무슨 기능이 꺼졌는지와 켜는 곳. */
  processGate: {
    denied: (process: string, feature: string, menuPath: string): string =>
      `이 단말은 ${process} 공정의 「${feature}」 기능이 꺼져 있습니다. 관리자에게 관리웹 ${menuPath}에서 ${process} 공정의 「${feature}」 기능을 켜 달라고 요청해 주세요.`,
    checkMapping: (menuPath: string): string =>
      `계속되면 관리자에게 관리웹 ${menuPath}에서 이 작업지시의 공정이 이 단말에 매핑돼 있는지 확인해 달라고 해 주세요.`,
    serverReason: (reason: string): string => `(서버 응답: ${reason})`,
    deniedUnknownProcess: (feature: string, menuPath: string): string =>
      `이 단말은 이 작업지시 공정의 「${feature}」 기능이 꺼져 있습니다. 관리자에게 관리웹 ${menuPath}에서 그 공정의 「${feature}」 기능을 켜 달라고 요청해 주세요.`,
  },
  /** 선택 단추가 따로 이름을 받지 않았을 때의 기본 이름. */
  select: '선택',

  /** 선택 팝업(`patterns/pop-select`). 쪽 넘김은 POP 공통 쪽 넘김(`popUniform.pager`)을 쓴다. */
  selectDialog: {
    /** 무엇을 고르는지 이름을 알 수 없을 때. */
    fallbackName: '항목',
    title: (name: string): string => `${name} 선택`,
    searchLabel: '목록 검색',
    searchPlaceholder: '목록에서 검색',
    /**
     * 스캐너로도 고를 수 있는 목록(`scannable`)에서 같은 칸이 쓰는 말.
     *
     * ⭐ **찍는 것과 치는 것을 한 칸이 받는다** — 칸이 둘이면 작업자가 어디에 찍어야 하는지
     *    고르게 된다. 찍은 값이 후보 하나와 정확히 같아지면 스스로 골라 닫힌다.
     */
    scanLabel: '스캔 또는 목록 검색',
    scanPlaceholder: '스캔하거나 목록에서 검색',
    clearSearch: '검색어 지우기',
    empty: '표시할 항목이 없습니다.',
  },
  /**
   * POP 설정 탭(사용자 지시 2026-12-04) — 프린터 · 단말(서버 연결 · 프로그램 종료 포함). 사번 없이도 열린다.
   * 창고 · 서버 주소는 사번을 넣기 전에만 바꾼다.
   */
  settingsScreen: {
    title: '설정',
    tabsLabel: '설정 화면',
    tabs: { printer: '프린터', terminal: '단말' },
    exit: '프로그램 종료',
    keypad: '숫자 입력',
    lockedHint: '사번을 넣기 전에만 바꿀 수 있습니다.',
    printer: {
      title: '프린터',
      refresh: '다시 찾기',
      loading: '프린터를 찾는 중입니다.',
      loadFailed: '프린터 목록을 불러오지 못했습니다.',
      chosen: (name: string): string => `프린터를 ${name}(으)로 바꿨습니다.`,
    },
    terminal: {
      infoTitle: '단말 정보',
      code: '단말 코드',
      type: '단말 유형',
      plant: '공장',
      processes: '공정',
      equipment: '설비',
      none: '없음',
      warehouseTitle: '소속 창고',
      current: (label: string): string => `지금 ${label}`,
      unset: '지정 안 함',
      loading: '창고 목록을 불러오는 중입니다.',
      loadFailed: '창고 목록을 불러오지 못했습니다.',
      empty: '이 공장에 고를 수 있는 창고가 없습니다.',
      save: '저장',
      confirmTitle: '소속 창고를 바꿀까요?',
      confirmBody: (from: string, to: string): string => `${from} → ${to}`,
      confirm: '바꾸기',
      cancel: '취소',
      saved: '소속 창고를 바꿨습니다.',
      saveFailed: '소속 창고를 바꾸지 못했습니다.',
      notReady: '소속 창고는 지금 관리웹 단말 관리에서만 바꿀 수 있습니다.',
    },
    server: {
      title: '서버 연결',
      current: '지금 주소',
      source: { saved: '설정에서 바꾼 주소', build: '설치 파일에 들어 있는 주소' },
      checking: '확인 중',
      connected: '연결됨',
      disconnected: '연결 안 됨',
      ip: '서버 IP',
      port: '포트',
      test: '연결 시험',
      testOk: '연결됩니다.',
      testFailed: (reason: string): string => `연결하지 못했습니다. ${reason}`,
      save: '저장하고 다시 시작',
      reset: '설치 파일 주소로 되돌리기',
      warn: '다른 서버로 바꾸면 그 서버에서 발급한 등록 코드로 단말을 다시 등록해야 합니다.',
      invalidIp: 'IP 는 0~255 숫자 네 개를 점으로 이어 넣어 주세요.',
      invalidPort: '포트는 1~65535 사이로 넣어 주세요.',
      unavailable: '이 설치본은 서버 주소를 바꿀 수 없습니다.',
      confirmTitle: '서버 주소를 바꾸고 다시 시작할까요?',
      confirmBody: (target: string): string =>
        `${target} 에 연결합니다. 입력 중이던 내용은 저장되지 않습니다.`,
      confirm: '다시 시작',
      cancel: '취소',
      saveFailed: '서버 주소를 저장하지 못했습니다.',
    },
  },
  /**
   * 맨 위 줄 프린터 칩을 누르면 뜨는 창(사용자 지시 2026-11-19). 고른 프린터는 이 단말의 모든 발행이 따른다
   * (`patterns/pop-printer-choice`).
   */
  printerPicker: {
    title: '프린터 선택',
    cancel: '취소',
    select: '선택',
    /** 기본 프린터 표시. */
    defaultMark: '기본',
    empty: '이 단말에서 쓸 수 있는 프린터가 없습니다.',
    /** 상태 칩 — 코드값(READY 등)을 그대로 내지 않는다. */
    status: {
      READY: '사용 가능',
      BUSY: '사용 중',
      OFFLINE: '종료',
      ERROR: '오류',
    },
  } /** 화면을 그리다 멈췄을 때의 안내 — 메뉴는 남기고 화면 자리에만 그린다. */,
  screenError: {
    title: '화면을 표시하지 못했습니다.',
    hint: '다시 시도해도 같으면 관리자에게 알려 주세요.',
    retry: '다시 시도',
    home: '홈으로',
    /** 메뉴까지 멈췄을 때 — 프로그램 화면을 처음부터 다시 연다. */
    restart: '다시 시작',
  },
};
