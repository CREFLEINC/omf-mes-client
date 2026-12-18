import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { clipboardRows, inspectionPasteOf, type PastedInput } from './inspection-grid-paste';

describe('Excel result paste', () => {
  it('reads tabs, CRLF, empty cells, quoted newlines and escaped quotes', () => {
    expect(clipboardRows('1\t\t3\r\n4\t5\t6\r\n')).toEqual([
      ['1', '', '3'],
      ['4', '5', '6'],
    ]);
    expect(clipboardRows('"a\nb"\t"c""d"\n')).toEqual([['a\nb', 'c"d']]);
  });

  it('anchors the rectangle at the current cell and skips disabled cells without shifting values', () => {
    let edits: PastedInput[] | null = null;
    render(
      <table
        onPaste={(event) => {
          edits = inspectionPasteOf(event, 'input');
        }}
      >
        <tbody>
          {[0, 1].map((row) => (
            <tr key={row}>
              {[0, 1, 2].map((col) => (
                <td key={col}>
                  <input aria-label={`${row}/${col}`} disabled={row === 1 && col === 1} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>,
    );
    fireEvent.paste(screen.getByLabelText('0/1'), {
      clipboardData: { getData: () => '1\t2\t3\n4\t5\t6\n7\t8\t9' },
    });
    expect(
      (edits as PastedInput[] | null)?.map(({ input, text }) => [
        input.getAttribute('aria-label'),
        text,
      ]),
    ).toEqual([
      ['0/1', '1'],
      ['0/2', '2'],
      ['1/2', '5'],
    ]);
  });

  it('leaves ordinary single-cell paste to the input caret', () => {
    let edits: PastedInput[] | null = null;
    render(
      <table
        onPaste={(event) => {
          edits = inspectionPasteOf(event, 'input');
        }}
      >
        <tbody>
          <tr>
            <td>
              <input aria-label="value" />
            </td>
          </tr>
        </tbody>
      </table>,
    );
    expect(
      fireEvent.paste(screen.getByLabelText('value'), { clipboardData: { getData: () => '12.5' } }),
    ).toBe(true);
    expect(edits).toBeNull();
  });
});
