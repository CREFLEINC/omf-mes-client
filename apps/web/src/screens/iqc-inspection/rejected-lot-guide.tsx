import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useNavigate } from 'react-router';

const t = messages.iqcInspection.result.followUp;

const SUPPLIER_RETURN_PATH = '/logistics/supplier-return';

export interface RejectedLotGuideProps {
  nonconformanceId: number | null;
}

export const RejectedLotGuide = ({ nonconformanceId }: RejectedLotGuideProps) => {
  const navigate = useNavigate();

  return (
    <section className="iqc-inspection-rejected-guide" aria-label={t.title}>
      <h4>
        <Icon name="info" size={20} aria-hidden />
        {t.title}
      </h4>
      <p>{t.body}</p>
      {nonconformanceId === null && <p className="field-note">{t.noNonconformance}</p>}
      <div className="iqc-inspection-rejected-guide-actions">
        <Button
          type="button"
          variant="outlined"
          className="app-button-neutral"
          size="md"
          onClick={() => void navigate(SUPPLIER_RETURN_PATH)}
        >
          {t.toSupplierReturn}
        </Button>
      </div>
    </section>
  );
};
