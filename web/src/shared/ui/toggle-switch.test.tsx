import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToggleSwitch } from './toggle-switch';

describe('ToggleSwitch', () => {
  it('reports the next state on click and from the keyboard', async () => {
    const onCheckedChange = vi.fn();
    render(
      <ToggleSwitch
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Active state for Digest"
      />,
    );
    const toggle = screen.getByRole('switch', {
      name: 'Active state for Digest',
    });
    expect(toggle).not.toBeChecked();

    await userEvent.click(toggle);
    await userEvent.keyboard(' ');
    expect(onCheckedChange.mock.calls).toEqual([[true], [true]]);
  });

  it('is busy, locked and still focusable while pending', async () => {
    const onCheckedChange = vi.fn();
    render(
      <ToggleSwitch
        checked
        pending
        onCheckedChange={onCheckedChange}
        label="Active state for Digest"
      />,
    );
    const toggle = screen.getByRole('switch');

    await userEvent.click(toggle);
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-busy', 'true');
    expect(toggle).toHaveFocus();
  });
});
