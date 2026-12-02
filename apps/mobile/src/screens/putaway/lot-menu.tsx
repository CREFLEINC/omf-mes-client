import { Icon } from '@crefle/web-ui';
import { useEffect, useRef } from 'react';

export interface LotMenuItem {
  icon: string;
  label: string;
  onSelect: () => void;
}

/**
 * 작업 카드 오른쪽 ⋮ 를 누르면 카드 위에 겹쳐 뜨는 작은 메뉴(사용자 결정 2026-12-02, 시안 A) — 자주 쓰지 않는 「임시 적치」 ·
 * 「다른 LOT 고르기」를 바닥 바에서 걷어 여기 모은다. 늘 같은 자리라 찾기 쉽고, 위치를 스캔하기 전에도 쓸 수 있다.
 * 바깥을 누르거나 Esc 로 닫는다. 항목은 48px 이상 줄.
 */
export const LotMenu = ({
  label,
  items,
  onClose,
}: {
  label: string;
  items: readonly LotMenuItem[];
  onClose: () => void;
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target) === true) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="putaway__menu" role="menu" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className="putaway__menu-item"
          onClick={() => {
            onClose();
            item.onSelect();
          }}
        >
          <Icon name={item.icon} size={24} />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};
