import { CrewSections, type CrewSectionsProps } from './crew-sections';
import { DetailInspections } from './detail-inspections';

export interface DetailQualityProps {
  workOrderId: number;
  crew: Pick<CrewSectionsProps, 'crew' | 'isLoading' | 'isError'>;
}

export const DetailQuality = ({ workOrderId, crew }: DetailQualityProps) => (
  <div className="work-order-progress-tab-body">
    <div className="work-order-progress-tab-pair" data-ratio="wide-last">
      <div className="work-order-progress-tab-stack">
        <CrewSections {...crew} show="defects" />
      </div>
      <DetailInspections workOrderId={workOrderId} />
    </div>
  </div>
);
