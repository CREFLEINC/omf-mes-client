/**
 * W-01-04(재고실사).
 *
 * **낱말을 가려 쓴다.** 「장부 수량」은 시스템이 아는 수량이고 「실물 수량」은 현장에서 센 수량이며
 * 「차이」는 그 둘의 차다 — **차이는 서버가 계산한다.** 화면이 세거나 빼지 않는다.
 *
 * **「마감됨」·「진행 중」 같은 상태말을 화면 문구로 만들지 않는다.** 상태 코드의 값 집합이
 * 확정되지 않아(공유계약 G-2) 화면이 값을 해석하면 값이 정해질 때 조용히 틀린다 —
 * 서버가 준 코드를 그대로 낸다.
 *
 * **「미실사」는 요약이 준 건수를 부를 때만 쓴다.** 줄 하나를 두고 미실사인지 판정하는 문구를
 * 만들지 않는다 — 화면은 그것을 판정할 수 없다(착수 이슈 §4).
 *
 * **화면에 설명문을 두지 않는다**(사용자 지시 2026-11-18). 개시·치환·요약·블라인드·결과 안내문과
 * 빈 상태 설명, 조회 조건의 기간 안내, 코드 목록 준비 중 안내, 자리만 있던 「이력 보기」를 걷었고
 * 비활성 사유와 확인 창 문구는 첫 문장만 남겼다. 쓰이지 않던 조회 조건(실사 유형·상태)도 걷었다.
 */
