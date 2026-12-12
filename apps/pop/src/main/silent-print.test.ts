import { describe, expect, it, vi } from 'vitest';

import type { Rendition } from './print';
import {
  type AvailablePrinter,
  type PrintPage,
  PrintTimeoutError,
  type SilentPrintDeps,
  createSilentPrinter,
  requestedPrinterName,
  resolveTerminalPrinter,
  selectPrinter,
} from './silent-print';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const label: Rendition = { bytes: PNG, format: 'png', label: 'LOT-0001' };
const report: Rendition = { bytes: PNG, format: 'pdf', label: 'RPT-0001' };

const printer = (name: string, extra: Partial<AvailablePrinter> = {}): AvailablePrinter => ({
  name,
  ...extra,
});

describe('어디로 보낼지 정한다', () => {
  it('지정한 이름이 있으면 그것을 쓴다', () => {
    expect(selectPrinter([printer('A'), printer('B')], 'B')).toEqual({
      kind: 'named',
      deviceName: 'B',
    });
  });

  it('보이는 이름으로 지정해도 찾아내되 드라이버 이름을 돌려준다', () => {
    expect(
      selectPrinter([printer('ZD421_1', { displayName: '라벨기 1호' })], '라벨기 1호'),
    ).toEqual({ kind: 'named', deviceName: 'ZD421_1' });
  });

  it('지정한 이름이 목록에 없으면 다른 프린터로 대신 보내지 않는다', () => {
    expect(selectPrinter([printer('A'), printer('B')], '없는프린터')).toEqual({ kind: 'none' });
  });

  it('지정이 없으면 OS 기본 프린터에 맡긴다', () => {
    expect(selectPrinter([printer('A'), printer('B'), printer('C')])).toEqual({
      kind: 'systemDefault',
    });
  });

  it('빈 지정은 지정하지 않은 것으로 본다 — 환경변수가 비어 있을 때다', () => {
    expect(selectPrinter([printer('A')], '   ')).toEqual({ kind: 'systemDefault' });
  });

  it('프린터가 하나도 없으면 보내지 않는다', () => {
    expect(selectPrinter([])).toEqual({ kind: 'none' });
  });
});

function fakeDeps(page: Partial<PrintPage> = {}): {
  deps: SilentPrintDeps;
  page: PrintPage;
  discarded: string[];
} {
  const discarded: string[] = [];
  const built: PrintPage = {
    load: vi.fn(async () => undefined),
    print: vi.fn(async () => undefined),
    close: vi.fn(),
    ...page,
  };

  return {
    page: built,
    discarded,
    deps: {
      openPage: () => built,
      stage: async (_bytes, format) => ({
        path: `/tmp/job.${format}`,
        filePath: `/tmp/job.${format}`,
        url: `file:///tmp/job.${format}`,
      }),
      discard: async (path) => void discarded.push(path),
    },
  };
}

