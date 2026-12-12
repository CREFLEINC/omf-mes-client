import { describe, expect, it } from 'vitest';

import { buildListPrintersScript, buildRawPrintScript, rawPrintScriptArgs } from './raw-print';

describe('원시 바이트 전송 스크립트', () => {
  const job = { dataPath: 'C:\\job\\label.prn', jobName: 'LOT-1' };

  it('지정한 프린터로 보낸다', () => {
    expect(buildRawPrintScript({ ...job, deviceName: 'TSC TH240 Series' })).toContain(
      "$target = 'TSC TH240 Series'",
    );
  });

  it('자료 형식을 RAW 로 못 박는다', () => {
    expect(buildRawPrintScript(job)).toContain('pDataType = "RAW"');
  });

  it('보낸 바이트 수를 확인한다', () => {
    expect(buildRawPrintScript(job)).toContain('written != data.Length');
  });

  it('지정이 없으면 OS 기본 프린터에 맡긴다', () => {
    expect(buildRawPrintScript(job)).toContain('PrinterSettings.PrinterName');
  });

  it('프린터 이름의 작은따옴표를 벗어난다', () => {
    expect(buildRawPrintScript({ ...job, deviceName: "Sam's TSC" })).toContain("'Sam''s TSC'");
  });

  it('바이트를 그대로 넘긴다', () => {
    const script = buildRawPrintScript(job);

    expect(script).toContain("ReadAllBytes('C:\\job\\label.prn')");
    expect(script).toContain('[OmfRawPrinter]::Send($target,');
  });

  it('자료 경로의 작은따옴표를 벗어난다', () => {
    expect(buildRawPrintScript({ ...job, dataPath: "C:\\it's\\label.prn" })).toContain(
      "ReadAllBytes('C:\\it''s\\label.prn')",
    );
  });

  it('실패하면 0 이 아닌 종료 코드를 낸다', () => {
    expect(buildRawPrintScript(job)).toContain('exit 1');
  });

  it('사유를 stderr 로 흘린다 — Write-Error 로 다시 던지지 않는다', () => {
    const script = buildRawPrintScript(job);

    expect(script).toContain('[Console]::Error.WriteLine($_.Exception.Message)');
    expect(script).not.toContain('Write-Error');
  });

  it('작업 이름을 함께 싣는다', () => {
    expect(buildRawPrintScript(job)).toContain("'LOT-1'");
  });

  it.each([
    ['자료 경로', { ...job, dataPath: "C:\\it's\\label.prn" }, "'C:\\it''s\\label.prn'"],
    ['작업 이름', { ...job, jobName: "LOT'1" }, "'LOT''1'"],
  ])('%s 의 작은따옴표를 벗어난다', (_name, given, expected) => {
    expect(buildRawPrintScript(given)).toContain(expected);
  });

  it('실패하면 사유를 stderr 로 흘린다', () => {
    expect(buildRawPrintScript(job)).toContain('[Console]::Error.WriteLine');
  });

  it('실패하면 0 이 아닌 종료 코드를 낸다', () => {
    expect(buildRawPrintScript(job)).toContain('exit 1');
  });

  it('스크립트를 파일로 넘긴다 — 명령줄 따옴표 처리를 셸에 맡기지 않는다', () => {
    expect(rawPrintScriptArgs('C:\\job\\raw-print.ps1')).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      'C:\\job\\raw-print.ps1',
    ]);
  });
});

describe('프린터 목록 스크립트', () => {
  it('이름과 기본 여부를 함께 보여 준다', () => {
    const script = buildListPrintersScript();

    expect(script).toContain('GetPrintQueues()');
    expect(script).toContain('DefaultPrintQueue.Name');
  });

  it('인쇄하지 않는다', () => {
    const script = buildListPrintersScript();

    expect(script).not.toContain('AddJob');
    expect(script).not.toContain('$stream');
  });

  it('실패하면 0 이 아닌 종료 코드를 낸다', () => {
    expect(buildListPrintersScript()).toContain('exit 1');
  });
});

describe('실패를 삼키지 않는다', () => {
  it.each([
    ['라벨 인쇄', buildRawPrintScript({ dataPath: 'C:\\a.prn', jobName: 'J' })],
    ['프린터 목록', buildListPrintersScript()],
  ])('%s — 어셈블리 적재가 try 안에 있다', (_name, script) => {
    expect(script.indexOf('try {')).toBeLessThan(script.indexOf('Add-Type'));
  });
});
