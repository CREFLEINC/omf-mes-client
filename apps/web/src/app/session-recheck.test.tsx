import { useQueryClient } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { SessionProvider, sessionKeys, useSession } from '../patterns/session';
import { useCanEditLayout, useCanWriteLocations } from '../screens/warehouse-location/queries';
import { useCanFinalizeWorkOrder } from '../screens/work-order-close/queries';
import { renderWithProviders } from '../test/api-harness';
import { signedInRoute, withSessionStub } from '../test/session-harness';

const StatusProbe = () => <output data-testid="status">{useSession().status}</output>;

const FinalizeProbe = () => <p>{String(useCanFinalizeWorkOrder())}</p>;
const LocationProbe = () => <p>{String(useCanWriteLocations())}</p>;
const LayoutProbe = () => <p>{String(useCanEditLayout())}</p>;

const Screens = ({ visited }: { visited: ReactNode }) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  return (
    <>
      {open && visited}
      <button type="button" onClick={() => setOpen(!open)}>
        화면 열고 닫기
      </button>
      <button
        type="button"
        onClick={() => {
          void queryClient
            .invalidateQueries({ queryKey: sessionKeys.current })
            .then(() => setChecked(true));
        }}
      >
        {checked ? '확인 끝' : '세션 다시 확인'}
      </button>
    </>
  );
};

const click = (name: string): void => {
  act(() => {
    screen.getByRole('button', { name }).click();
  });
};

describe('권한을 읽는 화면을 거친 뒤 세션을 다시 확인할 때', () => {
  it.each([
    ['W/O 마감', <FinalizeProbe key="finalize" />],
    ['창고 · Location', <LocationProbe key="location" />],
    ['창고 배치도 수정', <LayoutProbe key="layout" />],
  ])('%s 화면을 거쳐도 서버에 다시 물어본다', async (_name, visited) => {
    const route = signedInRoute();
    let asked = 0;
    renderWithProviders(
      <SessionProvider>
        <StatusProbe />
        <Screens visited={visited} />
      </SessionProvider>,
      {
        fetch: withSessionStub({
          ...route,
          respond: (request) => {
            asked += 1;
            return route.respond(request);
          },
        }),
      },
    );
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });

    click('화면 열고 닫기');
    click('화면 열고 닫기');
    click('세션 다시 확인');

    await screen.findByRole('button', { name: '확인 끝' });
    expect(asked).toBe(2);
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
  });
});
