import { Radio } from '@crefle/web-ui';
import { LOCALE_NAMES, LOCALE_WORD, LOCALES, messages, type Locale } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { loadLocaleChoice, saveLocaleChoice } from '../../patterns/locale-choice';
import { keepWorkerThroughReload } from '../../patterns/worker-session';
import './language.css';

const t = messages.shellHome.settings.language;

const restartApp = () => {
  keepWorkerThroughReload();
  window.location.reload();
};

export const LANGUAGE_LABEL = Object.values(LOCALE_WORD).join(' · ');

const DEVICE = 'device';
const CODES = Object.keys(LOCALES) as Locale[];

export interface LanguageSettingProps {
  trigger: (open: () => void, current: string) => ReactNode;
  onSaved?: () => void;
}

export const LanguageSetting = ({ trigger, onSaved = restartApp }: LanguageSettingProps) => {
  const [saved, setSaved] = useState<Locale | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Locale | null>(null);

  useEffect(() => {
    let alive = true;

    void loadLocaleChoice().then((choice) => {
      if (alive) setSaved(choice);
    });

    return () => {
      alive = false;
    };
  }, []);

  const nameOf = (choice: Locale | null): string =>
    choice === null ? t.device : LOCALE_NAMES[choice];

  const start = () => {
    setPicked(saved ?? null);
    setOpen(true);
  };

  const save = async () => {
    await saveLocaleChoice(picked);
    setSaved(picked);
    setOpen(false);
    onSaved();
  };

  return (
    <>
      {trigger(start, saved === undefined ? '' : nameOf(saved))}

      <ConfirmDialog
        open={open}
        title={LANGUAGE_LABEL}
        cancelLabel={t.cancel}
        proceedLabel={t.save}
        proceedDisabled={saved === undefined || picked === saved}
        onCancel={() => {
          setOpen(false);
        }}
        onProceed={() => {
          void save();
        }}
      >
        <fieldset className="language-setting" aria-label={LANGUAGE_LABEL}>
          {[null, ...CODES].map((choice) => (
            <Radio
              key={choice ?? DEVICE}
              name="app-language"
              value={choice ?? DEVICE}
              checked={picked === choice}
              onChange={() => {
                setPicked(choice);
              }}
            >
              {nameOf(choice)}
            </Radio>
          ))}
        </fieldset>
      </ConfirmDialog>
    </>
  );
};
