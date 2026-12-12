import { Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import { levelIconOf, levelNameOf } from '../../patterns/location-tree-cell';
import { Select } from '../../patterns/select';
import { UsageChip } from '../../patterns/usage-chip';
import type { Location } from './types';

const t = messages.warehouseLocation;

type LevelSubject = Pick<Location, 'locationLevelCode' | 'systemRoleCode'>;

export interface LocationIdentityProps {
  subject: LevelSubject;
  code: string;
  alias: string;
  isActive?: boolean | undefined;
}

export interface IdentityHeaderProps {
  icon: { name: string; tone: string };
  kind: string | null;
  code: string;
  codeLabel: string;
  name: string;
  nameLabel?: string | undefined;
  chips?: ReactNode;
  isActive?: boolean | undefined;
}

export const IdentityHeader = ({
  icon,
  kind,
  code,
  codeLabel,
  name,
  nameLabel,
  chips,
  isActive,
}: IdentityHeaderProps) => {
  const trimmedName = name.trim();

  return (
    <div className="location-identity">
      <span className={`location-identity-icon is-${icon.tone}`}>
        <Icon name={icon.name} size={24} />
      </span>
      <div className="location-identity-text">
        {kind !== null && <span className="location-identity-level">{kind}</span>}
        <div className="location-identity-name">
          <output className="location-identity-code" aria-label={codeLabel}>
            {code}
          </output>
          {trimmedName !== '' &&
            (nameLabel === undefined ? (
              <span className="location-identity-alias">{trimmedName}</span>
            ) : (
              <output className="location-identity-alias" aria-label={nameLabel}>
                {trimmedName}
              </output>
            ))}
        </div>
      </div>
      {(chips !== undefined || isActive !== undefined) && (
        <div className="location-identity-chips">
          {chips}
          {isActive !== undefined && <UsageChip isActive={isActive} />}
        </div>
      )}
    </div>
  );
};

export const LocationIdentity = ({ subject, code, alias, isActive }: LocationIdentityProps) => (
  <IdentityHeader
    icon={levelIconOf(subject)}
    kind={levelNameOf(subject)}
    code={code}
    codeLabel={t.fields.locationCode}
    name={alias}
    isActive={isActive}
  />
);

export interface LocationFact {
  label: string;
  value: string;
  required?: boolean | undefined;
  error?: string | undefined;
  changed?: boolean | undefined;
  wide?: boolean | undefined;
  control?: ReactNode;
  edit?: {
    onChange: (value: string) => void;
    disabled?: boolean;
    select?: { value: string; options: { value: string; label: string }[] } | undefined;
  };
}

const EditableFact = ({
  fact,
  labelId,
}: {
  fact: LocationFact & { edit: NonNullable<LocationFact['edit']> };
  labelId: string;
}) => {
  const [editing, setEditing] = useState(false);
  const select = fact.edit.select;
  const current = select === undefined ? fact.value : select.value;
  const [original, setOriginal] = useState(current);

  if (editing && select !== undefined) {
    return (
      <div className="location-facts-edit">
        <Select
          size="sm"
          aria-labelledby={labelId}
          options={select.options}
          placeholder={t.placeholders.select(fact.label)}
          value={select.value}
          disabled={fact.edit.disabled}
          invalid={fact.error !== undefined}
          onChange={fact.edit.onChange}
        />
        <IconButton
          size="sm"
          icon="check"
          aria-label={t.factEdit.done(fact.label)}
          onClick={() => setEditing(false)}
        />
        {fact.error !== undefined && <span className="field-error">{fact.error}</span>}
      </div>
    );
  }

  if (editing) {
    return (
      <div className="location-facts-edit">
        <TextField
          size="sm"
          aria-labelledby={labelId}
          placeholder={t.placeholders.enter(fact.label)}
          value={fact.value}
          autoFocus
          disabled={fact.edit.disabled}
          error={fact.error}
          onChange={(event) => fact.edit.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') setEditing(false);
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              fact.edit.onChange(original);
              setEditing(false);
            }
          }}
        />
        <IconButton
          size="sm"
          icon="check"
          aria-label={t.factEdit.done(fact.label)}
          onClick={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="location-facts-value">
      <output aria-labelledby={labelId} title={fact.value}>
        {fact.value.trim() === '' ? messages.common.reference.empty : fact.value}
      </output>
      <IconButton
        size="sm"
        icon="edit"
        aria-label={t.factEdit.start(fact.label)}
        disabled={fact.edit.disabled}
        onClick={() => {
          setOriginal(current);
          setEditing(true);
        }}
      />
      {fact.error !== undefined && <span className="field-error">{fact.error}</span>}
    </div>
  );
};

export const LocationFacts = ({ facts }: { facts: readonly LocationFact[] }) => {
  const baseId = useId();
  return (
    <dl className="location-facts">
      {facts.map((fact, index) => {
        const id = `${baseId}-${String(index)}`;
        return (
          <div
            key={fact.label}
            className={[
              'location-facts-row',
              fact.changed === true ? 'is-changed' : '',
              fact.wide === true ? 'is-wide' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <dt>
              <span id={id}>{fact.label}</span>
              {fact.required === true && (
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              )}
            </dt>
            <dd>
              {fact.control !== undefined ? (
                fact.control
              ) : fact.edit === undefined ? (
                <output aria-labelledby={id} title={fact.value}>
                  {fact.value}
                </output>
              ) : (
                <EditableFact fact={{ ...fact, edit: fact.edit }} labelId={id} />
              )}
              {fact.error !== undefined && fact.edit === undefined && (
                <span className="field-error">{fact.error}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

export const DialogSection = ({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) => (
  <section
    className={className === undefined ? 'location-section' : `location-section ${className}`}
    aria-label={title}
  >
    <h3 className="location-section-title">{title}</h3>
    {children}
  </section>
);

export const countSubtree = (items: readonly Location[], locationId: number): number => {
  const children = new Map<number, number[]>();
  for (const item of items) {
    const parentId = item.parentLocationId;
    if (parentId === null || parentId === undefined || parentId === item.locationId) continue;
    children.set(parentId, [...(children.get(parentId) ?? []), item.locationId]);
  }
  const seen = new Set<number>();
  const stack = [locationId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return seen.size;
};

export const ConfirmTarget = ({
  tone,
  icon,
  code,
  name,
  line,
  children,
}: {
  tone: 'danger' | 'warning' | 'success';
  icon: string;
  code: string;
  name?: string | null | undefined;
  line?: string | undefined;
  children?: ReactNode;
}) => {
  const alias = name?.trim() ?? '';
  return (
    <div className="location-confirm">
      <span className={`location-confirm-icon is-${tone}`}>
        <Icon name={icon} size={24} />
      </span>
      <div className="location-confirm-text">
        <p className="location-confirm-target">
          <strong>{code}</strong>
          {alias !== '' && <span className="location-confirm-alias">{alias}</span>}
        </p>
        {line !== undefined && <p className="location-confirm-line">{line}</p>}
        {children}
      </div>
    </div>
  );
};
