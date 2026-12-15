import { describe, expect, it, vi } from 'vitest';
import { uploadResultFiles } from './queries';

type Client = Parameters<typeof uploadResultFiles>[0];

const clientWith = (post: ReturnType<typeof vi.fn>): Client =>
  ({ POST: post }) as unknown as Client;

const fileOf = (name: string): File => new File(['x'], name, { type: 'text/plain' });

describe('uploadResultFiles', () => {
  it('검사 결과에 파일을 하나씩 붙인다', async () => {
    const post = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const ok = await uploadResultFiles(clientWith(post), 304, [fileOf('a.txt'), fileOf('b.txt')]);

    expect(ok).toBe(true);
    expect(post).toHaveBeenCalledTimes(2);
    const form = (post.mock.calls[0]?.[1] as { body: FormData }).body;
    expect(form.get('targetTypeCode')).toBe('INSPECTION_RESULT');
    expect(form.get('targetId')).toBe('304');
  });

  it('고른 파일이 없으면 보내지 않고 성공으로 본다', async () => {
    const post = vi.fn();
    expect(await uploadResultFiles(clientWith(post), null, [])).toBe(true);
    expect(post).not.toHaveBeenCalled();
  });

  it('결과 번호가 없으면 실패로 본다', async () => {
    const post = vi.fn();
    expect(await uploadResultFiles(clientWith(post), null, [fileOf('a.txt')])).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('서버가 거절하면 남은 파일을 보내지 않는다', async () => {
    const post = vi.fn().mockResolvedValue({ error: { code: 'INVALID' } });
    const ok = await uploadResultFiles(clientWith(post), 304, [fileOf('a.txt'), fileOf('b.txt')]);

    expect(ok).toBe(false);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
