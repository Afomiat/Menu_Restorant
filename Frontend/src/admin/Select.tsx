import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Needed when no <label> wraps the select */
  'aria-label'?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
}

const LIST_MAX = 280;

/**
 * The one dropdown of the admin: a button showing the choice and a floating list of options.
 * Works by mouse, touch and keyboard (arrows, Home/End, Enter, Escape, typing a letter).
 */
export default function Select<T extends string>({ value, options, onChange, disabled = false, id, className = '', style, ...rest }: SelectProps<T>) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<{ left: number; top: number; width: number; up: boolean; primary: string; secondary: string } | null>(null);
  const current = options.find((o) => o.value === value);

  const updatePlace = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < Math.min(LIST_MAX, options.length * 44 + 12) + 12 && r.top > below;
    // The list floats outside the page, so it takes the restaurant's colours from its button
    const computed = getComputedStyle(el);
    const primary = computed.getPropertyValue('--admin-primary').trim();
    const secondary = computed.getPropertyValue('--admin-secondary').trim();
    setPlace({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up, primary, secondary });
  }, [options.length]);

  const openList = () => {
    if (disabled) return;
    const i = options.findIndex((o) => o.value === value);
    setActive(i >= 0 ? i : options.findIndex((o) => !o.disabled));
    updatePlace();
    setOpen(true);
  };

  const close = (focus = true) => {
    setOpen(false);
    if (focus) triggerRef.current?.focus();
  };

  const choose = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    close();
    if (o.value !== value) onChange(o.value);
  };

  // Follow the button while the page scrolls or resizes; close when pressing anywhere else
  useLayoutEffect(() => {
    if (!open) return;
    updatePlace();
    const onMove = () => updatePlace();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, updatePlace]);

  // Keep the highlighted option in view
  useEffect(() => {
    if (!open || active < 0) return;
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  const step = (from: number, dir: 1 | -1) => {
    for (let i = 1; i <= options.length; i++) {
      const j = (from + dir * i + options.length) % options.length;
      if (!options[j].disabled) return j;
    }
    return from;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => step(a < 0 ? (e.key === 'ArrowDown' ? -1 : 0) : a, e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setActive(e.key === 'Home' ? step(-1, 1) : step(0, -1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (e.key.length === 1) {
      // Typing a letter jumps to the next option starting with it
      const k = e.key.toLowerCase();
      const from = active < 0 ? -1 : active;
      for (let i = 1; i <= options.length; i++) {
        const j = (from + i) % options.length;
        if (!options[j].disabled && options[j].label.toLowerCase().startsWith(k)) {
          setActive(j);
          break;
        }
      }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={rest['aria-label']}
        data-value={value}
        disabled={disabled}
        className={`ds-select ${open ? 'ds-select-open' : ''} ${className}`}
        style={style}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
      >
        <span className="ds-select-value">{current?.label ?? ''}</span>
        <ChevronDown size={18} className="ds-select-chev" aria-hidden="true" />
      </button>

      {open &&
        place &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={rest['aria-label']}
            className={`ds-select-list ${place.up ? 'ds-select-list-up' : ''}`}
            style={{
              left: Math.min(place.left, window.innerWidth - Math.max(place.width, 180) - 8),
              top: place.up ? undefined : place.top,
              bottom: place.up ? window.innerHeight - place.top : undefined,
              minWidth: place.width,
              maxHeight: LIST_MAX,
              ...(place.primary ? ({ '--admin-primary': place.primary } as CSSProperties) : {}),
              ...(place.secondary ? ({ '--admin-secondary': place.secondary } as CSSProperties) : {}),
            }}
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.value === value}
                aria-disabled={o.disabled || undefined}
                className={`ds-option ${i === active ? 'ds-option-active' : ''} ${o.value === value ? 'ds-option-on' : ''}`}
                onPointerEnter={() => !o.disabled && setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
              >
                <span>{o.label}</span>
                {o.value === value && <Check size={16} aria-hidden="true" />}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
}
