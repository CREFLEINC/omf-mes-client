import { describe, expect, it } from 'vitest';

import {
  buildDefaultPrinterScript,
  buildPrintScript,
  buildSetDefaultPrinterScript,
  parseDefaultPrinterName,
  printScriptArgs,
  psQuote,
} from './windows-print';

describe('Windows 인쇄 스크립트', () => {
  it('작은따옴표를 벗어난다', () => {
    expect(psQuote("C:\\it's\\a.png")).toBe("'C:\\it''s\\a.png'");
  });

  it('지정한 프린터로 보낸다', () => {
    expect(
      buildPrintScript({ imagePath: 'C:\\a.png', deviceName: 'TSC TH240', jobName: 'LOT-1' }),
    ).toContain("PrinterName = 'TSC TH240'");
  });

  it('지정이 없으면 프린터를 정하지 않는다', () => {
    expect(buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' })).not.toContain(
      'PrinterName',
    );
  });

  it('대지 전체에 그린다 — 여백 영역에 그리면 라벨이 잘린다', () => {
    const script = buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' });

    expect(script).toContain('$e.PageBounds');
    expect(script).not.toContain('MarginBounds');
  });

  it('대화상자를 띄우지 않는다', () => {
    expect(buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' })).toContain(
      'StandardPrintController',
    );
  });

  it('끝나면 그림과 문서를 놓아 준다', () => {
    expect(buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' })).toContain('Dispose');
  });

  it('스크립트를 파일로 넘긴다 — 명령줄 따옴표 처리를 셸에 맡기지 않는다', () => {
    expect(printScriptArgs('C:\\job\\print.ps1')).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      'C:\\job\\print.ps1',
    ]);
  });
});

describe('기본 프린터 조회', () => {
  it('인쇄가 쓰는 것과 같은 출처에 묻는다 — PrinterSettings 의 기본값', () => {
    const script = buildDefaultPrinterScript();

    expect(script).toContain('System.Drawing.Printing.PrinterSettings');
    expect(script).toContain('$s.PrinterName');
  });

  it('⛔ WMI 로 따로 묻지 않는다 — 답이 갈릴 여지를 두지 않는다', () => {
    expect(buildDefaultPrinterScript()).not.toContain('Win32_Printer');
  });

  it('이름을 읽는다 — 앞뒤 공백과 줄바꿈을 털어 낸다', () => {
    expect(parseDefaultPrinterName('  HPRT HT800 \r\n')).toBe('HPRT HT800');
  });

  it('여러 줄이 와도 첫 줄만 쓴다', () => {
    expect(parseDefaultPrinterName('HPRT HT800\n경고: 어쩌고')).toBe('HPRT HT800');
  });

  it('⛔ 빈 줄을 이름으로 쓰지 않는다 — 프린터가 없는 단말에서 빈 문자열이 온다', () => {
    expect(parseDefaultPrinterName('')).toBeNull();
    expect(parseDefaultPrinterName('   \n')).toBeNull();
  });
});

describe('그림 인쇄 — 실패를 알린다', () => {
  const script = (): string =>
    buildPrintScript({
      imagePath: 'C:\\job\\label.png',
      deviceName: 'HPRT HT800',
      jobName: 'LOT-1',
    });

  it('⛔ 실패하면 종료 코드를 세운다 — 종료 코드만 보는 부르는 쪽에 실패가 건너간다', () => {
    expect(script()).toContain('exit 1');
  });

  it('사유를 표준 오류로 남긴다 — 기록에 그 문장이 적힌다', () => {
    expect(script()).toContain('[Console]::Error.WriteLine($_.Exception.Message)');
  });

  it('⛔ Write-Error 를 쓰지 않는다 — Stop 이 그것마저 올려 exit 에 닿지 못한다', () => {
    expect(script()).not.toContain('Write-Error');
  });

  it('그림 읽기와 프린터 준비가 모두 try 안에 있다 — 인쇄 직전의 실패도 잡힌다', () => {
    const built = script();
    const tryAt = built.indexOf('try {');
    const catchAt = built.indexOf('} catch { [Console]::Error');

    expect(tryAt).toBeGreaterThanOrEqual(0);
    expect(built.indexOf('FromFile')).toBeGreaterThan(tryAt);
    expect(built.indexOf('FromFile')).toBeLessThan(catchAt);
    expect(built.indexOf('$doc.Print()')).toBeLessThan(catchAt);
  });

  it('프린터 이름을 세운 뒤 유효한지 확인한다', () => {
    const built = script();

    expect(built).toContain('$doc.PrinterSettings.IsValid');
    expect(built.indexOf('IsValid')).toBeLessThan(built.indexOf('$doc.Print()'));
  });

  it('이름을 주지 않으면 유효성 검사도 세우지 않는다 — OS 기본으로 가는 길이다', () => {
    const built = buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' });

    expect(built).not.toContain('IsValid');
    expect(built).toContain('exit 1');
  });

  it('끝나면 그림과 문서를 놓아 준다 — 실패한 회차에도 놓는다', () => {
    const built = script();

    expect(built).toContain('finally {');
    expect(built.indexOf('finally {')).toBeGreaterThan(built.indexOf('} catch'));
    expect(built).toContain('$image.Dispose()');
  });
});

describe('그림 인쇄 — 그리는 자리의 실패', () => {
  const script = (): string => buildPrintScript({ imagePath: 'C:\\a.png', jobName: 'LOT-1' });

  it('핸들러 안에서 오류를 받아 둔다 — 바깥 try 로는 못 잡는다', () => {
    const built = script();

    expect(built).toContain('$script:pageError');
    expect(built).toContain('catch { $script:pageError = $_.Exception.Message }');
  });

  it('받아 둔 오류를 인쇄 뒤에 던진다 — 그래야 종료 코드가 선다', () => {
    const built = script();

    expect(built.indexOf('if ($script:pageError)')).toBeGreaterThan(built.indexOf('$doc.Print()'));
  });

  it('⛔ 한 장도 못 그렸으면 실패다 — 빈 작업은 아무 데도 남지 않는다', () => {
    const built = script();

    expect(built).toContain('$script:pagesDrawn');
    expect(built).toContain('-lt 1');
  });

  it('그린 장수를 실제로 센다 — 세지 않으면 위 판정이 늘 참이 된다', () => {
    expect(script()).toContain('$script:pagesDrawn = $script:pagesDrawn + 1');
  });
});

describe('기본 프린터 바꾸기', () => {
  it('고른 프린터를 Windows 기본 프린터로 정한다', () => {
    expect(buildSetDefaultPrinterScript("Kim's TSC")).toContain(
      "(New-Object -ComObject WScript.Network).SetDefaultPrinter('Kim''s TSC')",
    );
  });

  it('Windows 가 기본 프린터를 알아서 바꾸지 않게 끈다', () => {
    const script = buildSetDefaultPrinterScript('TSC');

    expect(script).toContain("-Name 'LegacyDefaultPrinterMode' -Value 1");
    expect(script.indexOf('LegacyDefaultPrinterMode')).toBeLessThan(
      script.indexOf('SetDefaultPrinter'),
    );
  });

  it('실패하면 사유를 남기고 종료 코드를 세운다', () => {
    expect(buildSetDefaultPrinterScript('TSC')).toContain(
      '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
    );
  });
});
