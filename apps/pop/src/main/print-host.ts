
import type { ChildProcessWithoutNullStreams } from 'node:child_process';

import { RAW_PRINTER_HELPER } from './raw-print';

export const buildPrintHostScript = (): string =>
  [
    '$ErrorActionPreference = ' + "'Stop'",
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'try {',
    `  Add-Type -TypeDefinition @'${RAW_PRINTER_HELPER}'@`,
    '  Add-Type -AssemblyName System.Drawing',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
    "[Console]::Out.WriteLine('READY')",
    'while ($true) {',
    '  $line = [Console]::In.ReadLine()',
    '  if ($null -eq $line) { break }',
    '  if ($line.Trim() -eq "") { continue }',
    '  $id = ""',
    '  try {',
    '    $job = $line | ConvertFrom-Json',
    '    $id = [string]$job.id',
    "    if ($job.kind -eq 'default') {",
    '      $out = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName',
    "    } elseif ($job.kind -eq 'probe') {",
    '      $s = New-Object System.Drawing.Printing.PrinterSettings',
    '      if ($job.device) { $s.PrinterName = $job.device }',
    '      $p = $s.DefaultPageSettings.PaperSize',
    '      $out = ("{0} {1}" -f $p.Width, $p.Height)',
    '    } else {',
    '      if ($job.device) { $target = $job.device } else { $target = (New-Object System.Drawing.Printing.PrintDocument).PrinterSettings.PrinterName }',
    '      $bytes = [System.IO.File]::ReadAllBytes($job.path)',
    '      [OmfRawPrinter]::Send($target, $job.name, $bytes)',
    '      $out = ""',
    '    }',
    "    [Console]::Out.WriteLine('OK ' + $id + ' ' + $out)",
    '  } catch {',
    '    $msg = ($_.Exception.Message -replace "[\\r\\n]+", " ")',
    "    [Console]::Out.WriteLine('ERR ' + $id + ' ' + $msg)",
    '  }',
    '}',
  ].join('\n');

export const encodeJobLine = (job: Record<string, unknown>): string =>
  `${JSON.stringify(job).replace(
    /[\u0080-￿]/gu,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )}\n`;

export class PrintHostDownError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrintHostDownError';
  }
}

export interface PrintHostOptions {
  start: () => ChildProcessWithoutNullStreams;
  timeoutMs: number;
}

export interface PrintHost {
  print(job: { path: string; name: string; device?: string }): Promise<void>;
  defaultPrinter(): Promise<string>;
  probe(device?: string): Promise<string>;
  warm(): void;
  dispose(): void;
}

interface Pending {
  resolve: (value: string) => void;
  reject: (error: Error) => void;
}

export const createPrintHost = ({ start, timeoutMs }: PrintHostOptions): PrintHost => {
  let child: ChildProcessWithoutNullStreams | null = null;
  let ready: Promise<void> | null = null;
  let nextId = 1;
  const pending = new Map<string, Pending>();
  let chain: Promise<unknown> = Promise.resolve();

  const failAll = (error: Error): void => {
    for (const each of pending.values()) each.reject(error);
    pending.clear();
  };

  const stop = (reason: string): void => {
    const current = child;
    child = null;
    ready = null;
    failAll(new PrintHostDownError(reason));
    if (current !== null) current.kill('SIGKILL');
  };

  const launch = (): Promise<void> => {
    if (ready !== null) return ready;
    let proc: ChildProcessWithoutNullStreams;

    try {
      proc = start();
    } catch (cause) {
      return Promise.reject(
        new PrintHostDownError(cause instanceof Error ? cause.message : String(cause)),
      );
    }
    child = proc;
    let buffer = '';
    let stderr = '';

    ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new PrintHostDownError('인쇄 도우미가 준비되지 않았다'));
        stop('인쇄 도우미가 준비되지 않았다');
      }, timeoutMs);

      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk: string) => {
        buffer += chunk;
        let newline = buffer.indexOf('\n');

        while (newline >= 0) {
          const line = buffer.slice(0, newline).replace(/\r$/u, '');
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');

          if (line === 'READY') {
            clearTimeout(timer);
            resolve();
            continue;
          }
          const matched = /^(OK|ERR) (\S+) ?(.*)$/u.exec(line);
          if (matched === null) continue;
          const [, status, id, rest = ''] = matched;
          const waiter = pending.get(id ?? '');
          if (waiter === undefined) continue;
          pending.delete(id ?? '');
          if (status === 'OK') waiter.resolve(rest);
          else waiter.reject(new Error(rest.trim() || '인쇄가 실패했다'));
        }
      });
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });
      const down = (why: string): void => {
        clearTimeout(timer);
        if (child !== proc) return;
        const reason = stderr.trim() || why;
        reject(new PrintHostDownError(reason));
        stop(reason);
      };
      proc.on('error', (error) => {
        down(error.message);
      });
      proc.on('exit', () => {
        down('인쇄 도우미가 끝났다');
      });
    });

    return ready;
  };

  const run = (job: Record<string, unknown>): Promise<string> => {
    const task = chain.then(async () => {
      await launch();
      const current = child;
      if (current === null) throw new PrintHostDownError('인쇄 도우미가 없다');
      const id = String(nextId);
      nextId += 1;

      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          stop('프린터가 응답하지 않아 인쇄를 끊었다');
        }, timeoutMs);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          },
        });
        current.stdin.write(encodeJobLine({ ...job, id }));
      });
    });
    chain = task.catch(() => undefined);

    return task;
  };

  return {
    print: async ({ path, name, device }) => {
      await run({ kind: 'print', path, name, device: device ?? null });
    },
    probe: (device) => run({ kind: 'probe', device: device ?? null }),
    defaultPrinter: () => run({ kind: 'default' }),
    warm: () => {
      launch().catch(() => undefined);
    },
    dispose: () => {
      const current = child;
      child = null;
      ready = null;
      failAll(new PrintHostDownError('인쇄 도우미를 닫았다'));
      current?.stdin.end();
      current?.kill();
    },
  };
};
