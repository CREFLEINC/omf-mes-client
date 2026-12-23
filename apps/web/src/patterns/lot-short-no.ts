const LOT_NO = /^(M\d{6})(\d{4})(\d{4})(\d{6})([A-Z0-9]{13})(-S\d+)?$/u;

export interface LotNoParts {
  short: string;
  head: string;
  tail: string;
}

export const lotNoPartsOf = (lotNo: string): LotNoParts | null => {
  const match = LOT_NO.exec(lotNo);

  if (match === null) return null;

  const [, site = '', year = '', monthDay = '', serial = '', random = '', split = ''] = match;

  return {
    short: `${monthDay}-${String(Number(serial))}${split}`,
    head: `${site}${year}${monthDay}${serial}`,
    tail: `${random}${split}`,
  };
};

export const shortLotNoOf = (lotNo: string): string | null => lotNoPartsOf(lotNo)?.short ?? null;
