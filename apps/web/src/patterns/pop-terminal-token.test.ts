import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createApiClient } from '@omf-mes/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentTerminalToken, forgetTerminalToken, readTerminalToken } from './pop-terminal-token';

const putBridge = (
  get: () => Promise<string | undefined>,
  set: (value: string) => Promise<void> = async () => undefined,
): void => {
  (globalThis as { pop?: unknown }).pop = { deviceToken: { get, set } };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
  forgetTerminalToken();
});

describe('셸이 보관한 단말 토큰을 읽는다 — #999', () => {
  it('읽어 두면 그 값을 요청 자리에서 꺼낼 수 있다', async () => {
    putBridge(async () => 'terminal.token.value');

    await readTerminalToken();

    expect(currentTerminalToken()).toBe('terminal.token.value');
  });

  it('셸 밖(브라우저·관리웹)에서는 통로가 없어 토큰이 없다', async () => {
    expect(await readTerminalToken()).toBeNull();
    expect(currentTerminalToken()).toBeNull();
  });

  it('통로 모양이 아니면 없는 것으로 본다', async () => {
    (globalThis as { pop?: unknown }).pop = { rendition: { save: () => undefined } };

    expect(await readTerminalToken()).toBeNull();
  });

  it('보관된 것이 없으면 빈 문자열이 아니라 null 이다', async () => {
    putBridge(async () => undefined);

    expect(await readTerminalToken()).toBeNull();
  });

  it('빈 문자열도 토큰으로 치지 않는다', async () => {
    putBridge(async () => '');

    expect(await readTerminalToken()).toBeNull();
  });

  it('읽기가 실패해도 던지지 않는다', async () => {
    putBridge(async () => {
      throw new Error('자격증명 저장소를 쓸 수 없다');
    });

    await expect(readTerminalToken()).resolves.toBeNull();
  });

  it('한 번 읽은 값은 다음 읽기가 실패하면 남지 않는다', async () => {
    putBridge(async () => 'first.token');
    await readTerminalToken();

    putBridge(async () => {
      throw new Error('통로가 끊겼다');
    });
    await readTerminalToken();

    expect(currentTerminalToken()).toBeNull();
  });
});

describe('읽어 둔 토큰이 실제로 요청에 실린다 — #999', () => {
  const callWithClient = async (): Promise<Headers> => {
    const seen: Request[] = [];
    const client = createApiClient({
      baseUrl: 'http://localhost',
      authToken: currentTerminalToken,
      fetch: async (request: Request) => {
        seen.push(request);

        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    await client.client.GET('/mdm/code-groups');

    return seen[0]!.headers;
  };

  it('토큰을 읽어 두면 Authorization 헤더가 붙는다', async () => {
    putBridge(async () => 'terminal.token.value');
    await readTerminalToken();

    expect((await callWithClient()).get('Authorization')).toBe('Bearer terminal.token.value');
  });

  it('토큰이 없으면 헤더를 붙이지 않는다 — 관리웹이 그대로 도는 자리다', async () => {
    await readTerminalToken();

    expect((await callWithClient()).has('Authorization')).toBe(false);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('앱이 쓰는 클라이언트에 토큰 공급자가 실제로 물려 있다 — #999', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/api.ts'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//gu,
    '',
  );

  it('createApiClient 가 단말 토큰 공급자를 받는다', () => {
    expect(source).toContain('authToken: currentTerminalToken');
  });
});
