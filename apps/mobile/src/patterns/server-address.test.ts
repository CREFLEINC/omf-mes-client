import { describe, expect, it, vi } from 'vitest';

import { checkServerAddress, displayServerAddress, normalizeServerAddress } from './server-address';

const BUILT_IN = 'http://192.30.0.10:9000/api';

describe('normalizeServerAddress', () => {
  it.each([
    ['IP:포트만', '192.168.1.75:3110', 'http://192.168.1.75:3110/api'],
    ['앞뒤 빈칸', '  192.168.1.75:3110  ', 'http://192.168.1.75:3110/api'],
    ['http 를 붙여 넣음', 'http://192.168.1.75:3110', 'http://192.168.1.75:3110/api'],
    ['끝 빗금', 'http://192.168.1.75:3110/', 'http://192.168.1.75:3110/api'],
    ['경로를 넣음', 'http://192.168.1.75:3110/mes/api/', 'http://192.168.1.75:3110/mes/api'],
    ['https', 'https://mes.example.invalid', 'https://mes.example.invalid/api'],
    ['포트 없음', '192.168.1.75', 'http://192.168.1.75/api'],
  ])('%s', (_label, raw, expected) => {
    expect(normalizeServerAddress(raw, BUILT_IN)).toBe(expected);
  });

  it('빌드 주소에 경로 접두가 없으면 붙이지 않는다', () => {
    expect(normalizeServerAddress('10.0.2.2:4010', 'http://127.0.0.1:4010')).toBe(
      'http://10.0.2.2:4010',
    );
  });

  it('빌드 주소가 상대 경로(/api)여도 접두를 따른다', () => {
    expect(normalizeServerAddress('192.168.1.75:3110', '/api')).toBe(
      'http://192.168.1.75:3110/api',
    );
  });

  it.each([
    ['빈 값', ''],
    ['빈칸만', '   '],
    ['가운데 빈칸', '192.168.1.75 3110'],
    ['모자란 IP - 해석기가 192.168.0.1 로 채운다', '192.168.1:3110'],
    ['다른 프로토콜', 'ftp://192.168.1.75'],
    ['질의', '192.168.1.75:3110?x=1'],
    ['숫자 아닌 포트', '192.168.1.75:abc'],
  ])('%s 는 받지 않는다', (_label, raw) => {
    expect(normalizeServerAddress(raw, BUILT_IN)).toBeNull();
  });
});

describe('displayServerAddress', () => {
  it('빌드 주소와 같은 꼴이면 IP:포트만 보인다', () => {
    expect(displayServerAddress('http://192.168.1.75:3110/api', BUILT_IN)).toBe(
      '192.168.1.75:3110',
    );
  });

  it('경로가 다르면 다 보인다', () => {
    expect(displayServerAddress('http://192.168.1.75:3110/mes', BUILT_IN)).toBe(
      'http://192.168.1.75:3110/mes',
    );
  });

  it('https 면 다 보인다', () => {
    expect(displayServerAddress('https://mes.example.invalid/api', BUILT_IN)).toBe(
      'https://mes.example.invalid/api',
    );
  });

  it('보인 값을 다시 넣으면 같은 주소가 된다', () => {
    const base = 'http://192.168.1.75:3110/api';
    expect(normalizeServerAddress(displayServerAddress(base, BUILT_IN), BUILT_IN)).toBe(base);
  });
});

describe('checkServerAddress', () => {
  it('상태 확인 경로를 부르고 응답이 오면 닿은 것이다', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 404 })),
    ) as unknown as typeof fetch;

    await expect(checkServerAddress('http://192.168.1.75:3110/api', fetchImpl)).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://192.168.1.75:3110/api/health',
      expect.objectContaining({ mode: 'no-cors' }),
    );
  });

  it('요청이 실패하면 닿지 않은 것이다', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    ) as unknown as typeof fetch;

    await expect(checkServerAddress('http://192.168.1.75:3110/api', fetchImpl)).resolves.toBe(
      false,
    );
  });

  it('한도 안에 답이 없으면 닿지 않은 것이다', async () => {
    const fetchImpl = vi.fn(
      () => new Promise<Response>(() => undefined),
    ) as unknown as typeof fetch;

    await expect(checkServerAddress('http://192.168.1.75:3110/api', fetchImpl, 10)).resolves.toBe(
      false,
    );
  });
});
