import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SelectField, type SelectFieldProps } from './select-field';

const renderField = (overrides: Partial<SelectFieldProps> = {}) => {
  const onChange = vi.fn();

  render(
    <SelectField
      label="상위그룹"
      options={[{ value: '101', label: 'GRP-A · 프레스 구역' }]}
      value=""
      onChange={onChange}
      {...overrides}
    />,
  );

  return { onChange };
};

describe('SelectField — 보조 문구의 우선순위', () => {
  it('오류가 목록 안내를 밀어낸다', () => {
    renderField({ error: '상위 그룹을 고르세요.', note: '선택지가 앞쪽 일부만 보입니다.' });

    expect(screen.getByText('상위 그룹을 고르세요.')).toBeInTheDocument();
    expect(screen.queryByText('선택지가 앞쪽 일부만 보입니다.')).not.toBeInTheDocument();
  });

  it('잠긴 칸에 오류가 함께 있으면 오류가 선다', () => {
    renderField({
      error: '상위 그룹을 고르세요.',
      disabled: true,
      disabledReason: '저장이 끝난 뒤에',
    });

    expect(screen.getByText('상위 그룹을 고르세요.')).toBeInTheDocument();
    expect(screen.queryByText('저장이 끝난 뒤에')).not.toBeInTheDocument();
  });

  it('잠긴 칸에서는 잠긴 사유가 목록 안내를 밀어낸다', () => {
    renderField({ disabled: true, disabledReason: '저장이 끝난 뒤에', note: '앞쪽 일부만' });

    expect(screen.getByText('저장이 끝난 뒤에')).toBeInTheDocument();
    expect(screen.queryByText('앞쪽 일부만')).not.toBeInTheDocument();
  });

  it('열린 칸에서는 목록 안내가 선다', () => {
    renderField({ disabled: false, disabledReason: '저장이 끝난 뒤에', note: '앞쪽 일부만' });

    expect(screen.getByText('앞쪽 일부만')).toBeInTheDocument();
    expect(screen.queryByText('저장이 끝난 뒤에')).not.toBeInTheDocument();
  });

  it('보조 문구가 컨트롤의 설명으로 이어진다', () => {
    renderField({ error: '상위 그룹을 고르세요.' });

    const describedBy = screen
      .getByRole('combobox', { name: '상위그룹' })
      .getAttribute('aria-describedby');

    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? '')).toHaveTextContent('상위 그룹을 고르세요.');
  });
});
