export interface FindingNames {
  equipment: string | null;
  mold: string | null;
  worker: string | null;
}

const WORDS: Record<string, keyof FindingNames> = {
  설비: 'equipment',
  금형: 'mold',
  작업자: 'worker',
};

export const readableFinding = (
  message: string,
  names: FindingNames = { equipment: null, mold: null, worker: null },
): string =>
  message
    .replace(/(설비|금형|작업자)\(\d+\)/g, (_, word: string) => {
      const name = names[WORDS[word] ?? 'equipment'];
      return name === null ? word : `${word} ${name}`;
    })
    .replace(/\.$/, '');
