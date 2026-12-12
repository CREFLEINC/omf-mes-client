import {
  TemplateBasicFields,
  type TemplateBasics,
} from '../inspection-sheet-template/basic-dialog';
import { useBusinessUnitNames } from '../inspection-sheet-template/queries';

export const SheetBasicsFields = ({
  values,
  onChange,
  businessUnitIds,
}: {
  values: TemplateBasics;
  onChange: (patch: Partial<TemplateBasics>) => void;
  businessUnitIds: readonly number[];
}) => {
  const businessUnits = useBusinessUnitNames();
  return (
    <TemplateBasicFields
      part="scope"
      values={values}
      onChange={onChange}
      errors={{}}
      businessUnitIds={businessUnitIds}
      businessUnitNames={businessUnits.data ?? new Map<number, string>()}
    />
  );
};
