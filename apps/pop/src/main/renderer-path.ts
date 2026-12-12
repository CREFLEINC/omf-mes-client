import { isAbsolute, join, relative } from 'node:path';

export type Resolved =
  | { kind: 'file'; path: string }
  | { kind: 'fallback'; path: string }
  | { kind: 'forbidden' }
  | { kind: 'not-found' };

export interface ResolveInput {
  rendererDir: string;
  pathname: string;
  existsSync: (path: string) => boolean;
  path?: { join: typeof join; relative: typeof relative; isAbsolute: typeof isAbsolute };
}

export function looksLikeAsset(pathname: string): boolean {
  const last = pathname.split('/').pop() ?? '';
  return /\.[A-Za-z0-9]+$/.test(last);
}

export function resolveRendererPath({
  rendererDir,
  pathname,
  existsSync,
  path = { join, relative, isAbsolute },
}: ResolveInput): Resolved {
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const target = path.join(rendererDir, relativePath);

  const rel = path.relative(rendererDir, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return { kind: 'forbidden' };

  if (existsSync(target)) return { kind: 'file', path: target };

  if (looksLikeAsset(relativePath)) return { kind: 'not-found' };

  const index = path.join(rendererDir, 'index.html');
  return existsSync(index) ? { kind: 'fallback', path: index } : { kind: 'not-found' };
}
