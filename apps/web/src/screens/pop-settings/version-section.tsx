import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import {
  PopUpdateDialog,
  newerRelease,
  usePopReleaseCheck,
  usePopVersionName,
} from '../../patterns/pop-update';
import {
  PuActionBar,
  PuButton,
  PuKv,
  PuNote,
  PuSection,
  type PuTone,
} from '../../patterns/pop-uniform';

const t = messages.popChrome.update;

const pad = (value: number): string => String(value).padStart(2, '0');

const clockOf = (at: Date): string =>
  `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;

export const VersionSection = ({ enabled }: { enabled: boolean }) => {
  const { isShell, current, lookup, checkedAt, isChecking, check } = usePopReleaseCheck(enabled);
  const versionName = usePopVersionName();
  const [isOpen, setOpen] = useState(false);

  if (!isShell) return null;

  const release = newerRelease(lookup, current);
  const status: { tone: PuTone; text: string } | null =
    current === ''
      ? { tone: 'info', text: t.status.dev }
      : !enabled
        ? { tone: 'info', text: t.status.unregistered }
        : lookup === null
          ? null
          : lookup.kind === 'failed'
            ? { tone: 'bad', text: t.status.failed }
            : lookup.kind === 'none'
              ? { tone: 'info', text: t.status.none }
              : release === null
                ? { tone: 'ok', text: t.status.latest }
                : { tone: 'warn', text: t.status.available(release.versionName, release.buildId) };

  return (
    <PuSection
      title={t.versionTitle}
      meta={checkedAt === null ? undefined : t.checkedAt(clockOf(checkedAt))}
      className="settings-terminal__version"
      grow={false}
    >
      <PuKv
        items={[
          { label: t.current, value: versionName === '' ? '—' : t.version(versionName) },
          { label: t.buildLabel, value: current === '' ? '—' : current },
        ]}
      />
      {isChecking ? (
        <PuNote live>{t.checking}</PuNote>
      ) : (
        status !== null && (
          <PuNote tone={status.tone} live>
            {status.text}
          </PuNote>
        )
      )}
      <PuActionBar>
        <PuButton
          icon="reset"
          disabled={current === '' || !enabled || isChecking}
          onClick={() => {
            void check();
          }}
        >
          {isChecking ? t.checking : t.check}
        </PuButton>
        {release !== null && (
          <PuButton
            variant="primary"
            onClick={() => {
              setOpen(true);
            }}
          >
            {t.install}
          </PuButton>
        )}
      </PuActionBar>
      {isOpen && release !== null && (
        <PopUpdateDialog
          key={release.buildId}
          release={release}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </PuSection>
  );
};
