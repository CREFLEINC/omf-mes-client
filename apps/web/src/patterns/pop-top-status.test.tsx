import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PopHeader } from './pop-header';
import { PopTopStatusTarget } from './pop-top-status';

const header = messages.popChrome.header;

describe('PopHeader — 연결 표시', () => {
  it('공통 메뉴 안에서는 맨 위 줄이 말하므로 머리줄은 연결 상태를 그리지 않는다', () => {
    const slot = document.createElement('div');
    document.body.append(slot);
    render(
      <PopTopStatusTarget.Provider value={slot}>
        <PopHeader
          titleId="t"
          title="화면"
          equipmentCode={null}
          equipmentName={null}
          isConnected={false}
          unsentCount={2}
        />
      </PopTopStatusTarget.Provider>,
    );
    expect(screen.queryByText(header.disconnected)).toBeNull();
    expect(slot).toHaveTextContent(header.unsent(2));
    slot.remove();
  });
});
