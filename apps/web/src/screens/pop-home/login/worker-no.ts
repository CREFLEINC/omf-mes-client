
const EXPECTED_LENGTH = 6;

const DIGITS_ONLY = /^\d+$/;

export const canSubmit = (workerNo: string): boolean => workerNo.trim() !== '';

export const looksUnusual = (workerNo: string): boolean => {
  const trimmed = workerNo.trim();

  if (trimmed === '') return false;

  return trimmed.length !== EXPECTED_LENGTH || !DIGITS_ONLY.test(trimmed);
};
