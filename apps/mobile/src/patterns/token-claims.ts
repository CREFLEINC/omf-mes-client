const readPayload = (token: string): Record<string, unknown> | null => {
  const parts = token.trim().split('.');

  if (parts.length !== 3) {
    return null;
  }

  const encoded = parts[1];

  if (encoded === undefined || encoded === '') {
    return null;
  }

  let payload: unknown;

  try {
    const base64 = encoded
      .replaceAll('-', '+')
      .replaceAll('_', '/')
      .padEnd(Math.ceil(encoded.length / 4) * 4, '=');

    payload = JSON.parse(atob(base64)) as unknown;
  } catch {
    return null;
  }

  if (typeof payload !== 'object' || payload === null) {
    return null;
  }

  return payload as Record<string, unknown>;
};

const readId = (value: unknown): number | null => {
  const parsed =
    typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;

  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
};

export const readTerminalIdFromToken = (token: string): number | null => {
  const payload = readPayload(token);

  return payload === null ? null : readId(payload.sub);
};

export interface TerminalClaims {
  terminalId: number;
  terminalCode: string | null;
  plantId: number | null;
}

export const readTerminalClaims = (token: string): TerminalClaims | null => {
  const payload = readPayload(token);

  if (payload === null) {
    return null;
  }

  const terminalId = readId(payload.sub);

  if (terminalId === null) {
    return null;
  }

  const code = payload.terminalCode;

  return {
    terminalId,
    terminalCode: typeof code === 'string' && code.trim() !== '' ? code : null,
    plantId: readId(payload.plantId),
  };
};
