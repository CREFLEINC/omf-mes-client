import { CutHint } from '../../patterns/cut-hint';
import { shortLotNoOf } from '../../patterns/lot-short-no';

const LOT_WIDTH_CAP = 112;

export const CutCell = ({ text, maxWidth }: { text: string; maxWidth: number }) => (
  <CutHint className="cut-hint-text" text={text}>
    <span data-width-cap={maxWidth}>{text}</span>
  </CutHint>
);

export const LotNoCell = ({ lotNo }: { lotNo: string }) => {
  const short = shortLotNoOf(lotNo);

  return (
    <CutHint className="cut-hint-text" text={lotNo} always={short !== null}>
      <span data-width-cap={LOT_WIDTH_CAP}>{short ?? lotNo}</span>
    </CutHint>
  );
};
