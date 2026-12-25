import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import {
  LABEL_MEDIA_LIMITS,
  LABEL_SIZE_PRESETS,
  isInLabelMediaRange,
  labelMediaShell,
  type LabelMediaField,
  type LabelMediaKind,
  type LabelMediaState,
  type LabelSettings,
} from './pop-label-media';
import { printSampleLotLabel } from './pop-sample-label';
import {
  PuActionBar,
  PuButton,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuSection,
  PuTiles,
  PuUnit,
  applyKeypadKey,
  puToast,
  type PuKey,
} from './pop-uniform';

const t = messages.popChrome.labelMedia;
const settingsText = messages.popChrome.settingsScreen;

const FIELDS: readonly LabelMediaField[] = [
  'widthMm',
  'heightMm',
  'linerWidthMm',
  'gapMm',
  'offsetMm',
  'speed',
  'density',
];

const isWhole = (field: LabelMediaField): boolean => field === 'speed' || field === 'density';

const fieldLabel = (field: LabelMediaField): string =>
  ({
    widthMm: t.width,
    heightMm: t.height,
    linerWidthMm: t.linerWidth,
    gapMm: t.gap,
    offsetMm: t.offset,
    speed: t.speed,
    density: t.density,
  })[field];

interface Draft {
  manual: boolean;
  custom: boolean;
  kind: LabelMediaKind;
  values: Record<LabelMediaField, string>;
}

const presetKeyOf = (size: { widthMm: number; heightMm: number }): string | null =>
  LABEL_SIZE_PRESETS.some(
    (preset) => preset.widthMm === size.widthMm && preset.heightMm === size.heightMm,
  )
    ? `${String(size.widthMm)}x${String(size.heightMm)}`
    : null;

const SIZE_FIELDS: readonly LabelMediaField[] = ['widthMm', 'heightMm', 'linerWidthMm'];

const draftOf = (state: LabelMediaState): Draft => {
  const source = state.saved ?? null;
  const size = source?.size ?? { widthMm: state.media.widthMm, heightMm: state.media.heightMm };
  const rest = source ?? state.media;
  const liner =
    source !== null && source.size !== null ? source.linerWidthMm : (state.driver?.widthMm ?? null);

  return {
    manual: source !== null && source.size !== null,
    custom: source !== null && source.size !== null && presetKeyOf(source.size) === null,
    kind: rest.kind,
    values: {
      widthMm: String(size.widthMm),
      heightMm: String(size.heightMm),
      linerWidthMm: liner === null ? '' : String(liner),
      gapMm: String(rest.gapMm),
      offsetMm: String(rest.offsetMm),
      speed: String(rest.speed),
      density: String(rest.density),
    },
  };
};

const settingsOf = (
  draft: Draft,
): { settings: LabelSettings; invalid: null } | { settings: null; invalid: LabelMediaField } => {
  const used = FIELDS.filter((field) => draft.manual || !SIZE_FIELDS.includes(field));
  const numbers = {} as Record<LabelMediaField, number>;
  let liner: number | null = null;

  for (const field of used) {
    const raw = draft.values[field].trim();
    if (field === 'linerWidthMm' && raw === '') continue;
    const value = raw === '' ? Number.NaN : Number(raw);

    if (!isInLabelMediaRange(field, value) || (isWhole(field) && !Number.isInteger(value))) {
      return { settings: null, invalid: field };
    }

    numbers[field] = value;
    if (field === 'linerWidthMm') liner = value;
  }

  if (liner !== null && liner < numbers.widthMm) return { settings: null, invalid: 'linerWidthMm' };

  return {
    settings: {
      size: draft.manual ? { widthMm: numbers.widthMm, heightMm: numbers.heightMm } : null,
      kind: draft.kind,
      gapMm: numbers.gapMm,
      offsetMm: numbers.offsetMm,
      speed: numbers.speed,
      density: numbers.density,
      linerWidthMm: draft.manual ? liner : null,
    },
    invalid: null,
  };
};

const sameSettings = (left: LabelSettings | null, right: LabelSettings | null): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const reasonOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

