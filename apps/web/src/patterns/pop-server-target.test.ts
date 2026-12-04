import { describe, expect, it } from 'vitest';

import { isIpv4, isPort, serverTargetOf, splitServerTarget } from './pop-server-target';

describe('서버 주소 칸', () => {
  it('원점을 IP · 포트로 나눈다 — 포트가 없으면 규약 기본값', () => {
    expect(splitServerTarget('http://10.9.8.7:3110')).toEqual({ host: '10.9.8.7', port: '3110' });
    expect(splitServerTarget('http://10.9.8.7')).toEqual({ host: '10.9.8.7', port: '80' });
    expect(splitServerTarget('https://10.9.8.7')).toEqual({ host: '10.9.8.7', port: '443' });
    expect(splitServerTarget('')).toEqual({ host: '', port: '' });
  });

  it('IP 는 0~255 숫자 네 개다', () => {
    expect(isIpv4('10.9.8.7')).toBe(true);
    expect(isIpv4('255.255.255.0')).toBe(true);
    expect(isIpv4('10.9.8.256')).toBe(false);
    expect(isIpv4('10.9.8')).toBe(false);
    expect(isIpv4('10.09.8.7')).toBe(false);
    expect(isIpv4('localhost')).toBe(false);
  });

  it('포트는 1~65535', () => {
    expect(isPort('80')).toBe(true);
    expect(isPort('0')).toBe(false);
    expect(isPort('65536')).toBe(false);
    expect(isPort('')).toBe(false);
  });

  it('80 은 적지 않는다 — 셸이 다듬는 원점과 같게', () => {
    expect(serverTargetOf('10.9.8.7', '80')).toBe('http://10.9.8.7');
    expect(serverTargetOf('10.9.8.7', '3110')).toBe('http://10.9.8.7:3110');
  });
});
