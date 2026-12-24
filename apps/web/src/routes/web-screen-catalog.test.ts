// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import { appRouter } from './index';
import { NAV_ENTRIES } from '../app/nav-tree';
import { WEB_SCREEN_TABS, WEB_SCREENS } from '../patterns/web-screen-catalog';

describe('관리웹 화면 이름표', () => {
  const routedPaths = (): string[] =>
    (appRouter.routes[0]?.children ?? [])
      .map((route) => route.path)
      .filter((path): path is string => path !== undefined)
      .map((path) => `/${path}`);

  it('이름표가 비어 있지 않다 — 아래 불변식이 무언가를 재고 있다', () => {
    expect(WEB_SCREENS.length).toBeGreaterThan(1);
    expect(NAV_ENTRIES.length).toBeGreaterThan(1);
  });

  it('사이드바 항목 전부에 화면 코드가 있다', () => {
    const listed = new Set([
      ...WEB_SCREENS.map((screen) => screen.path),
      ...WEB_SCREEN_TABS.map((tab) => tab.path),
    ]);
    const missing = NAV_ENTRIES.map((entry) => entry.to).filter((to) => !listed.has(to));

    expect(missing).toEqual([]);
  });

  it('라우트 표에 없는 주소를 담지 않는다', () => {
    const routed = new Set(routedPaths());
    const unrouted = WEB_SCREENS.map((screen) => screen.path).filter((path) => !routed.has(path));

    expect(unrouted).toEqual([]);
  });

  it('주소가 겹치지 않는다', () => {
    const paths = WEB_SCREENS.map((screen) => screen.path);

    expect(paths.filter((path, index) => paths.indexOf(path) !== index)).toEqual([]);
  });

  it('화면 코드가 겹치지 않는다', () => {
    const codes = WEB_SCREENS.map((screen) => screen.code);

    expect(codes.filter((code, index) => codes.indexOf(code) !== index)).toEqual([]);
  });

  it('화면 코드가 관리웹 형식이다', () => {
    const malformed = WEB_SCREENS.filter((screen) => !/^W-(?:\d{2}|CO)-\d{2}$/.test(screen.code));

    expect(malformed).toEqual([]);
  });

  it('뗀 탭은 이름표에 있는 화면을 따르고, 자기 주소는 이름표에 없으며 라우트가 있다', () => {
    const screens = new Set(WEB_SCREENS.map((screen) => screen.path));
    const routed = new Set(routedPaths());

    expect(WEB_SCREEN_TABS.filter((tab) => !screens.has(tab.ownerPath))).toEqual([]);
    expect(WEB_SCREEN_TABS.filter((tab) => screens.has(tab.path))).toEqual([]);
    expect(WEB_SCREEN_TABS.filter((tab) => !routed.has(tab.path))).toEqual([]);
  });

  it('모든 항목에 설계 화면명이 있다', () => {
    expect(WEB_SCREENS.filter((screen) => screen.name.trim() === '')).toEqual([]);
  });
});
