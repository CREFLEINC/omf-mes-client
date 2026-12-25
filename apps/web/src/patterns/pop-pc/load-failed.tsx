export const PcLoadFailed = ({
  title,
  retryLabel,
  onRetry,
}: {
  title: string;
  retryLabel: string;
  onRetry: () => void;
}) => (
  <>
    <span role="alert">{title}</span>
    <button type="button" className="psi-btn" onClick={onRetry}>
      {retryLabel}
    </button>
  </>
);
