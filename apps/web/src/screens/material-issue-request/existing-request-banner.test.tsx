import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExistingRequestBanner, formatRequiredAt } from './existing-request-banner';
import { existingRequestFixtures } from './fixtures';
import { toExistingRequestView } from './types';

const t = messages.materialIssueRequest;

/** 최소 갈래 — 0건이면 아무것도 그리지 않고, 있으면 요청번호를 그대로 나열한다. */

const requests = existingRequestFixtures.map(toExistingRequestView);

describe('ExistingRequestBanner — 한 줄(사용자 지시 2026-12-09)', () => {
  it('0건이면 아무것도 그리지 않는다', () => {
    const { container } = render(<ExistingRequestBanner requests={[]} total={0} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('2건이면 건수와 두 요청번호 · 상태를 한 줄로 보인다', () => {
    render(<ExistingRequestBanner requests={requests} total={requests.length} />);

    const line = screen.getByRole('status');
    expect(line).toHaveTextContent(/SAMPLE-MIR-0001/);
    expect(line).toHaveTextContent(/SAMPLE-MIR-0002/);
    expect(line).toHaveTextContent(/SAMPLE_MIR_S_B/);
    expect(line.querySelectorAll('li')).toHaveLength(0);
  });

  /**
   * ⚠ **건수는 쪽 길이가 아니라 전체다**(리뷰 m-2). 쪽 크기를 서버가 정하므로 첫 쪽 길이로
   * 말하면 요청이 쌓인 W/O 에서 실제보다 적게 단언한다 — 중복 경고의 값이 그만큼 깎인다.
   */
  it('보이는 두 건보다 전체가 많으면 전체 건수로 말하고 나머지는 「외 N건」', () => {
    render(<ExistingRequestBanner requests={requests} total={9} />);

    const line = screen.getByRole('status');
    expect(line).toHaveTextContent(new RegExp(`${t.warnings.existingRequests(9, '').trim()}`));
    expect(line).toHaveTextContent(t.warnings.existingRequestsMore(7));
  });

  it('「목록에서 보기」는 받은 처리를 부르고, 처리가 없으면 단추를 두지 않는다', async () => {
    const onShow = vi.fn();
    const { rerender } = render(
      <ExistingRequestBanner requests={requests} total={requests.length} onShow={onShow} />,
    );

    await userEvent.click(screen.getByRole('button', { name: t.warnings.existingRequestsShow }));
    expect(onShow).toHaveBeenCalledTimes(1);

    rerender(<ExistingRequestBanner requests={requests} total={requests.length} />);
    expect(screen.queryByRole('button', { name: t.warnings.existingRequestsShow })).toBeNull();
  });
});

/**
 * 요청 시각은 **공장 시각(베트남, UTC+7)** 으로 보인다(omf-all-around#20). offset 이 붙은 값은
 * 그 순간을 공장 시각으로 옮기고, 브라우저 시간대와는 상관없다.
 */
describe('formatRequiredAt (리뷰 m-3)', () => {
  it('offset 이 붙은 값을 공장 시각의 날짜와 분까지로 보인다', () => {
    expect(formatRequiredAt('2026-09-01T14:00:00+09:00')).toBe('2026-09-01 12:00');
  });

  it('같은 순간이면 offset 이 달라도 같은 공장 시각이다', () => {
    expect(formatRequiredAt('2026-09-01T05:00:00Z')).toBe('2026-09-01 12:00');
    expect(formatRequiredAt('2026-09-01T12:00:00+07:00')).toBe('2026-09-01 12:00');
  });

  it('다른 순간이면 글자가 같아도 다른 공장 시각이다 — 자정을 넘기면 날짜도 바뀐다', () => {
    expect(formatRequiredAt('2026-09-01T14:00:00Z')).toBe('2026-09-01 21:00');
    expect(formatRequiredAt('2026-09-01T20:00:00Z')).toBe('2026-09-02 03:00');
  });

  it('값이 없으면 빈 값 표시로 낸다', () => {
    expect(formatRequiredAt(null)).toBe(t.values.empty);
  });

  it('꼴을 못 알아보면 **건드리지 않는다** — 없는 시각을 지어내지 않는다', () => {
    expect(formatRequiredAt('언젠가')).toBe('언젠가');
  });
});
