
import { psQuote } from './windows-print';

export const RAW_PRINTER_HELPER = String.raw`
using System;
using System.Runtime.InteropServices;
public static class OmfRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string src, out IntPtr h, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool StartDocPrinter(IntPtr h, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DocInfo di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true)]
  static extern bool WritePrinter(IntPtr h, IntPtr bytes, int count, out int written);

  static void Fail(string what) {
    throw new Exception(what + " (win32 error " + Marshal.GetLastWin32Error() + ")");
  }

  public static void Send(string printer, string job, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) Fail("cannot open printer: " + printer);
    try {
      DocInfo di = new DocInfo();
      di.pDocName = job;
      di.pDataType = "RAW";
      if (!StartDocPrinter(h, 1, di)) Fail("cannot start document");
      try {
        if (!StartPagePrinter(h)) Fail("cannot start page");
        IntPtr buffer = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, buffer, data.Length);
          int written;
          if (!WritePrinter(h, buffer, data.Length, out written)) Fail("cannot write to printer");
          if (written != data.Length) {
            throw new Exception("sent only " + written + " of " + data.Length + " bytes");
          }
        } finally { Marshal.FreeCoTaskMem(buffer); }
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
`;

const PRINT_SERVER_HEAD = [
  '$ErrorActionPreference = ' + psQuote('Stop'),
  'try {',
  '  Add-Type -AssemblyName System.Printing',
];

export interface RawPrinter {
  print(job: { dataPath: string; jobName: string; deviceName?: string }): Promise<void>;
}

export class RawPrinterUnavailableError extends Error {
  constructor() {
    super('라벨을 보낼 프린터를 찾을 수 없다 — 이 단말에 등록된 프린터가 없다');
    this.name = 'RawPrinterUnavailableError';
  }
}

export interface RawPrintJob {
  dataPath: string;
  deviceName?: string;
  jobName: string;
}

export function buildRawPrintScript({ dataPath, deviceName, jobName }: RawPrintJob): string {
  const chooseTarget =
    deviceName === undefined
      ? [
          '  Add-Type -AssemblyName System.Drawing',
          '  $target = (New-Object System.Drawing.Printing.PrintDocument).PrinterSettings.PrinterName',
        ]
      : [`  $target = ${psQuote(deviceName)}`];

  return [
    '$ErrorActionPreference = ' + psQuote('Stop'),
    'try {',
    `  Add-Type -TypeDefinition @'${RAW_PRINTER_HELPER}'@`,
    ...chooseTarget,
    `  $bytes = [System.IO.File]::ReadAllBytes(${psQuote(dataPath)})`,
    `  [OmfRawPrinter]::Send($target, ${psQuote(jobName)}, $bytes)`,
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');
}

export const rawPrintScriptArgs = (scriptPath: string): string[] => [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  scriptPath,
];

export function buildListPrintersScript(): string {
  return [
    ...PRINT_SERVER_HEAD,
    '  $server = New-Object System.Printing.LocalPrintServer',
    '  $default = $server.DefaultPrintQueue.Name',
    '  foreach ($q in $server.GetPrintQueues()) {',
    '    $mark = if ($q.Name -eq $default) { " (default)" } else { "" }',
    '    [Console]::Out.WriteLine($q.Name + $mark)',
    '  }',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');
}