export const stocktaking = {
  title: '재고실사',
  breadcrumbRoot: '구매 / 자재 관리',
  panes: {
    list: '실사 목록',
    open: '실사 개시',
    detail: '고른 실사',
  },
  fields: {
    warehouse: '창고',
    /** 계약의 `plannedDateFrom`·`plannedDateTo`. **기본 기간을 심지 않는다**(W-01-09가 세운 규칙). */
    plannedDateFrom: '계획일 시작',
    plannedDateTo: '계획일 종료',
    /** 개시 입력의 실사 유형. 값 목록이 확정되지 않아 선택지가 비어 있다. */
    countType: '실사 유형',
    inProgressOnly: '진행만',
    /*
     * 아래는 **개시 입력**. 사용자가 정하는 것은 이 넷뿐이다 — 라인은 서버가 장부에서 만들고
     * 실사번호·상태는 서버가 붙인다. 조회 조건의 「창고」와 이름이 같지만
     * 자리가 달라 뜻이 갈리지 않는다(한쪽은 좁히는 조건, 한쪽은 만들 값이다).
     */
    plannedDate: '계획일',
    blindCount: '블라인드 실사',
    /*
     * **결과 등록의 축**. 치환은 위치 단위라(계약) 이 칸을 고르기 전에는 라인이 보이지 않는다 —
     * 조회 조건이 아니라 **무엇을 저장할지 정하는 칸**이라 조건 줄이 아니라 아래 구획에 선다.
     */
    location: '위치',
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    select: '선택',
    /*
     * 행 안의 버튼은 보이는 글자가 행마다 같다. 접근 이름에 실사번호를 넣어 어느 건인지 밝히되,
     * 보이는 글자를 그대로 담는다 — 담지 않으면 음성 조작이 「선택」으로 이 버튼을 부를 수 없다.
     * **내부 번호를 접근 이름에 넣지 않는다** — 그것이 화면 밖으로 새는 또 하나의 경로다.
     */
    selectRow: (inventoryCountNo: string): string => `${inventoryCountNo} 선택`,
    deselectRow: (inventoryCountNo: string): string => `${inventoryCountNo} 선택 해제`,
    /** 목록과 고른 실사를 **함께** 다시 부른다 — 한쪽만 부르면 낡은 값과 새 값이 섞인다. */
    refresh: '갱신',
    /** 갱신 단추 옆 마지막 갱신 시각 — 통합 대시보드 · 재고 현황과 같은 모양(#360). */
    asOf: (at: string): string => `마지막 갱신 ${at}`,
    /** 이 화면의 첫째 쓰기. 누르면 곧바로 나가지 않고 **확인 창이 먼저** 뜬다. */
    open: '실사 개시',
    confirmOpen: '실사 개시 실행',
    keepEditing: '취소',
    /*
     * 이 화면의 **둘째 쓰기**. 「저장」이 아니라 「이 위치 실사 완료」인 것이 치환의 뜻이다 —
     * 보내는 것은 친 줄이 아니라 **그 위치의 전 줄**이고, 여기 없는 줄은 미실사로 되돌아간다.
     * 「저장」이라 적으면 사용자가 친 것만 반영되는 줄 안다.
     */
    saveLocation: '실사 완료',
    /*
     * 이 화면의 **셋째 쓰기이자 마지막 단계**. 「완료」가 아니라 「마감」인 것이 그 뜻이다 —
     * 되돌릴 수 없고, 다시 여는 오퍼레이션이 계약에 없다. 누르면 곧바로 나가지 않고
     * 확인 창이 먼저 뜬다.
     */
    close: '마감',
    confirmClose: '실사 마감 실행',
    /**
     * 마감 확인 창을 닫는 버튼.
     *
     * **개시 창의 「계속 입력」을 재사용하지 않는다.** 마감 창에는 고칠 입력이 하나도 없어
     * (보내는 값은 영업일 하나이고 화면이 파생한다) 「계속 입력」은 없는 입력칸을 가리킨다.
     */
    keepCounting: '마감하지 않음',
    /**
     * **이제 실제로 이동한다**(W-01-12 개방 · D-18). 자리표시 시절에는 비활성 버튼과
     * 「아직 나가지 않았다」 사유였는데, 갈 곳이 생겨 **링크**가 됐다.
     *
     * **버튼이 아니라 링크의 이름이다** — 주소를 갖는 이동이라 새 탭·주소 복사가 그대로 되고
     * 히스토리가 한 칸만 늘어 뒤로가기 한 번으로 이 결과에 돌아온다.
     */
    adjustment: '조정 등록',
  },
  /**
   * 비활성 사유. **버튼 이름으로 시작한다**(배치 규범 4) — 사유가 시각적으로 끊겼을 때
   * 무엇에 대한 안내인지 복원할 단서가 그것뿐이다.
   */
  actionReasons: {
    /*
     * 코드 목록이 확정되지 않아 **개시 자체가 열리지 않는** 상태.
     *
     * 계약이 실사 유형을 필수로 요구하는데 값 집합이 아직 없다. 화면이 그럴듯한 값을 지어내면
     * 사용자는 고를 수 있다고 믿는데 서버는 그 값을 모르고, **되돌릴 수 없는 전표**에 그 코드가
     * 실린다 — 그래서 고르지 못하게 두고 사유를 밝힌다.
     */
    openCodeListPending: '등록된 실사 유형이 없어 개시할 수 없습니다. 담당자에게 문의하세요.',
    openNeedsCountType: '실사 유형을 고르세요.',
    openNeedsWarehouse: '창고를 고르세요.',
    openNeedsPlannedDate: '계획일을 넣으세요.',
    /*
     * 아래는 **결과 등록**이 막히는 사유. 차례가 뜻을 정한다 —
     * 못 받았다(잘림) → 보낼 것이 없다 → 아직 안 쳤다 → 잘못 쳤다 → 고를 값이 없다 → 안 골랐다.
     * 앞선 사유가 참인 동안 뒤의 사유를 내면 사용자가 할 수 없는 조치를 가리킨다.
     */
    saveTruncated: '이 위치의 줄을 다 불러오지 못해 저장할 수 없습니다.',
    saveNoLines: '이 위치에는 저장할 줄이 없습니다.',
    /** 「이 위치 실사 완료」의 뜻이 전 줄이라는 사실이 이 사유에서 읽혀야 한다. */
    saveIncompleteQty: (remaining: number): string =>
      `실물 수량을 넣지 않은 줄이 ${String(remaining)}줄 남았습니다.`,
    saveInvalidQty: (invalid: number): string =>
      `실물 수량을 다시 넣어야 하는 줄이 ${String(invalid)}줄 있습니다.`,
    /*
     * 차이 사유의 코드 목록이 확정되지 않아 **차이가 있는 위치만** 저장이 막힌다(승인 G1).
     * 차이가 없는 위치는 그대로 저장된다 — 그 갈림이 필수도로 갈라 적용한다는 결정의 요점이다.
     */
    saveReasonListPending: '등록된 차이 사유가 없어 차이가 있는 위치는 저장할 수 없습니다.',
    saveNeedsReason: (remaining: number): string =>
      `장부와 수량이 달라 차이 사유를 골라야 하는 줄이 ${String(remaining)}줄 있습니다.`,
    saveInvalidReason: '차이 사유를 다시 골라야 하는 줄이 있습니다.',
    saveNothingEdited: '고친 실물 수량이 없습니다.',
    /*
     * 아래는 **마감**이 막히는 사유. 차례가 뜻을 정한다 —
     * 이미 마감했다 → 요약을 못 읽었다 → 미실사가 남았다 → 차이가 남았다.
     *
     * **「이미 마감했다」가 가장 앞이다.** 그 상태에서는 미실사·차이를 아무리 정리해도 열리지
     * 않으므로, 건수를 먼저 내면 사용자가 **할 수 없는 조치**를 가리킨다.
     */
    closeAlreadyClosed: '이미 마감했습니다.',
    /*
     * 요약 4칸이 마감 판정의 **유일한 근거**인데 그 값을 읽지 못했다(계약은 필수라 하지만
     * 응답에서 빠질 수 있다 — 라인의 `systemQty`에서 이미 겪은 어긋남이다). 판정할 수 없을
     * 때는 **막는 쪽에 선다** — 열어 두면 되돌릴 수 없는 마감이 근거 없이 나간다.
     */
    closeSummaryUnavailable: '진행 상황을 불러오지 못했습니다. 다시 조회하세요.',
    /** 요약이 준 건수를 그대로 인용한다 — 화면이 세지 않는다(착수 이슈 §6 ⭐). */
    closeUncounted: (remaining: number): string =>
      `실사하지 않은 ${String(remaining)}건이 남아 있어 마감할 수 없습니다.`,
    /*
     * 착수 이슈 §4가 「차이가 남으면 마감을 막는다. **우회 경로를 두지 않는다**」로 정했다 —
     * 그래서 이 사유에는 「그래도 마감」 같은 다른 길이 붙지 않는다.
     */
    closeVariance: (remaining: number): string => `차이 ${String(remaining)}건을 먼저 조정하세요.`,
  },
  /** 입력칸 옆에 붙는 오류. 서버가 준 필드 오류도 같은 자리에 낸다. */
  errors: {
    /** 계약의 코드 길이 상한. 고른 값이 상한을 넘으면 보내지 않는다. */
    codeTooLong: (max: number): string => `코드는 ${String(max)}자를 넘을 수 없습니다.`,
    /** 자릿수만 맞고 달력에 없는 날(2월 31일 등)도 여기서 걸린다. */
    plannedDateInvalid: '계획일을 실제로 있는 날짜로 넣으세요. 예: 2026-08-06',
    /** 표 안 실물 수량 칸. **0은 오류가 아니다** — 계약이 `minimum: 0`이라 0은 정상 값이다. */
    qtyNotNumber: '실물 수량을 숫자로 넣으세요.',
    qtyNegative: '실물 수량은 0보다 작을 수 없습니다.',
  },
  /** 화면이 밝히지 않으면 어디에서도 읽을 수 없는 사실들. */
  notes: {
    /*
     * **응답을 받지 못한 실패에만 붙인다.** 공통 문구는 「다시 시도하세요」로 끝나는데,
     * 확인 없이 다시 보내면 같은 창고에 실사 전표가 두 벌 생길 수 있다.
     */
    openRecheck:
      '실사가 이미 개시됐는지 목록에서 확인한 뒤 다시 시도하세요. 확인 없이 다시 보내면 같은 창고에 실사 전표가 두 벌 생길 수 있습니다.',
    /** 응답을 받지 못한 저장. 같은 위치를 다시 치환하면 되돌아가므로 개시만큼 위험하지는 않다. */
    saveRecheck:
      '저장됐는지 다시 조회로 확인한 뒤 시도하세요. 같은 위치를 다시 보내면 그 위치가 다시 통째로 바뀝니다.',
    /*
     * **응답을 받지 못한 마감.** 개시와 같은 무게다 — 다시 여는 오퍼레이션이 없어 두 번
     * 마감되면 되돌릴 수 없다. 저장(치환)과 갈리는 자리이며, 그 갈림이 문구에 있어야 한다.
     */
    closeRecheck: '실사가 이미 마감됐는지 다시 조회로 확인한 뒤 시도하세요.',
  },
  dialog: {
    openTitle: '이 내용으로 실사를 개시할까요?',
    /** 되돌릴 수 없다는 사실을 창이 밝힌다 — 개시한 실사를 지우거나 취소할 수단이 없다. */
    openIrreversible: '개시한 실사는 지우거나 되돌릴 수 없습니다.',
    closeTitle: '이 실사를 마감할까요?',
    /** 되돌릴 수 없다는 사실을 창이 밝힌다 — 다시 여는 오퍼레이션이 계약에 없다(실측). */
    closeIrreversible: '마감하면 이 실사를 더 고칠 수 없습니다.',
  },
  /**
   * 쓰기 결과. **한 자리에 갈래 하나만 보인다** — 개시·마감 결과를 따로 두면
   * 둘이 동시에 보이는 상태가 생긴다(계획 결정 14). 위치 저장 성공은 알림(`savedToast`)으로 낸다.
   */
  result: {
    label: '실사 개시 결과',
    openedNo: '실사번호',
    /** 위치 실사 완료 성공 — 오른쪽 아래 알림(#360). */
    savedToast: '실사를 완료했습니다.',
    /** 마감 갈래. 라벨이 갈래마다 다른 것이 「한 자리에 갈래 하나」의 실물이다. */
    closedLabel: '실사 마감 결과',
    closedNo: '실사번호',
    /**
     * **서버가 준 상태 코드를 그대로 낸다**(공유계약 G-2 · 계획 결정 12).
     *
     * 화면이 「마감됨」이라 단정하지 않는 근거가 실측에 있다 — 목 서버의 `:close` 200 응답이
     * `IN_PROGRESS`를 되돌려 준다. 값으로 판정했다면 그 자리에서 거짓말을 한다.
     */
    closedStatus: '마감 뒤 상태',
    /**
     * 조정 등록 링크 옆 안내 — **차이가 남은 마감에만 선다**(D-18).
     *
     * **건수를 서버가 준 요약에서 그대로 인용한다**(착수 이슈 §6 ⭐ — 화면이 세지 않는다).
     * 건수를 밝히지 않으면 「왜 이 마감에만 링크가 있는가」가 화면에서 읽히지 않는다.
     *
     * 자리표시 시절의 `actionReasons.adjustmentPending`(「아직 이어서 할 수 없다」)을 대신한다 —
     * 그 문구는 도착 화면이 생겨 참이 아니게 됐고, 남기면 다음 사본이 잠긴 버튼을 되살린다.
     */
    adjustmentNote: (varianceCount: number): string =>
      `차이 ${String(varianceCount)}건이 남아 있습니다. 재고조정에서 이어서 처리하세요.`,
  },
  loading: {
    counts: '실사 목록을 불러오는 중',
    detail: '고른 실사를 불러오는 중',
    lines: '고른 위치의 줄을 불러오는 중',
  },
  /** 목록 표의 머리글. 열 구성과 폭의 근거는 screens/stocktaking/count-table.tsx에 있다. */
  table: {
    inventoryCountNo: '실사번호',
    warehouse: '창고',
    countType: '실사 유형',
    plannedDate: '계획일',
    blindCount: '블라인드',
    status: '상태',
    select: '선택',
  },
  /**
   * 고른 위치의 라인 표. 열 구성과 폭의 근거는 screens/stocktaking/count-line-table.tsx에 있다.
   *
   * **장부·차이 두 열은 블라인드에서 함께 사라진다**(계획 결정 4). 차이만 보여도
   * 실물 − 차이 = 장부로 역산되어 블라인드가 무의미해진다.
   *
   * **카운트 시각·담당자 머리글이 없다**(결정 9). 착수 이슈 §4가 「카운트 시각 컬럼이 비지
   * 않도록 설계돼 있어 미실사를 판정할 수 없다」고 밝힌 값이라, 표에 내면 사용자가 실사 여부로
   * 읽는다. 문구에 자리를 두지 않으면 열이 생길 경로도 없다.
   */
  lineTable: {
    lineNo: '줄번호',
    itemCode: '품목코드',
    itemName: '품목명',
    lot: '자재 LOT',
    systemQty: '장부 수량',
    countedQty: '실물 수량',
    variance: '차이',
    reason: '차이 사유',
    /*
     * 표 안 입력칸에는 보이는 라벨을 둘 자리가 없어 접근 이름으로 준다(배치 규범 3의 이탈 조건).
     * **줄번호로 가른다** — 「실물 수량」이 줄마다 되풀이되면 어느 줄인지 알 수 없다.
     * 내부 번호를 넣지 않는 것은 그것이 화면 밖으로 새는 또 하나의 경로이기 때문이다.
     */
    countedQtyLabel: (lineNo: number): string => `${String(lineNo)}번 줄 실물 수량`,
    reasonLabel: (lineNo: number): string => `${String(lineNo)}번 줄 차이 사유`,
    /** 단위 열을 따로 두지 않고 수량 표기에 붙인다(W-01-03이 세운 처리). */
    qtyWithUom: (qty: string, uom: string): string => `${qty} ${uom}`,
    /*
     * **차이 칸이 낡았다.** 친 실물 수량이 저장된 값과 다른데 차이는 서버가 계산한다 —
     * 화면이 다시 계산하지 않으면서도 낡음을 숨기지 않는 유일한 형태다(계획 결정 7).
     */
    varianceStale: '저장하면 다시 계산됩니다',
  },
  /**
   * 고른 실사의 제목줄과 **요약 4칸**.
   *
   * **요약은 서버가 계산해 내려준다**(착수 이슈 §6 ⭐). 창고 하나의 라인이 수백~수천 건이라
   * 화면이 전 라인을 받아 세면 쪽과 어긋난다 — 그 사실을 안내로 밝힌다.
   */
  detail: {
    label: '고른 실사',
    inventoryCountNo: '실사번호',
    countType: '실사 유형',
    warehouse: '창고',
    plannedDate: '계획일',
    blindCount: '블라인드 실사',
    status: '상태',
    summaryLabel: '실사 진행 요약',
    planned: '계획 라인',
    counted: '카운트',
    uncounted: '미실사',
    variance: '차이',
    /** 요약 4칸의 단위. 넷 다 「건」이다. */
    countUnit: '건',
    /**
     * 요약 건수를 **문장 밖에서 낼 때**의 표기(마감 확인 창 · 마감 결과).
     *
     * 요약 4칸의 `StatCard`는 값과 단위를 따로 받지만 창과 결과 구획은 짝 목록이라 한 덩어리로
     * 낸다 — 표기를 두 자리에서 따로 만들면 한쪽만 「40」이 되어 단위가 사라진다.
     */
    countValue: (value: number): string => `${String(value)}건`,
  },
  filters: {
    all: '전체',
    lookupTruncated: '선택지가 앞쪽 일부만 보입니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
    lookupFailed: '선택지를 불러오지 못했습니다.',
  },
  /** 쪽 이동. 번호 목록을 두지 않는 근거는 screens/stocktaking/page-nav.tsx에 있다. */
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    /** 이 쪽에 보일 것이 없을 때. 범위를 지어내지 않고 전체 건수만 밝힌다. */
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  /** 빈 상태는 **세 갈래**다. 사용자가 할 조치가 서로 다르다(완료 조건 C07). */
  empty: {
    noResultTitle: '조건에 맞는 실사가 없습니다',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    noSelectionTitle: '실사를 고르면 진행 상황이 보입니다',
    /*
     * 상세가 404다. **주소에 남은 실사 번호를 화면이 스스로 정리한다** — 남겨 두면
     * 아래 구획이 없는 실사를 가리킨 채 주소만 남는다(수명 표 6행).
     */
    notFoundTitle: '고른 실사를 찾을 수 없습니다',
    notFoundDescription: '지워졌거나 주소의 번호가 잘못됐습니다.',
    /** 실사는 골랐는데 위치를 아직 안 골랐다. 「그 위치에 라인이 없다」와 다른 사정이다. */
    noLocationTitle: '위치를 고르면 실사할 줄이 보입니다',
    noLinesTitle: '이 위치에는 실사할 줄이 없습니다',
    /*
     * **이번 세션에서 마감한 실사**(단계 S3). 위치 선택과 결과 등록 구획이 통째로 닫히므로
     * 그 자리가 왜 비었는지 여기서 밝힌다 — 밝히지 않으면 화면이 고장으로 읽힌다.
     */
    closedTitle: '마감한 실사는 더 고칠 수 없습니다',
  },
  /** 실패·비활성 사유는 그 대상으로 시작한다(배치 규범 4). */
  reasons: {
    /*
     * **문구에 적은 대상과 「다시 시도」가 다시 부르는 대상이 같아야 한다.** 다르면 눌러도
     * 한쪽은 실패인 채로 남는데 문구는 둘 다 고쳐질 것처럼 말한다.
     */
    warehouseReferenceFailed: '창고 이름을 불러오지 못했습니다.',
    /**
     * **위치는 복구 버튼이 따로 선다.** 위치를 고르지 못하면 라인 표 자체가 열리지 않아,
     * 표 아래에 두면 **보이지도 않는 실패의 복구 버튼**이 된다(W-01-10이 공장에서 겪은 자리).
     */
    locationReferenceFailed: '위치 목록을 불러오지 못했습니다.',
    /** 라인 표가 이름을 내는 참조 셋(품목·단위·자재 LOT) 중 하나라도 실패했다. */
    lineReferencesFailed: '품목·단위·자재 LOT의 이름을 불러오지 못했습니다.',
    /*
     * **잘림은 경고가 아니라 차단이다**(계획 결정 8). 못 받은 줄이 치환에 실리지 않으면
     * 그 줄이 미실사로 되돌아간다 — 이 표식과 저장 차단 사유가 같은 사실을 두 자리에서 말한다.
     */
    linesTruncated: '이 위치의 줄을 다 불러오지 못했습니다. 다시 조회하세요.',
  },
  /*
   * **쓰이는 값만 세운다.** 「값 없음(—)」 표기는 이 PR의 두 구획에 자리가 없다 —
   * 실사 헤더에는 nullable 필드가 하나도 없다(계약 실측). 라인 표의 자재 LOT처럼 그 표기가
   * 실제로 필요한 자리는 PR ③에서 생기며, 그때 함께 세운다. 쓰이지 않는 문구가 먼저 서 있으면
   * 어느 것이 화면에 실제로 나오는지 읽을 수 없다.
   */
  values: {
    /** 이름 목록은 왔는데 그 안에 없다 — **값이 잘못됐다**는 신호다. */
    unknown: '알 수 없음',
    /** 이름 목록이 아직 오지 않았다. 「알 수 없음」으로 쓰면 정상 값이 잘못된 값으로 읽힌다. */
    referenceLoading: '이름 불러오는 중',
    /** 이름 목록 조회가 실패했다. 값이 없는 것과 다르다. */
    referenceFailed: '이름을 불러오지 못했습니다',
    inactiveSuffix: ' (미사용)',
    /** 블라인드 여부. **읽히는 말로 낸다** — `true`·`false`를 그대로 내면 값이 읽히지 않는다. */
    blindYes: '예',
    blindNo: '아니오',
    /**
     * 위치 선택칸의 빈 선택지.
     *
     * **조건 줄의 「전체」를 재사용하지 않는다.** 위치 칸에서 「전체」는 「**전체 위치**」로
     * 읽히는데, 그것은 위치 칸을 조건 줄에서 떼어 낸 이유가 없애려던 바로 그 독법이다 —
     * 치환은 좁혀 받은 목록을 그대로 덮어써 **보이지 않던 줄을 미실사로 되돌리므로**,
     * 파괴적인 이 화면에서 「전체 위치를 대상으로 한다」는 오독은 값이 비싸다.
     */
    locationNotChosen: '고르지 않음',
    /**
     * 값이 **없는** 자리. 라인 표의 자재 LOT이 nullable이라 이 PR에서 처음 쓰인다 —
     * **참조 실패가 아니다**(W-01-10 전례). 비워 두면 자료가 없는 것인지 화면이 빠뜨린
     * 것인지 구분되지 않는다.
     */
    empty: '—',
    /**
     * 계약은 필수라는데 응답에 오지 않은 수량. **「알 수 없음」과 다르다** —
     * 그쪽은 이름 목록에 없다는 뜻이라 값이 잘못됐다는 신호로 읽힌다.
     * 블라인드에서는 열 자체가 없으므로 이 표기가 서는 자리는 계약과 런타임이 어긋난 때뿐이다.
     */
    qtyNotProvided: '내려오지 않음',
  },
  /**
   * 현황 관리 안의 재고실사(omf-all-around#393) — 재고실사 탭을 없애고 현황 관리 오른쪽 「실사 이력」 탭에서 실사를 한다.
   */
  inStatus: {
    tab: '실사 이력',
    inProgressBadge: '진행 중',
    column: '실사',
    listTitle: '실사 목록',
    detailTitle: '실사 상세',
    inputTitle: '실사 입력',
    inputTitleOf: (target: string): string => `실사 입력 · ${target}`,
    inputNote: '장부 수량은 실사 개시 시점 기준',
    saveCounted: '실사 수량 저장',
    adjustVariance: '차이 조정',
    qtyPlaceholder: '수량을 입력하세요',
    openedToast: (countNo: string): string => `${countNo} 실사를 개시했습니다.`,
    closedToast: '실사를 마감했습니다.',
    notFoundTitle: '고른 실사를 찾을 수 없습니다',
    notFoundDescription: '지워졌거나 주소의 번호가 잘못됐습니다.',
    openWarehouseNote: '진행 중 실사가 있는 창고는 고를 수 없습니다.',
    openNoWarehouse: '실사를 열 수 있는 창고가 없습니다 — 모든 창고에 진행 중 실사가 있습니다.',
    subTabs: { detail: '실사 상세', uncounted: '미실사 위치', input: '실사 입력' },
    plannedFromPlaceholder: '계획일 시작 날짜를 입력하세요',
    plannedToPlaceholder: '계획일 종료 날짜를 입력하세요',
    blindColumn: '블라인드 유무',
    blindBadge: '블라인드',
    selectedCount: '고른 실사',
    listFilterLabel: '실사 목록 조회 조건',
    inProgressChip: '진행',
    locationPickerLabel: '실사 위치',
    locationOption: (location: string, remaining: number): string =>
      `${location} · 미실사 ${String(remaining)}건`,
    savedToast: '실사 수량을 저장했습니다.',
    noWarehouseTitle: '창고를 고르면 실사 이력이 보입니다',
    noCountsTitle: '이 창고의 실사가 없습니다',
    noCountsDescription: '위쪽 [실사 개시]로 시작합니다.',
    noSelectionTitle: '실사를 고르면 상세가 보입니다',
    pickRowTitle: '왼쪽 목록에서 줄을 고르면 실사 입력이 보입니다',
    pickRowDescription: '미실사 위치 목록에서 위치를 골라도 됩니다.',
    closeReasons: {
      COUNT_REMAINING: (remaining: number): string =>
        `마감할 수 없음 — 실사하지 않은 줄 ${String(remaining)}건`,
      VARIANCE_UNADJUSTED:
        '마감할 수 없음 — 조정 안 된 차이가 남아 있습니다. [차이 조정]에서 반영하세요.',
      ALREADY_CLOSED: '마감한 실사입니다.',
      STATE_LOCKED: '마감할 수 없음 — 실사가 잠겨 있습니다.',
      unknown: '마감할 수 없음 — 서버가 마감을 막았습니다. 갱신 뒤 다시 확인하세요.',
    },
    adjustNotNeeded: '조정할 차이가 없습니다.',
    uncountedTitle: '미실사 위치',
    uncountedNone: '실사하지 않은 위치가 없습니다',
    uncountedOpen: (location: string): string => `${location} 실사 입력 열기`,
    columns: {
      itemLot: '품목 / LOT',
      locationLot: '위치 / LOT',
      location: '위치',
      systemQty: '장부',
      countedQty: '실물 수량',
      variance: '차이',
      reason: '차이 사유',
    },
    groupSystem: (qty: number): string => `장부 ${String(qty)}`,
    groupCounted: (qty: number): string => `실물 ${String(qty)}`,
    groupVariance: '차이',
    countedQtyLabel: (target: string): string => `${target} 실물 수량`,
    reasonLabel: (target: string): string => `${target} 차이 사유`,
    lockedNote: '차이 조정이 등록돼 고칠 수 없습니다',
    lockedFailed: '차이 조정 목록을 불러오지 못해 조정이 걸린 줄을 미리 잠그지 못했습니다.',
    moreLots: (count: number): string => `외 LOT ${String(count)}개`,
    arrivedAfterOpen: '실사 개시 뒤 들어온 재고는 이번 실사에 없습니다.',
    noLinesAtLocation: '이 위치에는 실사할 줄이 없습니다 — 실사 개시 때 재고가 없던 위치입니다.',
    closedReadOnly: '마감한 실사의 결과입니다. 고칠 수 없습니다.',
    saveResultTitle: '위치별 저장 결과',
    savedAt: (location: string): string => `${location} 저장됨`,
    failedAt: (location: string): string => `${location} 저장 못 함`,
    retryFailed: '못 한 위치 다시 저장',
    blindHidden: '블라인드 실사 중이라 수량을 가립니다.',
    blindHistory: '블라인드 실사 중에는 수불 이력을 보이지 않습니다.',
    blindMark: '가림',
    cell: {
      none: '—',
      editing: '입력 중',
      done: '완료',
      uncounted: '미실사',
      partial: (counted: number, total: number): string => `${String(counted)}/${String(total)}`,
    },
  },
} as const;
