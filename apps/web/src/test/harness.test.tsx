import { Button } from '@crefle/web-ui';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('테스트 실행 기반', () => {
  it('DS Button을 렌더하고 접근성 이름으로 조회할 수 있다', () => {
    render(<Button>저장</Button>);

    expect(screen.getByRole('button', { name: '저장' })).toBeInTheDocument();
  });
});
