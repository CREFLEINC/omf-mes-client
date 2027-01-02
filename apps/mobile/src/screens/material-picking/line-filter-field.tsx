import { Dialog, Icon, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { ChoiceRow } from '../../patterns/choice-row';
import { FitName } from '../../patterns/fit-name';
import type { LineChoice, LineFilter } from './issue-cancel';
import '../../patterns/filter-box.css';
import './screen.css';

const t = messages.materialPicking.issueCancel;

const ALL_LINES = 'all';

const LineDialog = ({
  line,
  choices,
  total,
  onClose,
  onChange,
}: {
  line: LineFilter | null;
  choices: readonly LineChoice[];
  total: number;
  onClose: () => void;
  onChange: (line: LineFilter | null) => void;
}) => {
  const [term, setTerm] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const needle = term.trim().toLowerCase();
  const shown = choices.filter((each) => each.name.toLowerCase().includes(needle));

  useBackStep(true, onClose);

  // 창이 열리며 검색칸에 포커스가 가면 PDA 키보드가 목록을 가린다
  useEffect(() => {
    body.current?.focus();
  }, []);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t.filters.lineTitle}
      size="sm"
      className="confirm-dialog"
      showCloseButton={false}
      footer={
        <Button variant="outlined" size="lg" className="confirm-dialog__action" onClick={onClose}>
          {t.filters.close}
        </Button>
      }
    >
      <div ref={body} tabIndex={-1} className="issue-filter__lines">
        <SearchInput
          aria-label={t.filters.lineSearch}
          placeholder={t.filters.lineSearch}
          clearLabel={messages.common.itemFilter.clear}
          size="lg"
          containerClassName="filter-box"
          fullWidth
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
          }}
        />
        {shown.length === 0 && needle !== '' ? (
          <p className="picking-out__note">{t.filters.noLineMatch}</p>
        ) : (
          <ChoiceRow
            stacked
            label={t.filters.lineTitle}
            options={[
              ...(needle === ''
                ? [
                    {
                      value: ALL_LINES,
                      label: t.filters.allLines,
                      note: t.filters.lineCount(total),
                    },
                  ]
                : []),
              ...shown.map(({ key, name, count }) => ({
                value: key,
                label: name,
                note: t.filters.lineCount(count),
              })),
            ]}
            value={line?.key ?? ALL_LINES}
            onChange={(key) => {
              onChange(choices.find((each) => each.key === key) ?? null);
            }}
          />
        )}
      </div>
    </Dialog>
  );
};

export const LineFilterField = ({
  line,
  choices,
  total,
  onChange,
}: {
  line: LineFilter | null;
  choices: readonly LineChoice[];
  total: number;
  onChange: (line: LineFilter | null) => void;
}) => {
  const [choosing, setChoosing] = useState(false);
  const name = line?.name ?? t.filters.allLines;

  return (
    <>
      <Button
        variant="outlined"
        size="md"
        className="issue-filter__line"
        aria-label={t.filters.openLine(name)}
        leadingIcon={<Icon name="factory" size={18} />}
        trailingIcon={<Icon name="expand_more" size={20} />}
        onClick={() => {
          setChoosing(true);
        }}
      >
        <FitName className="issue-filter__line-name" text={name} min={11} lines={1} plain />
      </Button>
      {choosing ? (
        <LineDialog
          line={line}
          choices={choices}
          total={total}
          onClose={() => {
            setChoosing(false);
          }}
          onChange={(next) => {
            setChoosing(false);
            onChange(next);
          }}
        />
      ) : null}
    </>
  );
};
