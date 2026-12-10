/**
 * 모바일 셸의 화면 목록.
 *
 * 작업은 자재가 흐르는 차례대로 네 업무로 묶는다(사용자 지시 2026-10-20). 도메인 소속으로
 * 묶지 않는다 - 현장은 무슨 일을 하러 왔나로 찾고, 적치하러 온 사람이 자재창고를 뒤지지 않는다.
 *
 * 아직 서지 않은 타일은 그리지 않는다. 빈 타일은 눌러도 갈 곳이 없다.
 */
export const shellHome = {
  label: '화면 목록',
  /**
   * 첫 화면의 네 업무. 자재가 흐르는 차례대로다. 요약은 그 업무에 무엇이 들었는지 — 이름만으로는
   * 「생산창고 입고」가 입고인지 생산 현장인지 헷갈린다.
   */
  areas: {
    label: '업무',
    inbound: { label: '입고', summary: '입하 · 자재 LOT · 입하 오류' },
    warehouse: { label: '창고', summary: '적치 · 이동 · 자재 출고 · 실사' },
    shopfloor: { label: '생산 현장', summary: '생산창고 입고 · 공정 이동 · 설비' },
    shipping: { label: '제품 출하', summary: '제품 입고 · 피킹' },
    /**
     * 업무 안의 화면 수 — 할 일 수가 아니다. 「작업 N개」로 두었더니 옆 업무의 「남은 작업 N」(할 일 수)과 나란히
     * 놓여 할 일 2건 · 3건으로 읽혔다(omf-all-around#439).
     */
    count: (count: number) => `화면 ${String(count)}개`,
    open: (label: string) => `${label} 작업 보기`,
  },
  /**
   * 업무 화면의 작업마다 무엇을 하는 화면인지 한 줄. 이름이 비슷한 작업(입하 · 입고 · 적치)을
   * 이름만으로 고르면 끝까지 읽어야 갈린다.
   */
  screens: {
    inboundReceipt: '자재 관리 LOT 라벨을 스캔하면 바로 등록',
    inboundClose: '입하 중인 입하 LOT를 마감하거나 마감 취소',
    inboundVariance: '예정과 다른 입하를 남김 · 등록 뒤 수정 불가',
    recycleEntry: '재생재를 자재 묶음으로 등록',
    putaway: '입하한 자재를 적치 위치에 넣고 입고 완료',
    temporaryPutaway: '적치 위치에 못 넣을 때 임시 위치에 먼저 둠',
    putawayHistory: '내가 한 적치, 이 기기로 한 적치를 날짜별로 봄',
    stockTransfer: '다른 창고로 재고 보내기 · 도착 스캔',
    locationMove: '이 창고 안에서 자재 위치 바꾸기',
    materialPicking: '자재창고 출고, 생산창고 보충',
    physicalCount: '위치의 실물을 세어 기록',
    materialLocation: 'LOT · 품목이 어느 위치에 있는지 조회',
    stockInquiry: '이 창고의 품목별 재고 · LOT 조회',
    shopfloorReceipt: '생산창고로 들어온 자재 받기',
    repairRoundtrip: '수리 보낸 것과 돌아온 것 스캔',
    equipmentInspection: '설비 점검 항목 기록',
    equipmentFailure: '고장 증상과 사진 보고',
    productReceipt: '완성 제품을 창고에 입고 · 적치',
    productPicking: '출하 지시대로 제품 꺼내기',
    productLotSplitConfirm: 'POP 에서 나눈 두 라벨 스캔해 확인',
  },
  /**
   * 설정. 기기 등록 해제처럼 드물게 쓰는 것을 모은다. 작업 목록 앱바의 사번 칩 오른쪽 아이콘으로
   * 들어간다(홈 맨 아래 단추에서 옮김, 사용자 지시 2026-11-23).
   */
  settings: {
    label: '설정',
    device: '기기',
    /**
     * 이 기기가 등록된 단말 코드 — 읽기 전용(M-CO-01(기기 등록·사번 인증) §5-2, omf-all-around#439). PDA 화면은 「단말」
     * 대신 「기기」로 부른다(`plain-words.test.ts`) — 등록 화면의 「기기 ‹코드›」와 같은 말.
     */
    terminalCode: '기기 코드',
    /**
     * 앱 언어. 처음에는 기기 언어를 따르고, 여기서 고르면 그 언어로 고정한다(PDA 사용성 점검 2-8). 행 이름과 언어
     * 이름은 문구 묶음이 아니라 `LOCALE_WORD` · `LOCALE_NAMES` 로 그린다 - 지금 언어를 못 읽어도 찾을 수 있게.
     */
    language: {
      device: '기기 언어 따름',
      cancel: '취소',
      save: '저장',
    },
    /**
     * 서버 주소. 빌드 주소가 처음 값이고 단말에서 바꿀 수 있다. 설정 · 기기 등록 · 사번 확인
     * 화면(서버에 못 닿을 때)에서 연다.
     */
    server: {
      label: '서버 주소',
      change: '주소 바꾸기',
      placeholder: 'IP:포트',
      cancel: '취소',
      save: '저장',
      saveAnyway: '그래도 저장',
      checking: '이 주소로 연결해 보는 중입니다.',
      invalid: '주소를 읽을 수 없습니다',
      unreachable: '이 주소로 연결하지 못했습니다',
      restore: (address: string) => `처음 주소로 되돌리기 (${address})`,
    },
  },
  /** 적다가 나간 작업. 홈 맨 위에 서서 그 자리로 바로 돌아간다. */
  resume: {
    label: '이어서 하기',
    open: (title: string) => `${title} 이어서 하기`,
  },
  /** 홈 맨 위의 전송 현황. 0 이면 서지 않는다. */
  status: {
    label: '전송 현황',
    pending: '전송 대기',
    rejected: '전송 실패',
    count: (count: number) => `${String(count)}건`,
  },
  /**
   * 남은 작업 배지(피처 002). 수는 기기(단말)의 창고(없으면 공장) 기준이고 그 화면 목록 건수와 같다.
   * 접근 이름에는 줄이지 않은 실제 수를 싣는다(「9+」가 아니라 「12건」).
   */
  workCount: {
    left: '남은 작업',
    label: (name: string, count: number) => `${name}, 남은 작업 ${String(count)}건`,
    /** 창고가 없는 기기의 수 기준. 창고가 있으면 창고 이름만 아이콘 옆에 적는다(사용자 지시 2026-11-23). */
    basisPlant: '공장 전체',
  },
} as const;
