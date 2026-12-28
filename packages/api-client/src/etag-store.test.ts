import { describe, expect, it } from 'vitest';

import { createEtagStore } from './etag-store';

describe('EtagStore', () => {
  it('캡처한 ETag를 같은 경로의 If-Match 값으로 돌려준다', () => {
    const store = createEtagStore();
    store.capture('/mdm/warehouses/3', '"7"');
    expect(store.ifMatch('/mdm/warehouses/3')).toBe('"7"');
  });

  it('캡처된 적 없는 경로는 undefined — If-Match 없이 저장하면 서버가 거부하게 둔다', () => {
    const store = createEtagStore();
    expect(store.ifMatch('/mdm/warehouses/999')).toBeUndefined();
  });

  it('저장 응답의 새 ETag로 갱신한다 — 연속 수정 시 재조회가 필요 없다', () => {
    const store = createEtagStore();
    store.capture('/mdm/warehouses/3', '"7"');
    store.capture('/mdm/warehouses/3', '"8"');
    expect(store.ifMatch('/mdm/warehouses/3')).toBe('"8"');
  });

  it('경로별로 독립이다', () => {
    const store = createEtagStore();
    store.capture('/mdm/warehouses/3', '"7"');
    store.capture('/mdm/locations/5', '"2"');
    expect(store.ifMatch('/mdm/warehouses/3')).toBe('"7"');
    expect(store.ifMatch('/mdm/locations/5')).toBe('"2"');
  });

  it('clear로 특정 경로를 비운다 — 화면 이탈 시 낡은 판 번호로 저장하는 것을 막는다', () => {
    const store = createEtagStore();
    store.capture('/mdm/warehouses/3', '"7"');
    store.clear('/mdm/warehouses/3');
    expect(store.ifMatch('/mdm/warehouses/3')).toBeUndefined();
  });

  it('상한을 넘으면 가장 오래 쓰지 않은 경로부터 지운다', () => {
    const store = createEtagStore(2);
    store.capture('/a', '"1"');
    store.capture('/b', '"1"');
    store.ifMatch('/a');
    store.capture('/c', '"1"');
    expect(store.ifMatch('/b')).toBeUndefined();
    expect(store.ifMatch('/a')).toBe('"1"');
    expect(store.ifMatch('/c')).toBe('"1"');
  });

  it('같은 경로를 다시 받아도 다른 경로를 지우지 않는다', () => {
    const store = createEtagStore(2);
    store.capture('/a', '"1"');
    store.capture('/b', '"1"');
    store.capture('/b', '"2"');
    expect(store.ifMatch('/a')).toBe('"1"');
    expect(store.ifMatch('/b')).toBe('"2"');
  });
});
