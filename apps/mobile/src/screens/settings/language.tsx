import { Radio } from '@crefle/web-ui';
import { LOCALE_NAMES, LOCALE_WORD, LOCALES, messages, type Locale } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { loadLocaleChoice, saveLocaleChoice } from '../../patterns/locale-choice';
import './language.css';

const t = messages.shellHome.settings.language;

/** 고른 언어는 다시 띄울 때 읽는다. 시험은 이것을 바꿔 끼운다. */
const restartApp = () => {
  window.location.reload();
};

/** 「언어 · Ngôn ngữ」 - 어느 언어로 떠 있어도 같은 글자다. */
export const LANGUAGE_LABEL = Object.values(LOCALE_WORD).join(' · ');

const DEVICE = 'device';
const CODES = Object.keys(LOCALES) as Locale[];

export interface LanguageSettingProps {
  /** 창을 여는 단추. 설정의 행 모양은 쓰는 쪽이 그린다. `current` 는 지금 고른 것의 이름. */
  trigger: (open: () => void, current: string) => ReactNode;
  /** 저장한 뒤 할 일. 기본은 앱을 다시 띄운다. */
  onSaved?: () => void;
}

/**
 * 앱 언어 고르기 - 여는 단추 · 고르는 창(PDA 사용성 점검 2-8).
 *
 * 처음에는 기기 언어를 따른다. 고르면 그 언어로 고정하고 앱을 다시 띄운다 - 화면들이 문구를 실릴 때
 * 붙잡아 두므로 떠 있는 채로는 바뀌지 않는다. 언어 이름은 그 언어의 글자로 적는다.
 */
export const LanguageSetting = ({ trigger, onSaved = restartApp }: LanguageSettingProps) => {
  /* 고른 언어. 고른 적이 없으면 null(기기 언어 따름). 아직 못 읽었으면 undefined. */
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
        /* 바꾼 것이 없으면 다시 띄울 까닭이 없다. */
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
