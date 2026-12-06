import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { LabelSettings } from '../patterns/pop-label-media';
import { VIRTUAL_LABEL_MEDIA_KEY, createVirtualLabelMedia } from './pop-virtual-label-media';

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    },
  };
};

const make = (storage: ReturnType<typeof memoryStorage>['storage']) =>
  createVirtualLabelMedia({
    okName: 'VIRTUAL-1',
    offName: 'VIRTUAL-2',
    driver: { widthMm: 100, heightMm: 50 },
    storage: () => storage,
  });

const SETTINGS: LabelSettings = {
  size: { widthMm: 50, heightMm: 30 },
  kind: 'bline',
  gapMm: 3,
  offsetMm: 1,
  speed: 3,
  density: 10,
  linerWidthMm: 52,
};

describe('개발용 가상 라벨지 통로(omf-all-around#430)', () => {
  it('처음 읽으면 드라이버 크기 · 셸 기본값이고 저장한 값은 없다', async () => {
    const state = await make(memoryStorage().storage).read('VIRTUAL-1');

    expect(state).toMatchObject({
      printer: 'VIRTUAL-1',
      hasPrinter: true,
      sizeSource: 'driver',
      saved: null,
      envPinned: false,
      driver: { widthMm: 100, heightMm: 50 },
      media: { widthMm: 100, heightMm: 50, kind: 'gap', gapMm: 2, speed: 4, density: 8 },
    });
  });

  it('프린터 이름을 싣지 않으면 출력되는 가상 프린터를 읽는다', async () => {
    await expect(make(memoryStorage().storage).read()).resolves.toMatchObject({
      printer: 'VIRTUAL-1',
    });
  });

  it('저장하면 그 값이 이기고, 브라우저 저장소에 남아 새로 만든 통로도 같은 값을 읽는다', async () => {
    const { map, storage } = memoryStorage();
    const saved = await make(storage).save(SETTINGS, 'VIRTUAL-1');

    expect(saved.sizeSource).toBe('saved');
    expect(saved.media).toMatchObject({
      widthMm: 50,
      heightMm: 30,
      kind: 'bline',
      linerWidthMm: 52,
    });
    expect(map.has(`${VIRTUAL_LABEL_MEDIA_KEY}.VIRTUAL-1`)).toBe(true);

    await expect(make(storage).read('VIRTUAL-1')).resolves.toMatchObject({ saved: SETTINGS });
  });

  it('`null` 로 저장하면 지우고 드라이버 크기로 돌아간다', async () => {
    const { map, storage } = memoryStorage();
    const shell = make(storage);
    await shell.save(SETTINGS, 'VIRTUAL-1');

    const cleared = await shell.save(null, 'VIRTUAL-1');

    expect(cleared).toMatchObject({ saved: null, sizeSource: 'driver' });
    expect(map.size).toBe(0);
  });

  it('범위를 벗어난 값은 셸처럼 저장하지 않고 던진다', async () => {
    const { map, storage } = memoryStorage();

    await expect(make(storage).save({ ...SETTINGS, speed: 9 }, 'VIRTUAL-1')).rejects.toThrow(
      '범위',
    );
    await expect(
      make(storage).save({ ...SETTINGS, linerWidthMm: 40 }, 'VIRTUAL-1'),
    ).rejects.toThrow('범위');
    expect(map.size).toBe(0);
  });

  it('꺼진 가상 프린터 2 는 읽기 · 저장 · 보정이 모두 실패한다', async () => {
    const shell = make(memoryStorage().storage);

    await expect(shell.read('VIRTUAL-2')).rejects.toThrow('꺼져');
    await expect(shell.save(SETTINGS, 'VIRTUAL-2')).rejects.toThrow('꺼져');
    await expect(shell.calibrate('VIRTUAL-2')).rejects.toThrow('꺼져');
    await expect(shell.calibrate('VIRTUAL-1')).resolves.toBeUndefined();
  });

  it('저장소가 막혀도 이번 실행에서는 저장한 값을 따른다', async () => {
    const shell = createVirtualLabelMedia({
      okName: 'VIRTUAL-1',
      offName: 'VIRTUAL-2',
      driver: null,
      storage: () => {
        throw new Error('blocked');
      },
    });

    await expect(shell.read()).resolves.toMatchObject({ sizeSource: 'default', saved: null });
    await expect(shell.save(SETTINGS)).resolves.toMatchObject({ sizeSource: 'saved' });
    await expect(shell.read()).resolves.toMatchObject({ saved: SETTINGS });
  });

  /* 배선 — `pop-main.tsx` 는 불러 들이면 화면 전부가 딸려 오므로 원문을 읽는다(`pop-main.test.ts` 와 같은 방법). */
  it('가상 프린터 셸에만 붙는다 — 설치본(셸이 `window.pop` 을 심음)은 이 자리를 지나지 않는다', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/pop-main.tsx'), 'utf8');
    const virtualShell = source.slice(source.indexOf('function virtualPrinterShell()'));

    expect(virtualShell).toMatch(/labelMedia: createVirtualLabelMedia\(/);
    expect(source).toMatch(/import\.meta\.env\.DEV && window\.pop === undefined/);
  });
});
