import { Button } from '@crefle/web-ui';
import type { ApiClient, PopRelease } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from './api-context';
import { PuConfirm } from './pop-uniform';

const t = messages.popChrome.update;

export const POP_UPDATE_CHECK_MS = 30 * 60_000;

export const popReleaseKey = ['pop-release', 'latest'] as const;

const buildIdKey = ['pop-release', 'build-id'] as const;

type InstallFailure = keyof typeof t.failed;

type InstallOutcome = { ok: true } | { ok: false; reason: InstallFailure };

interface PopUpdateBridge {
  app: { buildId: () => Promise<string> };
  update: {
    install: (
      release: Pick<PopRelease, 'buildId' | 'sha256' | 'sizeBytes'>,
    ) => Promise<InstallOutcome>;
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

const lookupRelease = async (client: ApiClient['client']): Promise<PopRelease | null> => {
  try {
    const { data, response } = await client.GET('/app/pop-releases/latest');

    return response.ok && isPopRelease(data) ? data : null;
  } catch {
    return null;
  }
};

export const usePopUpdate = (enabled: boolean): PopRelease | null => {
  const { client } = useApiClient();
  const bridge = updateBridge();
  const buildId = useQuery({
    queryKey: buildIdKey,
    queryFn: async () => (await bridge?.app.buildId()) ?? '',
    enabled: bridge !== null,
    staleTime: Infinity,
    retry: false,
  });
  const current = buildId.data ?? '';
  const latest = useQuery({
    queryKey: popReleaseKey,
    queryFn: () => lookupRelease(client),
    enabled: enabled && current !== '',
    refetchInterval: POP_UPDATE_CHECK_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const release = latest.data ?? null;

  return release !== null && release.buildId !== current ? release : null;
};

type Phase =
  | { step: 'ask' }
  | { step: 'downloading' }
  | { step: 'started' }
  | { step: 'failed'; reason: InstallFailure };

const UpdateDialog = ({ release, onClose }: { release: PopRelease; onClose: () => void }) => {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ step: 'ask' });
  const isBusy = phase.step === 'downloading' || phase.step === 'started';

  const install = async (): Promise<void> => {
    const bridge = updateBridge();

    if (bridge === null) {
      setPhase({ step: 'failed', reason: 'unsupported' });

      return;
    }

    setPhase({ step: 'downloading' });

    const outcome = await bridge.update
      .install({ buildId: release.buildId, sha256: release.sha256, sizeBytes: release.sizeBytes })
      .catch((): InstallOutcome => ({ ok: false, reason: 'download-failed' }));

    if (outcome.ok) {
      setPhase({ step: 'started' });

      return;
    }

    setPhase({ step: 'failed', reason: outcome.reason });

    if (outcome.reason === 'changed')
      void queryClient.invalidateQueries({ queryKey: popReleaseKey });
  };

  return (
    <PuConfirm
      title={t.title}
      confirmLabel={phase.step === 'failed' ? t.retry : t.confirm}
      cancelLabel={phase.step === 'started' ? t.close : t.cancel}
      busy={phase.step === 'downloading'}
      confirmDisabled={isBusy}
      onConfirm={() => {
        void install();
      }}
      onCancel={() => {
        if (phase.step !== 'downloading') onClose();
      }}
    >
      <p>{t.body}</p>
      <p className="pop-update__build">{t.build(release.buildId)}</p>
      {phase.step === 'downloading' && <p role="status">{t.downloading}</p>}
      {phase.step === 'started' && <p role="status">{t.started}</p>}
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
        <UpdateDialog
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
