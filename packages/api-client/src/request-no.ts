export interface NumberedPicking {
  pickingOrderNo: string;
  issueRequestNo?: string | null;
}

export const requestNoOf = ({ issueRequestNo, pickingOrderNo }: NumberedPicking): string =>
  issueRequestNo ?? pickingOrderNo;
