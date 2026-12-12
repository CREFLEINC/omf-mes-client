import { messages } from '@omf-mes/i18n';
import { useEffect, useId } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { Select } from '../../patterns/select';
import type { TemplateBasics } from '../inspection-sheet-template/basic-dialog';
import { InspectionSheetTemplateScreen } from '../inspection-sheet-template/screen';
import { INSPECTION_TYPE_OPTIONS } from './code-options';
import { FieldLabel } from './field-label';
import { InspectionStandardScreen } from './screen';
import { SHEET_TYPE, useSheetForPqc } from './type-options';

const t = messages.inspectionStandard;

const SheetTypeSelect = () => {
  const id = useId();
  const [, setSearchParams] = useSearchParams();
  return (
    <div className="field-cell inspection-standard-type-filter">
      <FieldLabel htmlFor={id} label={t.filters.inspectionType} />
      <Select
        id={id}
        options={[{ value: '', label: t.filters.typeAll }, ...INSPECTION_TYPE_OPTIONS]}
        value={SHEET_TYPE}
        onChange={(value) => {
          if (value !== SHEET_TYPE) setSearchParams(value === '' ? {} : { type: value });
        }}
      />
    </div>
  );
};

export const InspectionStandardRoute = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const sheetForPqc = useSheetForPqc();
  const isSheet = sheetForPqc && searchParams.get('type') === SHEET_TYPE;
  const location = useLocation();
  const startBasics = (location.state as { sheetBasics?: TemplateBasics } | null)?.sheetBasics;
  useEffect(() => {
    if (startBasics === undefined) return;
    setSearchParams(searchParams, { replace: true, state: null });
  }, [startBasics, searchParams, setSearchParams]);
  return isSheet ? (
    <InspectionSheetTemplateScreen typeSelect={<SheetTypeSelect />} startBasics={startBasics} />
  ) : (
    <InspectionStandardScreen />
  );
};
