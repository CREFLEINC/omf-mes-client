export const psQuote = (value: string): string => `'${value.replace(/'/g, "''")}'`;

export interface WindowsPrintJob {
  imagePath: string;
  deviceName?: string;
  jobName: string;
}

export function buildPrintScript({ imagePath, deviceName, jobName }: WindowsPrintJob): string {
  const chooseDevice =
    deviceName === undefined
      ? ''
      : [
          `  $doc.PrinterSettings.PrinterName = ${psQuote(deviceName)}`,
          '  if (-not $doc.PrinterSettings.IsValid) { throw ' +
            psQuote('프린터를 찾을 수 없습니다: ') +
            ` + ${psQuote(deviceName)} }`,
        ].join('\n') + '\n';

  return [
    '$ErrorActionPreference = ' + psQuote('Stop'),
    '$image = $null',
    '$doc = $null',
    'try {',
    '  Add-Type -AssemblyName System.Drawing',
    `  $image = [System.Drawing.Image]::FromFile(${psQuote(imagePath)})`,
    '  $doc = New-Object System.Drawing.Printing.PrintDocument',
    chooseDevice + `  $doc.DocumentName = ${psQuote(jobName)}`,
    '  $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController',
    '  $script:pageError = $null',
    '  $script:pagesDrawn = 0',
    '  $doc.add_PrintPage({',
    '    param($sender, $e)',
    '    try {',
    '      $e.Graphics.DrawImage($image, $e.PageBounds)',
    '      $script:pagesDrawn = $script:pagesDrawn + 1',
    '    } catch { $script:pageError = $_.Exception.Message }',
    '  })',
    '  $doc.Print()',
    '  if ($script:pageError) { throw ' +
      psQuote('라벨을 그리지 못했습니다: ') +
      ' + $script:pageError }',
    '  if ($script:pagesDrawn -lt 1) { throw ' +
      psQuote('인쇄할 내용이 만들어지지 않았습니다.') +
      ' }',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
    'finally { if ($doc) { $doc.Dispose() }; if ($image) { $image.Dispose() } }',
  ].join('\n');
}

export const printScriptArgs = (scriptPath: string): string[] => [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  scriptPath,
];

export const buildDefaultPrinterScript = (): string =>
  [
    '$ErrorActionPreference = "Stop"',
    'try {',
    '  Add-Type -AssemblyName System.Drawing',
    '  $s = New-Object System.Drawing.Printing.PrinterSettings',
    '  Write-Output $s.PrinterName',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');

export const parseDefaultPrinterName = (stdout: string): string | null => {
  const name = stdout.split(/\r?\n/)[0]?.trim() ?? '';

  return name === '' ? null : name;
};

export const buildSetDefaultPrinterScript = (deviceName: string): string =>
  [
    '$ErrorActionPreference = ' + psQuote('Stop'),
    'try {',
    "  $windowsKey = 'HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows'",
    "  Set-ItemProperty -Path $windowsKey -Name 'LegacyDefaultPrinterMode' -Value 1 -Type DWord",
    `  (New-Object -ComObject WScript.Network).SetDefaultPrinter(${psQuote(deviceName)})`,
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');
