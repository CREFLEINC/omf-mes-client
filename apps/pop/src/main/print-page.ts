
export const PRINT_PAGE_FILE = 'index.html';

export const labelFileName = (format: string): string => `label.${format}`;

export function renderPrintPage(imageFile: string): string {
  return `<!doctype html>
<meta charset="utf-8">
<title>label</title>
<style>
  /* 대지에 여백을 두지 않는다 — 라벨은 대지 크기가 곧 인쇄 영역이다. */
  @page { margin: 0; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; }
  img { display: block; width: 100%; height: 100%; object-fit: contain; }
</style>
<img src="${imageFile}" alt="">
`;
}
