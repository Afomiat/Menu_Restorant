import { fireEvent, screen } from '@testing-library/react';

/** Opens a dropdown (Select.tsx), reads its option labels, and closes it again. */
export function optionLabels(trigger: HTMLElement): string[] {
  fireEvent.click(trigger);
  const labels = screen.getAllByRole('option').map((o) => o.textContent || '');
  fireEvent.keyDown(trigger, { key: 'Escape' });
  return labels;
}

/** Opens a dropdown and picks the option with this label. */
export function pickOption(trigger: HTMLElement, label: string) {
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('option', { name: label }));
}
