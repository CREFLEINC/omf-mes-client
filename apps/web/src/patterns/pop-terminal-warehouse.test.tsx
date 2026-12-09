import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { createStubFetch, renderWithProviders } from '../test/api-harness';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY, type PopIdentity } from './pop-identity';
import type { TerminalProcessRow } from './pop-registration';
import { PopScreenNav } from './pop-screen-nav';

const unset = messages.popChrome.header.warehouseUnset;

const renderNav = (identity: Partial<PopIdentity>) =>
  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, terminalId: 7, ...identity }}>
      <PopScreenNav terminalCode="POP-01" />
    </PopIdentityProvider>,
    { fetch: createStubFetch([]) },
  );

const process = { processId: 3 } as TerminalProcessRow;

/** 칩 글자는 「창고」 · 「미지정」 두 조각으로 그려진다 — 칩 자리의 글자를 이어서 읽는다. */
const chipText = (): string | null => {
  const chip = document.querySelector('.pop-nav-top__warehouse');

  return chip === null ? null : (chip.textContent ?? '').replace(/\s+/g, '');
};

describe('머리 줄 「창고 미지정」 — 창고가 있어야 할 단말에만 말한다', () => {
  it('공정도 설비도 없는 단말(창고 단말)에 창고가 없으면 「창고 미지정」이 보인다', () => {
    renderNav({ processes: [], equipment: null, warehouseId: null });

    expect(chipText()).toBe(unset.replace(/\s+/g, ''));
  });

  it('공정이 지정된 생산 단말에는 보이지 않는다', () => {
    renderNav({ processes: [process], equipment: null, warehouseId: null });

    expect(chipText()).toBeNull();
  });

  it('설비가 지정된 단말에는 보이지 않는다', () => {
    renderNav({
      processes: [],
      equipment: { equipmentId: 1, equipmentCode: 'EQ-1', equipmentName: '1호기' },
      warehouseId: null,
    });

    expect(chipText()).toBeNull();
  });

  it('공정 목록을 받기 전에는 단정하지 않는다', () => {
    renderNav({ processes: null, equipment: null, warehouseId: null });

    expect(chipText()).toBeNull();
  });
});
