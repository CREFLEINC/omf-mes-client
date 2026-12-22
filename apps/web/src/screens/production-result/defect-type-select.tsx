import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { masterName } from '../../patterns/master-name';
import { PuDialog, PuEmpty, PuIcon, PuScrollList } from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { defectLabelOf, type DefectMajor } from './defect-draft';

const t = messages.productionResult.flow.defects;
const selectText = messages.popChrome.selectDialog;

interface TypeOption {
  id: number;
  name: string;
  label: string;
}

const optionsOf = (major: DefectMajor): TypeOption[] =>
  major.minors.map((code) => {
    const name = masterName(code, code.defectName);
    return { id: code.defectCodeId, name, label: `${major.name} › ${name}` };
  });

const searchKey = (text: string): string => text.trim().toLocaleLowerCase('ko-KR');

const DefectTypeDialog = ({
  title,
  majors,
  value,
  onPick,
  onClose,
}: {
  title: string;
  majors: readonly DefectMajor[];
  value: number | null;
  onPick: (defectCodeId: number) => void;
  onClose: () => void;
}) => {
  const [query, setQuery] = useState('');
  const [majorId, setMajorId] = useState<number | null>(
    () =>
      majors.find((major) => major.minors.some((code) => code.defectCodeId === value))?.majorId ??
      null,
  );
  const needle = searchKey(query);
  const isSearching = needle !== '';
  const major = majors.find((candidate) => candidate.majorId === majorId) ?? majors[0];
  const shown = isSearching
    ? majors.flatMap(optionsOf).filter((option) => searchKey(option.label).includes(needle))
    : major === undefined
      ? []
      : optionsOf(major);

  return (
    <PuDialog title={title} onClose={onClose} closeLabel={messages.popUniform.dialog.cancel}>
      <div className={majors.length > 1 ? 'pr-dpick has-majors' : 'pr-dpick'}>
        <PuSearchBox
          label={t.search}
          heading={t.type}
          placeholder={t.search}
          value={query}
          onChange={setQuery}
          className="pr-dpick-search"
        />
        {majors.length > 1 && (
          <PuScrollList label={t.major} className="pr-dpick-majors">
            <div role="group" aria-label={t.major}>
              {majors.map((candidate) => {
                const isOn = !isSearching && candidate === major;
                return (
                  <button
                    key={candidate.majorId}
                    type="button"
                    data-scroll-row={candidate.majorId}
                    className={isOn ? 'pu-opt is-on' : 'pu-opt'}
                    aria-pressed={isOn}
                    onClick={() => {
                      setQuery('');
                      setMajorId(candidate.majorId);
                    }}
                  >
                    <span>{candidate.name}</span>
                    <span className="tail">{candidate.minors.length}</span>
                  </button>
                );
              })}
            </div>
          </PuScrollList>
        )}
        {shown.length === 0 ? (
          <PuEmpty icon="search" title={selectText.empty} />
        ) : (
          <PuScrollList
            key={isSearching ? `search-${needle}` : `major-${String(major?.majorId)}`}
            label={title}
            revealKey={value}
            className="pr-dpick-types"
          >
            <div role="listbox" aria-label={title}>
              {shown.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  data-scroll-row={option.id}
                  className={option.id === value ? 'pu-opt is-on' : 'pu-opt'}
                  aria-label={option.label}
                  aria-selected={option.id === value}
                  onClick={() => {
                    onPick(option.id);
                  }}
                >
                  <span>{isSearching && majors.length > 1 ? option.label : option.name}</span>
                </button>
              ))}
            </div>
          </PuScrollList>
        )}
      </div>
    </PuDialog>
  );
};

export const DefectTypeSelect = ({
  label,
  majors,
  value = null,
  onChange,
  addLabel,
  placeholder = '',
  disabled = false,
  invalid = false,
  describedBy,
  onOpen,
}: {
  label: string;
  majors: readonly DefectMajor[];
  value?: number | null;
  onChange: (defectCodeId: number) => void;
  addLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onOpen?: () => void;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const selected = defectLabelOf(majors, value);

  return (
    <div className="pop-select">
      <button
        type="button"
        role="combobox"
        className={['pu-input', 'pu-pickf', 'pop-select__trigger', invalid && 'is-need']
          .filter(Boolean)
          .join(' ')}
        disabled={disabled}
        aria-label={label}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          onOpen?.();
          setIsOpen(true);
        }}
      >
        {addLabel !== undefined && <PuIcon name="plus" />}
        <span className={addLabel === undefined && selected === null ? 'ph' : undefined}>
          {addLabel ?? selected ?? placeholder}
        </span>
        <PuIcon name="chevron" />
      </button>
      {isOpen && (
        <DefectTypeDialog
          title={selectText.title(label)}
          majors={majors}
          value={value}
          onPick={(defectCodeId) => {
            setIsOpen(false);
            onChange(defectCodeId);
          }}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </div>
  );
};
