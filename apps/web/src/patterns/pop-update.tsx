import { Button, Progress } from '@crefle/web-ui';
import type { ApiClient, PopRelease } from '@omf-mes/api-client';
import { activeLocale, messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { useApiClient } from './api-context';
import { PuButton, PuConfirm } from './pop-uniform';

const t = messages.popChrome.update;

export const POP_UPDATE_CHECK_MS = 30 * 60_000;

export const POP_UPDATE_LATE_MS = 60_000;

export const popReleaseKey = ['pop-release', 'latest'] as const;

const buildIdKey = ['pop-release', 'build-id'] as const;

const versionNameKey = ['pop-release', 'version-name'] as const;

type InstallFailure = keyof typeof t.failed;

type InstallOutcome = { ok: true } | { ok: false; reason: InstallFailure };

interface DownloadProgress {
  received: number;
  total: number;
}

const MEGABYTE = 1024 * 1024;

const megabytes = (bytes: number): string => (bytes / MEGABYTE).toFixed(1);

const percentOf = ({ received, total }: DownloadProgress): number =>
  total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : 0;

interface PopUpdateBridge {
  app: { buildId: () => Promise<string>; versionName?: () => Promise<string> };
  update: {
    install: (
      release: Pick<PopRelease, 'buildId' | 'sha256' | 'sizeBytes'> & { locale: string },
    ) => Promise<InstallOutcome>;
    onProgress?: (listener: (progress: DownloadProgress) => void) => () => void;
  };
}

const isUpdateBridge = (value: unknown): value is PopUpdateBridge => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as { app?: { buildId?: unknown }; update?: { install?: unknown } };

  return (
    typeof candidate.app?.buildId === 'function' && typeof candidate.update?.install === 'function'
  );
};

const updateBridge = (): PopUpdateBridge | null => {
  const pop = (globalThis as { pop?: unknown }).pop;

  return isUpdateBridge(pop) ? pop : null;
};

const SHA256 = /^[0-9a-f]{64}$/;

export const isPopRelease = (body: unknown): body is PopRelease => {
  if (typeof body !== 'object' || body === null) return false;

  const candidate = body as Record<string, unknown>;

  return (
    typeof candidate.buildId === 'string' &&
    candidate.buildId !== '' &&
    typeof candidate.versionName === 'string' &&
    typeof candidate.publishedAt === 'string' &&
    typeof candidate.sha256 === 'string' &&
    SHA256.test(candidate.sha256) &&
    typeof candidate.sizeBytes === 'number' &&
    Number.isInteger(candidate.sizeBytes) &&
    candidate.sizeBytes > 0
  );
};

export type ReleaseLookup =
  { kind: 'release'; release: PopRelease } | { kind: 'none' } | { kind: 'failed' };

const NOT_FOUND = 404;

