// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installPopScanCapture } from './pop-scan-capture';

const press = (key: string, target: EventTarget = document.body): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

const mount = (html: string): void => {
  document.body.innerHTML = html;
};

const el = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`#${id} 가 없습니다`);
  return found as T;
};

describe('installPopScanCapture', () => {
  let uninstall: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    uninstall = installPopScanCapture();
  });

  afterEach(() => {
    uninstall();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('커서가 아무 데도 없을 때 글자가 들어오면 스캔 칸이 받는다', () => {
    mount('<input id="scan" data-pop-scan="" />');

    press('A');

    expect(document.activeElement).toBe(el('scan'));
  });

  it('커서가 단추에 남아 있어도 글자가 들어오면 스캔 칸으로 옮긴다', () => {
    mount('<button id="tab">탭</button><input id="scan" data-pop-scan="" />');
    el('tab').focus();

    press('0', el('tab'));

    expect(document.activeElement).toBe(el('scan'));
  });

  it('글자가 아닌 키(Enter · Tab · 띄어쓰기)로는 커서를 옮기지 않는다', () => {
    mount('<button id="tab">탭</button><input id="scan" data-pop-scan="" />');
    el('tab').focus();

    press('Enter', el('tab'));
    press('Tab', el('tab'));
    press(' ', el('tab'));

    expect(document.activeElement).toBe(el('tab'));
  });

  it('한글 입력기가 켜져 글자 키가 Process 로 와도 스캔 칸으로 옮긴다', () => {
    mount('<input id="scan" data-pop-scan="" />');

    press('Process');

    expect(document.activeElement).toBe(el('scan'));
  });

  it('다른 입력 칸에서 치는 글자는 건드리지 않는다', () => {
    mount('<input id="qty" /><textarea id="note"></textarea><input id="scan" data-pop-scan="" />');

    el('qty').focus();
    press('1', el('qty'));
    expect(document.activeElement).toBe(el('qty'));

    el('note').focus();
    press('a', el('note'));
    expect(document.activeElement).toBe(el('note'));
  });

  it('읽기 전용 칸 · 체크 칸에 커서가 있으면 치는 중이 아니다', () => {
    mount(
      '<input id="picked" readonly /><input id="check" type="checkbox" /><input id="scan" data-pop-scan="" />',
    );

    el('picked').focus();
    press('A', el('picked'));
    expect(document.activeElement).toBe(el('scan'));

    el('check').focus();
    press('B', el('check'));
    expect(document.activeElement).toBe(el('scan'));
  });

  it('꺼진 칸 · 잠긴 칸은 건너뛰고 받을 수 있는 칸을 찾는다', () => {
    mount(
      '<input id="off" data-pop-scan="" disabled /><input id="locked" data-pop-scan="" readonly /><input id="scan" data-pop-scan="" />',
    );

    press('A');

    expect(document.activeElement).toBe(el('scan'));
  });

  it('창이 떠 있으면 창 뒤 화면의 스캔 칸으로 보내지 않는다', () => {
    mount(
      '<input id="scan" data-pop-scan="" /><div role="dialog"><button id="ok">확인</button></div>',
    );
    el('ok').focus();

    press('A', el('ok'));

    expect(document.activeElement).toBe(el('ok'));
  });

  it('창 안에 받는 칸이 있으면 그 칸이 받는다', () => {
    mount(
      '<input id="scan" data-pop-scan="" /><div role="dialog"><input id="worker" data-pop-scan="keys" /><button id="ok">확인</button></div>',
    );
    el('ok').focus();

    press('9', el('ok'));

    expect(document.activeElement).toBe(el('worker'));
  });

  it('빈 곳을 눌러 커서가 아무 데도 없게 되면 스캔 칸으로 돌려 둔다', () => {
    mount('<p id="blank">빈 곳</p><input id="scan" data-pop-scan="" />');

    el('blank').click();
    expect(document.activeElement).toBe(document.body);
    vi.runAllTimers();

    expect(document.activeElement).toBe(el('scan'));
  });

  it('누른 단추에 커서가 있으면 먼저 뺏지 않는다', () => {
    mount('<button id="open">펼치기</button><input id="scan" data-pop-scan="" />');
    el('open').focus();

    el('open').click();
    vi.runAllTimers();

    expect(document.activeElement).toBe(el('open'));
  });

  it('글자가 들어올 때만 받는 칸은 빈 곳을 눌러도 커서를 끌어오지 않는다', () => {
    mount(
      '<p id="blank">빈 곳</p><div role="dialog"><input id="worker" data-pop-scan="keys" /></div>',
    );

    el('blank').click();
    vi.runAllTimers();

    expect(document.activeElement).toBe(document.body);
  });

  it('걷으면 더는 옮기지 않는다', () => {
    mount('<input id="scan" data-pop-scan="" />');
    uninstall();

    press('A');

    expect(document.activeElement).toBe(document.body);
  });

  it('패드 수량 칸에 있으면 숫자는 수량 칸에 두고 글자로 시작하는 스캔은 스캔 칸이 받는다', () => {
    mount(
      '<input id="scan" data-pop-scan="" /><input id="qty" data-pop-pad="" inputmode="none" />',
    );
    el('qty').focus();

    press('7', el('qty'));
    expect(document.activeElement).toBe(el('qty'));

    press('M', el('qty'));
    expect(document.activeElement).toBe(el('scan'));
  });
});
