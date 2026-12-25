import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';

const IQC_PATH = '/logistics/iqc-inspection';
const DOCUMENT_PATH = '/logistics/document-progress';
const DISPOSITION_PATH = '/quality/dispositions';

const pathWith = (path: string, entries: Record<string, string>): string =>
  `${path}?${new URLSearchParams(entries).toString()}`;

const ScreenLink = ({ path, to, children }: { path: string; to: string; children: ReactNode }) => {
  const { session } = useSession();
  return toWebAccess(session?.permissions).allows(path) ? (
    <Link to={to}>{children}</Link>
  ) : (
    children
  );
};

export const DocumentLink = ({
  typeCode,
  documentId,
  documentNo,
}: {
  typeCode: string;
  documentId: number;
  documentNo: string;
}) => {
  if (typeCode === 'INSPECTION_REQUEST') {
    return (
      <ScreenLink path={IQC_PATH} to={pathWith(IQC_PATH, { ir: String(documentId), pd: '0' })}>
        {documentNo}
      </ScreenLink>
    );
  }
  if (typeCode === 'GOODS_ISSUE' || typeCode === 'STOCK_TRANSFER') {
    return (
      <ScreenLink
        path={DOCUMENT_PATH}
        to={pathWith(DOCUMENT_PATH, { ty: typeCode, q: documentNo, sel: String(documentId) })}
      >
        {documentNo}
      </ScreenLink>
    );
  }
  return documentNo;
};

export const DispositionLink = ({ id, no }: { id: number; no: string }) => (
  <Link to={pathWith(DISPOSITION_PATH, { nonconformanceId: String(id) })}>{no}</Link>
);

export const RejectionLink = ({ id, no }: { id: number; no: string }) => (
  <ScreenLink path={IQC_PATH} to={pathWith(IQC_PATH, { kind: 'rejection', nc: String(id) })}>
    {no}
  </ScreenLink>
);