const lookupRelease = async (
  client: ApiClient['client'],
  signal?: AbortSignal,
): Promise<ReleaseLookup> => {
  try {
    const { data, response } = await client.GET('/app/pop-releases/latest', { signal });

    if (response.status === NOT_FOUND) return { kind: 'none' };

    return response.ok && isPopRelease(data)
      ? { kind: 'release', release: data }
      : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
};

export const usePopBuildId = (): string => {
  const bridge = updateBridge();
  const buildId = useQuery({
    queryKey: buildIdKey,
    queryFn: async () => (await bridge?.app.buildId()) ?? '',
    enabled: bridge !== null,
    staleTime: Infinity,
    retry: false,
  });

  return buildId.data ?? '';
};

export const readPopVersionName = async (): Promise<string> =>
  (await updateBridge()?.app.versionName?.()) ?? '';

export const usePopVersionName = (): string => {
  const bridge = updateBridge();
  const versionName = useQuery({
    queryKey: versionNameKey,
    queryFn: readPopVersionName,
    enabled: bridge !== null,
    staleTime: Infinity,
    retry: false,
  });

  return versionName.data ?? '';
};

export const PopVersionTag = () => {
  const versionName = usePopVersionName();

  return versionName === '' ? null : (
    <span className="pop-nav-top__version">{t.version(versionName)}</span>
  );
};

export const usePopReleaseCheck = (enabled: boolean) => {
  const { client } = useApiClient();
  const bridge = updateBridge();
  const current = usePopBuildId();
  const latest = useQuery({
    queryKey: popReleaseKey,
    queryFn: ({ signal }) => lookupRelease(client, signal),
    enabled: enabled && current !== '',
    refetchInterval: POP_UPDATE_CHECK_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });

  return {
    isShell: bridge !== null,
    current,
    lookup: latest.data ?? null,
    checkedAt: latest.dataUpdatedAt === 0 ? null : new Date(latest.dataUpdatedAt),
    isChecking: latest.isFetching,
    check: () => latest.refetch(),
  };
};

export const newerRelease = (lookup: ReleaseLookup | null, current: string): PopRelease | null =>
  lookup?.kind === 'release' && lookup.release.buildId !== current ? lookup.release : null;

export const usePopUpdate = (enabled: boolean): PopRelease | null => {
  const { current, lookup } = usePopReleaseCheck(enabled);

  return newerRelease(lookup, current);
};

type Phase =
  | { step: 'ask' }
  | { step: 'downloading'; progress: DownloadProgress }
  | { step: 'started' }
  | { step: 'failed'; reason: InstallFailure };

const RestartLine = ({
  parts,
  className,
}: {
  parts: { before: string; time: string; after: string };
  className: string;
}) => (
  <p className={className}>
    {parts.before}
    <em>{parts.time}</em>
    {parts.after}
  </p>
);

const RestartStrip = () => (
  <ol className="pop-update__strip" aria-label={t.stripLabel}>
    <li>
      {t.strip.download}
      <small>{t.strip.downloadTime}</small>
    </li>
    <li>
      {t.strip.admin}
      <small>{t.strip.adminTime}</small>
    </li>
    <li className="is-off">
      {t.strip.off}
      <small>{t.strip.offTime}</small>
    </li>
    <li className="is-on">{t.strip.on}</li>
  </ol>
);

const VersionLine = ({ release }: { release: PopRelease }) => {
  const currentName = usePopVersionName();

  return (
    <p className="pop-update__versions">
      {currentName !== '' && (
        <>
          <span>{t.version(currentName)}</span>
          <span aria-hidden="true">→</span>
        </>
      )}
      <b>{t.version(release.versionName)}</b>
      <span className="pop-update__build">{t.build(release.buildId)}</span>
    </p>
  );
};

const STEP_KEYS = ['download', 'admin', 'restart'] as const;

const stepClass = (index: number, current: number): string =>
  index < current ? 'is-done' : index === current ? 'is-now' : '';

const InstallScreen = ({
  release,
  phase,
  onClose,
}: {
  release: PopRelease;
  phase: Extract<Phase, { step: 'downloading' | 'started' }>;
  onClose: () => void;
}) => {
  const titleId = useId();
  const [isLate, setLate] = useState(false);
  const isStarted = phase.step === 'started';

  useEffect(() => {
    if (!isStarted) return undefined;

    const timer = setTimeout(() => {
      setLate(true);
    }, POP_UPDATE_LATE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [isStarted]);

  const progress = phase.step === 'downloading' ? phase.progress : null;
  const isReceived = progress !== null && progress.total > 0 && progress.received >= progress.total;
  const current = isStarted ? 2 : isReceived ? 1 : 0;
  const amount =
    progress === null
      ? ''
      : t.progress(percentOf(progress), megabytes(progress.received), megabytes(progress.total));

  return createPortal(
    <div className="pop-update-screen" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <h2 id={titleId}>{t.screenTitle(release.versionName)}</h2>
      <ol className="pop-update-screen__steps">
        {STEP_KEYS.map((key, index) => (
          <li
            key={key}
            className={stepClass(index, current)}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className="pop-update-screen__no">{index < current ? '✓' : index + 1}</span>
            {t.steps[key]}
          </li>
        ))}
      </ol>
      {progress !== null && (
        <div className="pop-update-screen__bar">
          <Progress
            value={progress.received}
            max={progress.total > 0 ? progress.total : 1}
            tone={isReceived ? 'success' : 'primary'}
            label={t.downloading}
            valueText={amount}
          />
          <p className="pop-update-screen__amount">{amount}</p>
        </div>
      )}
      <p className="pop-update-screen__status" role="status">
        {isStarted ? t.started : isReceived ? t.waitingAdmin : t.downloading}
      </p>
      <RestartLine parts={t.screenRestart} className="pop-update-screen__restart" />
      <p className="pop-update-screen__power">{t.keepPower}</p>
      {isLate && (
        <div className="pop-update-screen__late">
          <p role="alert">{t.late}</p>
          <PuButton onClick={onClose}>{t.close}</PuButton>
        </div>
      )}
    </div>,
    document.body,
  );
};

export const PopUpdateDialog = ({
  release,
  onClose,
}: {
  release: PopRelease;
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ step: 'ask' });

  const install = async (): Promise<void> => {
    const bridge = updateBridge();

    if (bridge === null) {
      setPhase({ step: 'failed', reason: 'unsupported' });

      return;
    }

    setPhase({ step: 'downloading', progress: { received: 0, total: release.sizeBytes } });

    const stopListening = bridge.update.onProgress?.((progress) => {
      setPhase({ step: 'downloading', progress });
    });
    const outcome = await bridge.update
      .install({
        buildId: release.buildId,
        sha256: release.sha256,
        sizeBytes: release.sizeBytes,
        locale: activeLocale(),
      })
      .catch((): InstallOutcome => ({ ok: false, reason: 'download-failed' }))
      .finally(() => {
        stopListening?.();
      });

    if (outcome.ok) {
      setPhase({ step: 'started' });

      return;
    }

    setPhase({ step: 'failed', reason: outcome.reason });

    if (outcome.reason === 'changed')
      void queryClient.invalidateQueries({ queryKey: popReleaseKey });
  };

  if (phase.step === 'downloading' || phase.step === 'started')
    return <InstallScreen release={release} phase={phase} onClose={onClose} />;

  return (
    <PuConfirm
      title={t.title}
      confirmLabel={phase.step === 'failed' ? t.retry : t.confirm}
      cancelLabel={t.cancel}
      onConfirm={() => {
        void install();
      }}
      onCancel={onClose}
    >
      <VersionLine release={release} />
      <RestartLine parts={t.restart} className="pop-update__restart" />
      <RestartStrip />
      <p className="pop-update__keep">{t.keep}</p>
      {phase.step === 'failed' && <p role="alert">{t.failed[phase.reason]}</p>}
    </PuConfirm>
  );
};

export const PopUpdateButton = ({ enabled }: { enabled: boolean }) => {
  const release = usePopUpdate(enabled);
  const [isOpen, setOpen] = useState(false);

  if (release === null) return null;

  return (
    <>
      <Button
        className="pop-logout pop-nav-top__update"
        variant="outlined"
        size="md"
        aria-label={t.buttonLabel(release.versionName)}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t.button}
      </Button>
      {isOpen && (
        <PopUpdateDialog
          key={release.buildId}
          release={release}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
};
