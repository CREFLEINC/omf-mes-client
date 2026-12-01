/** 검사 문서 첨부·LOT 스캔(omf-all-around#58) — IQC 판정 화면 등이 함께 쓴다. */
export const inspectionDocuments = {
  heading: '첨부 파일',
  help: 'PDF·이미지·엑셀/워드/파워포인트·CSV, 파일당 10MB 제한',
  upload: '파일 선택',
  uploading: '올리는 중…',
  open: '열기',
  openFailed: '문서를 열지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
  none: '첨부 파일이 없습니다.',
  loading: '첨부 파일을 불러오는 중입니다.',
  loadFailed: '첨부 파일을 불러오지 못했습니다.',
  tooLarge: '10MB 를 넘는 파일은 올릴 수 없습니다. 스캔 PDF 는 해상도를 낮춰 주세요.',
  uploaded: '문서를 올렸습니다.',
  /** 고른 파일은 [업로드]를 눌러야 올라간다(3단계 검증 · 담당자 지시). */
  submit: '업로드',
  submitCount: (count: number): string => `${String(count)}개 업로드`,
  removeFile: (name: string): string => `${name} 제거`,
  selected: '고른 파일',
  pending: (count: number): string => `업로드 대기 ${String(count)}개`,
  unsupported:
    '올릴 수 없는 형식입니다. PDF·이미지·엑셀/워드/파워포인트·CSV·TXT 만 올릴 수 있습니다.',
  caption: '첨부 파일 목록',
  columns: {
    fileName: '파일명',
    fileType: '유형',
    size: '크기',
    uploadedBy: '등록자',
    uploadedAt: '등록일',
  },
  emptyValue: '—',
  emptyTitle: '등록된 첨부 파일이 없습니다.',
  emptyHint: '필요한 경우 파일을 첨부해 주세요.',
  download: (fileName: string): string => `${fileName} 내려받기`,
  /* 일괄 내려받기(zip · #185). */
  downloadSelected: (count: number): string => `선택 파일 내려받기 (${String(count)})`,
  downloadAll: (count: number): string => `전체 파일 내려받기 (${String(count)})`,
  downloading: '묶는 중…',
  zipName: '첨부파일',
  zipFailed: '선택한 파일을 내려받지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
  /* 찾기 · 유형 거르기(#185). */
  search: '파일명 검색',
  searchPlaceholder: '파일명을 입력하세요',
  kindLabel: '파일 유형',
  kinds: { image: '이미지', pdf: 'PDF', excel: '엑셀', word: '워드', other: '기타' },
  /* 미리보기(#185). */
  preview: (fileName: string): string => `${fileName} 미리보기`,
  previewLoading: '파일을 불러오는 중입니다.',
  previewUnsupported: '이 형식은 미리 볼 수 없습니다. 내려받아 확인하세요.',
  previewDownload: '내려받기',
  previewClose: '닫기',
  scan: {
    label: 'LOT 스캔',
    placeholder: 'LOT 바코드 스캔 또는 번호를 입력하세요',
    find: '검색',
    /** 영문 입력 상태가 아닐 때 스캔 칸 아래 경고 — 한글 · 베트남어 입력 상태에서 스캔하면 글자가 바뀌어 들어온다(사용자 지시 2026-11-30). */
    keyboardWarning: '영문 입력 상태가 아닙니다. 키보드를 영문으로 바꾼 뒤 다시 스캔하세요.',
    /** 찾지 못했을 때의 알림 창 제목 — 본문에 까닭(아래 문구)과 스캔한 번호를 보인다(사용자 지시 2026-11-30). */
    resultTitle: 'LOT 스캔 결과',
    notFound: '이 번호의 LOT 이 없습니다.',
    noRequest: '이 LOT 의 대기 중인 수입검사 의뢰가 없습니다.',
    failed: 'LOT 을 찾지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
    /** 005 W-01-01 — 입하 LOT 번호로도 연다(screens/W-01-01 「화면 구조」). */
    inbound: {
      /* 칸 이름은 「자재 관리 LOT 스캔」(사용자 지시 2026-11-30 · 종전 「자재 관리 LOT 또는 입하 LOT 스캔」). 입하 LOT 번호를 쳐도 찾는 것은 그대로다. */
      label: '자재 관리 LOT 스캔',
      placeholder: '자재 관리 LOT 바코드 또는 번호를 입력하세요',
      notFound: '이 번호의 입하 LOT 이 없습니다.',
      noRequest: '이 입하 LOT 의 대기 또는 진행 중인 수입검사가 없습니다.',
    },
  },
};
