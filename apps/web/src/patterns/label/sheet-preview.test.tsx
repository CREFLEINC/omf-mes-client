import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PAPER_50X30, lineHeight } from './sheet';
import { SheetPreview } from './sheet-preview';
import { layoutIssueSheet } from './split-sheet';

describe('라벨 미리보기', () => {
  it('글꼴의 위 여백과 상관없이 글자 밑선을 줄 높이 안에 둔다', () => {
    const sheet = layoutIssueSheet(
      {
        itemCode: 'SYN0509-00054',
        lotNo: 'SYN0509-00054|12500|261215|100330|0012-S1',
        qty: 625,
        uomCode: 'KG',
        issueSeq: 2,
        issuedOn: '2026-12-17',
      },
      PAPER_50X30,
    );
    const { container } = render(<SheetPreview sheet={sheet} label="라벨" />);
    const drawn = [...container.querySelectorAll('text')];

    expect(drawn).toHaveLength(sheet.texts.length);
    drawn.forEach((element, index) => {
      const text = sheet.texts[index];

      if (text === undefined) throw new Error('라벨 글자가 없습니다');
      const baseline = Number(element.getAttribute('y'));

      expect(element.hasAttribute('dominant-baseline')).toBe(false);
      expect(baseline).toBeGreaterThan(text.y);
      expect(baseline).toBeLessThan(text.y + lineHeight(text.point));
    });
  });
});