describe('무음 인쇄', () => {
  it('띄운 뒤에 인쇄한다 — 그리기 전에 보내면 빈 종이가 나온다', async () => {
    const order: string[] = [];
    const { deps } = fakeDeps({
      load: async () => void order.push('load'),
      print: async () => void order.push('print'),
    });

    await createSilentPrinter(deps).print('ZD421', label);
    expect(order).toEqual(['load', 'print']);
  });

  it('형식에 맞는 확장자로 떨어뜨린 파일을 띄운다', async () => {
    const { deps, page } = fakeDeps();
    await createSilentPrinter(deps).print('ZD421', label);
    expect(page.load).toHaveBeenCalledWith('file:///tmp/job.png');
    expect(page.print).toHaveBeenCalledWith('ZD421', 'LOT-0001');
  });

  it('인쇄가 실패해도 창을 닫고 임시 파일을 지운다', async () => {
    const { deps, page, discarded } = fakeDeps({
      print: async () => {
        throw new Error('프린터 오프라인');
      },
    });

    await expect(createSilentPrinter(deps).print('ZD421', label)).rejects.toThrow(
      '프린터 오프라인',
    );
    expect(page.close).toHaveBeenCalled();
    expect(discarded).toEqual(['/tmp/job.png']);
  });

  it('창을 열지 못해도 임시 파일을 지운다', async () => {
    const { deps, discarded } = fakeDeps();
    const failing: SilentPrintDeps = {
      ...deps,
      openPage: () => {
        throw new Error('창 생성 실패');
      },
    };

    await expect(createSilentPrinter(failing).print('ZD421', label)).rejects.toThrow(
      '창 생성 실패',
    );
    expect(discarded).toEqual(['/tmp/job.png']);
  });

  it('프린터가 응답하지 않으면 상한에서 끊고 실패로 만든다', async () => {
    const { deps, page, discarded } = fakeDeps({ print: () => new Promise(() => undefined) });

    await expect(
      createSilentPrinter({ ...deps, timeoutMs: 20 }).print('ZD421', label),
    ).rejects.toThrow(PrintTimeoutError);
    expect(page.close).toHaveBeenCalled();
    expect(discarded).toEqual(['/tmp/job.png']);
  });

  it('출력물이 떠오르지 않아도 상한에서 끊는다', async () => {
    const { deps } = fakeDeps({ load: () => new Promise(() => undefined) });

    await expect(
      createSilentPrinter({ ...deps, timeoutMs: 20 }).print('ZD421', label),
    ).rejects.toThrow(PrintTimeoutError);
  });

  it('임시 파일 정리가 실패해도 인쇄 성공을 뒤집지 않는다 — 종이는 이미 나왔다', async () => {
    const { deps } = fakeDeps();
    const failing: SilentPrintDeps = {
      ...deps,
      discard: async () => {
        throw new Error('파일이 잠겨 있다');
      },
    };

    await expect(createSilentPrinter(failing).print('ZD421', label)).resolves.toBeUndefined();
  });
});

describe('OS 인쇄 경로', () => {
  it('OS 경로가 있으면 창을 열지 않는다 — 열지 않은 창은 비지도 않는다', async () => {
    const { deps, page } = fakeDeps();
    const printFile = { print: vi.fn(async () => undefined) };

    await createSilentPrinter({ ...deps, printFile }).print('ZD421', label);

    expect(page.load).not.toHaveBeenCalled();
    expect(page.print).not.toHaveBeenCalled();
    expect(printFile.print).toHaveBeenCalledWith({
      imagePath: '/tmp/job.png',
      deviceName: 'ZD421',
      jobName: 'LOT-0001',
    });
  });

  it('문서(pdf)는 OS 경로로 보내지 않는다', async () => {
    const { deps, page } = fakeDeps();
    const printFile = { print: vi.fn(async () => undefined) };
    const document: Rendition = { bytes: PNG, format: 'pdf', label: 'COA-0001' };

    await createSilentPrinter({ ...deps, printFile }).print('ZD421', document);

    expect(printFile.print).not.toHaveBeenCalled();
    expect(page.load).toHaveBeenCalledWith('file:///tmp/job.pdf');
    expect(page.print).toHaveBeenCalledWith('ZD421', 'COA-0001');
  });

  it('OS 경로가 실패해도 임시 파일을 지운다', async () => {
    const { deps, discarded } = fakeDeps();
    const printFile = {
      print: vi.fn(async () => {
        throw new Error('프린터 오프라인');
      }),
    };

    await expect(createSilentPrinter({ ...deps, printFile }).print('ZD421', label)).rejects.toThrow(
      '프린터 오프라인',
    );
    expect(discarded).toEqual(['/tmp/job.png']);
  });
});

describe('대기열 RAW 로 보내는 것', () => {
  it.each([
    ['그림(png)', label],
    ['문서(pdf)', report],
  ])(
    '%s 는 RAW 로 보내지 않는다 — 명령형 출력물만 RAW 경로를 사용한다',
    async (_name, rendition) => {
      const { deps } = fakeDeps();
      const printRaw = { print: vi.fn(async () => undefined) };
      const printFile = { print: vi.fn(async () => undefined) };

      await createSilentPrinter({ ...deps, printFile, printRaw }).print('ZD421', rendition);

      expect(printRaw.print).not.toHaveBeenCalled();
    },
  );
});