export const PopLabelMediaPanel = ({
  printerName,
  hasKeypad = true,
}: {
  printerName: string | undefined;
  hasKeypad?: boolean;
}) => {
  const [shell] = useState(labelMediaShell);
  const [state, setState] = useState<LabelMediaState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [target, setTarget] = useState<LabelMediaField | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;

    if (shell === null) {
      setLoadError(t.loadFailed);
      return undefined;
    }

    shell
      .read(printerName)
      .then((read) => {
        if (!alive) return;
        setState(read);
        setDraft(draftOf(read));
      })
      .catch(() => {
        if (alive) setLoadError(t.loadFailed);
      });

    return () => {
      alive = false;
    };
  }, [shell, printerName]);

  const parsed = draft === null ? null : settingsOf(draft);
  const invalidField = parsed === null ? null : parsed.invalid;
  const draftSettings = parsed === null ? null : parsed.settings;
  const isDirty =
    state !== null &&
    draft !== null &&
    (invalidField !== null ||
      !sameSettings(draftSettings, state.saved ?? settingsOf(draftOf(state)).settings));
  const canSave = isDirty && draftSettings !== null && !busy;
  const canTest = state !== null && state.hasPrinter && !isDirty && !busy;

  const setValue = (field: LabelMediaField, value: string): void => {
    setDraft((current) =>
      current === null ? current : { ...current, values: { ...current.values, [field]: value } },
    );
  };

  const pressKey = (key: PuKey): void => {
    if (target === null || draft === null) return;
    setValue(
      target,
      applyKeypadKey(draft.values[target], key, { decimal: !isWhole(target), maxDecimals: 1 }),
    );
  };

  const save = async (settings: LabelSettings | null, done: string): Promise<void> => {
    if (shell === null) return;
    setBusy(true);
    try {
      const next = await shell.save(settings, printerName);
      setState(next);
      setDraft(draftOf(next));
      setTarget(null);
      puToast(done);
    } catch {
      puToast(t.saveFailed, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const runTest = async (kind: 'calibrate' | 'sample'): Promise<void> => {
    if (shell === null) return;
    setBusy(true);
    try {
      if (kind === 'calibrate') await shell.calibrate(printerName);
      else await printSampleLotLabel(printerName);
      puToast(kind === 'calibrate' ? t.calibrated : t.sampled);
    } catch (cause) {
      puToast(`${t.printFailed} ${reasonOf(cause)}`, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const input = (field: LabelMediaField) => {
    const limits = LABEL_MEDIA_LIMITS[field];
    const invalid = invalidField === field;

    return (
      <PuField
        label={fieldLabel(field)}
        optional={t.range(limits.min, limits.max)}
        htmlFor={`pop-label-media-${field}`}
      >
        <span className="pop-label-media__input">
          <PuInput
            id={`pop-label-media-${field}`}
            numeric
            inputMode={isWhole(field) ? 'numeric' : 'decimal'}
            value={draft?.values[field] ?? ''}
            need={invalid}
            target={hasKeypad && target === field}
            disabled={busy || draft === null || (field === 'gapMm' && draft.kind === 'continuous')}
            onFocus={() => {
              setTarget(field);
            }}
            onChange={(event) => {
              setValue(field, event.target.value.replace(/[^0-9.]/gu, ''));
            }}
          />
          {isWhole(field) ? null : <PuUnit>mm</PuUnit>}
        </span>
      </PuField>
    );
  };

  const sizeText = (width: number, height: number): string => t.sizeValue(width, height);

  const isReady = state !== null && draft !== null;

  return (
    <div className="pop-label-media-panel" role="region" aria-label={t.title}>
      <PuSection title={t.title} bodyClassName="pop-label-media-panel__body">
        {loadError !== null ? (
          <PuNote tone="bad">{loadError}</PuNote>
        ) : state === null || draft === null ? (
          <PuNote live>{t.loading}</PuNote>
        ) : (
          <div className="pop-label-media">
            <div className="pop-label-media__current">
              <PuKv
                cols2
                items={[
                  {
                    label: t.printer,
                    value:
                      state.printer === null
                        ? t.noPrinter
                        : state.printer === '(OS 기본)'
                          ? t.printerDefault
                          : state.printer,
                  },
                  {
                    label: t.size,
                    value: (
                      <>
                        {sizeText(state.media.widthMm, state.media.heightMm)}{' '}
                        <span className="pop-label-media__source">
                          {t.source[state.sizeSource]}
                        </span>
                        {state.media.linerWidthMm !== null && ' '}
                        {state.media.linerWidthMm !== null && (
                          <span className="pop-label-media__source">
                            {t.linerValue(state.media.linerWidthMm)}
                          </span>
                        )}
                      </>
                    ),
                  },
                  {
                    label: t.kind,
                    value: t.separatorValue(
                      t.kinds[state.media.kind],
                      t.mm(state.media.gapMm),
                      t.mm(state.media.offsetMm),
                    ),
                  },
                  {
                    label: t.printSettings,
                    value: t.printValue(state.media.speed, state.media.density),
                  },
                ]}
              />
              {state.saved !== null && (
                <PuButton
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    void save(null, t.cleared);
                  }}
                >
                  {t.clear}
                </PuButton>
              )}
            </div>

            <div className="pop-label-media__form">
              <PuField label={t.size}>
                <PuTiles
                  label={t.sizeMode}
                  cols={3}
                  disabled={busy}
                  value={
                    !draft.manual
                      ? 'driver'
                      : draft.custom
                        ? 'manual'
                        : (presetKeyOf({
                            widthMm: Number(draft.values.widthMm),
                            heightMm: Number(draft.values.heightMm),
                          }) ?? 'manual')
                  }
                  options={[
                    ...LABEL_SIZE_PRESETS.map((preset) => ({
                      value: `${String(preset.widthMm)}x${String(preset.heightMm)}`,
                      label: sizeText(preset.widthMm, preset.heightMm),
                    })),
                    {
                      value: 'driver',
                      label:
                        state.driver === null
                          ? t.followDriver
                          : `${t.followDriver} (${sizeText(state.driver.widthMm, state.driver.heightMm)})`,
                    },
                    { value: 'manual', label: t.manual },
                  ]}
                  onChange={(mode) => {
                    if (mode === 'driver' || mode === 'manual') {
                      setDraft({ ...draft, manual: mode === 'manual', custom: mode === 'manual' });
                      if (mode === 'driver' && (target === 'widthMm' || target === 'heightMm')) {
                        setTarget(null);
                      }
                      return;
                    }
                    const [width = '', height = ''] = mode.split('x');
                    const liner = draft.values.linerWidthMm;
                    setDraft({
                      ...draft,
                      manual: true,
                      custom: false,
                      values: {
                        ...draft.values,
                        widthMm: width,
                        heightMm: height,
                        linerWidthMm: liner !== '' && Number(liner) < Number(width) ? '' : liner,
                      },
                    });
                    if (target === 'widthMm' || target === 'heightMm') setTarget(null);
                  }}
                />
              </PuField>
              {!draft.manual && state.driver === null && (
                <PuNote tone="warn">{t.driverUnknown}</PuNote>
              )}
              {!draft.manual && state.envPinned && <PuNote>{t.envPinned}</PuNote>}
              {draft.manual && (
                <>
                  <div className="pop-label-media__row">
                    {draft.custom && input('widthMm')}
                    {draft.custom && input('heightMm')}
                    {input('linerWidthMm')}
                  </div>
                </>
              )}
            </div>
            <div className="pop-label-media__form">
              <PuField label={t.kind}>
                <PuTiles
                  label={t.kind}
                  cols={3}
                  disabled={busy}
                  value={draft.kind}
                  options={(['gap', 'bline', 'continuous'] as const).map((kind) => ({
                    value: kind,
                    label: t.kinds[kind],
                  }))}
                  onChange={(kind) => {
                    setDraft({ ...draft, kind });
                  }}
                />
              </PuField>
              <div className="pop-label-media__row is-pairs">
                {input('gapMm')}
                {input('offsetMm')}
                {input('speed')}
                {input('density')}
              </div>
              {invalidField !== null && (
                <PuNote tone="bad">
                  {invalidField === 'linerWidthMm' &&
                  isInLabelMediaRange('linerWidthMm', Number(draft.values.linerWidthMm))
                    ? t.linerNarrow
                    : t.outOfRange(
                        fieldLabel(invalidField),
                        LABEL_MEDIA_LIMITS[invalidField].min,
                        LABEL_MEDIA_LIMITS[invalidField].max,
                      )}
                </PuNote>
              )}

              <PuField label={t.test}>
                <div className="pop-label-media__test">
                  <PuButton
                    icon="reset"
                    disabled={!canTest}
                    onClick={() => {
                      void runTest('calibrate');
                    }}
                  >
                    {t.calibrate}
                  </PuButton>
                  <PuButton
                    icon="print"
                    disabled={!canTest}
                    onClick={() => {
                      void runTest('sample');
                    }}
                  >
                    {t.sample}
                  </PuButton>
                </div>
              </PuField>
              {isDirty && <PuNote tone="warn">{t.saveFirst}</PuNote>}
              {!state.hasPrinter && <PuNote tone="warn">{t.noPrinter}</PuNote>}
            </div>
          </div>
        )}
        {state !== null && draft !== null && (
          <PuActionBar>
            {isDirty && (
              <PuButton
                disabled={busy}
                onClick={() => {
                  setDraft(draftOf(state));
                  setTarget(null);
                }}
              >
                {t.cancel}
              </PuButton>
            )}
            <PuButton
              variant="primary"
              disabled={!canSave}
              onClick={() => {
                if (draftSettings !== null) void save(draftSettings, t.saved);
              }}
            >
              {t.save}
            </PuButton>
          </PuActionBar>
        )}
      </PuSection>
      {hasKeypad && (
        <PuSection title={settingsText.keypad}>
          <PuKeypad
            targetLabel={target === null ? null : fieldLabel(target)}
            decimal={target === null || !isWhole(target)}
            disabled={busy || !isReady}
            onKey={pressKey}
            onClearAll={() => {
              if (target !== null) setValue(target, '');
            }}
          />
        </PuSection>
      )}
    </div>
  );
};
