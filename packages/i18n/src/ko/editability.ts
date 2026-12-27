export const editability = {
  referenced: (count: number | null, capped = false): string =>
    count === null
      ? '이미 다른 자료에서 사용 중이라 코드를 바꿀 수 없습니다.'
      : capped
        ? `이미 ${count.toLocaleString('ko-KR')}건 넘게 사용 중이라 코드를 바꿀 수 없습니다.`
        : `이미 ${count}건에서 사용 중이라 코드를 바꿀 수 없습니다.`,
  notCountable: (_count: number | null): string =>
    '이 코드를 참조하는 자료의 수를 확인할 수 없어 코드를 잠급니다. 변경이 필요하면 담당자에게 문의하세요.',
  receivedFromErp: (_count: number | null): string =>
    '외부 시스템에서 받은 자료라 여기서 수정할 수 없습니다. 원본 시스템에서 변경하세요.',
  labelIssued: (_count: number | null): string =>
    '이 코드로 발행한 라벨이 현장에 나가 있어 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
  systemOwned: (_count: number | null): string =>
    '이 코드 그룹은 시스템이 관리해 편집할 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
  autoIssued: (_count: number | null): string => '자동으로 매긴 코드라 바꿀 수 없습니다.',
  locked: '지금은 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
} as const;