describe('보낼 곳 판정', () => {
  const printers = [
    printer('Microsoft Print to PDF'),
    printer('HPRT HT800', { displayName: '라벨기 1호' }),
  ];

  it('지정이 없으면 OS 가 알려 준 기본 프린터로 보낸다', () => {
    expect(resolveTerminalPrinter({ printers, defaultName: 'HPRT HT800' }).choice).toEqual({
      kind: 'named',
      deviceName: 'HPRT HT800',
    });
  });

  it('⛔ 목록의 첫 대를 고르지 않는다', () => {
    expect(resolveTerminalPrinter({ printers, defaultName: 'HPRT HT800' }).choice).not.toEqual({
      kind: 'named',
      deviceName: 'Microsoft Print to PDF',
    });
  });

  it('⛔ 이름을 못 알아냈으면 싣지 않는다 — 목록에서 짐작해 고르지 않는다', () => {
    expect(resolveTerminalPrinter({ printers, defaultName: null }).choice).toEqual({
      kind: 'systemDefault',
    });
  });

  it('지정값이 정한 프린터는 기본 프린터가 뒤집지 않는다', () => {
    expect(
      resolveTerminalPrinter({
        printers,
        preferred: 'Microsoft Print to PDF',
        defaultName: 'HPRT HT800',
      }).choice,
    ).toEqual({ kind: 'named', deviceName: 'Microsoft Print to PDF' });
  });

  it('프린터가 하나도 없으면 기본 프린터로도 되살리지 않는다', () => {
    expect(resolveTerminalPrinter({ printers: [], defaultName: 'HPRT HT800' }).choice).toEqual({
      kind: 'none',
    });
  });

  it('OS 이름이 목록의 표시명과 같으면 목록의 이름으로 싣는다', () => {
    expect(resolveTerminalPrinter({ printers, defaultName: '라벨기 1호' }).choice).toEqual({
      kind: 'named',
      deviceName: 'HPRT HT800',
    });
  });

  it('목록에 없는 이름이어도 OS 가 준 이름을 그대로 쓴다 — 그 프린터는 실재한다', () => {
    expect(resolveTerminalPrinter({ printers, defaultName: '창고 프린터' }).choice).toEqual({
      kind: 'named',
      deviceName: '창고 프린터',
    });
  });

  it('그때 무엇이 있었는지를 함께 낸다 — 고르지 못한 날의 단서다', () => {
    expect(resolveTerminalPrinter({ printers: [], defaultName: null }).available).toEqual([]);
    expect(resolveTerminalPrinter({ printers, defaultName: null }).available).toHaveLength(2);
  });
});

describe('화면이 고른 프린터', () => {
  const printers = [
    printer('Microsoft Print to PDF'),
    printer('HPRT HT800', { displayName: '라벨기 1호' }),
    printer('HPRT HT800 #2'),
  ];

  it('고른 것이 있으면 기동 시 지정값보다 앞선다', () => {
    expect(
      resolveTerminalPrinter({
        printers,
        preferred: 'HPRT HT800',
        requested: 'HPRT HT800 #2',
        defaultName: 'Microsoft Print to PDF',
      }).choice,
    ).toEqual({ kind: 'named', deviceName: 'HPRT HT800 #2' });
  });

  it('고르지 않았으면 지금과 같다 — 기동 시 지정값, 그다음 OS 기본', () => {
    expect(
      resolveTerminalPrinter({ printers, preferred: 'HPRT HT800', defaultName: 'HPRT HT800 #2' })
        .choice,
    ).toEqual({ kind: 'named', deviceName: 'HPRT HT800' });
    expect(
      resolveTerminalPrinter({ printers, requested: undefined, defaultName: 'HPRT HT800 #2' })
        .choice,
    ).toEqual({ kind: 'named', deviceName: 'HPRT HT800 #2' });
  });

  it('⛔ 고른 이름이 목록에 없으면 다른 프린터로 대신 보내지 않는다', () => {
    expect(
      resolveTerminalPrinter({
        printers,
        preferred: 'HPRT HT800',
        requested: '사라진 프린터',
        defaultName: 'HPRT HT800',
      }).choice,
    ).toEqual({ kind: 'none' });
  });

  it('통로 너머의 값은 문자열이고 비어 있지 않을 때만 고른 것으로 본다', () => {
    expect(requestedPrinterName(' HPRT HT800 ')).toBe('HPRT HT800');
    expect(requestedPrinterName('')).toBeUndefined();
    expect(requestedPrinterName('   ')).toBeUndefined();
    expect(requestedPrinterName(undefined)).toBeUndefined();
    expect(requestedPrinterName(null)).toBeUndefined();
    expect(requestedPrinterName(42)).toBeUndefined();
  });
});
