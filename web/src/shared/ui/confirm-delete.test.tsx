import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { expectNoA11yViolations } from '@/test/axe';
import { UnlinkedServicesWarning } from '@/features/services';
import { ConfirmDelete } from './confirm-delete';

function DialogHarness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete
      </button>
      {open && (
        <ConfirmDelete
          variant="dialog"
          workflowName="Daily digest"
          onConfirm={onConfirm}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}

describe('ConfirmDelete', () => {
  it('opens on Cancel, traps Tab, closes on Esc and gives focus back', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<DialogHarness onConfirm={onConfirm} />);

    const opener = screen.getByRole('button', { name: 'Delete' });
    await user.click(opener);
    const dialog = screen.getByRole('alertdialog', {
      name: 'Delete “Daily digest”?',
    });
    expect(dialog).toHaveAccessibleDescription(
      'This permanently deletes the workflow and all of its execution history. This can’t be undone.',
    );
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const confirm = screen.getByRole('button', { name: 'Delete workflow' });
    expect(cancel).toHaveFocus();

    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();

    await expectNoA11yViolations(document.body);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('locks both buttons and shows progress while deleting', () => {
    render(
      <ConfirmDelete
        variant="dialog"
        workflowName="Daily digest"
        deleting
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Deleting…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
});

describe('UnlinkedServicesWarning', () => {
  it('names the services with display names in both variants', () => {
    render(
      <MemoryRouter>
        <UnlinkedServicesWarning variant="compact" services={['github']} />
        <UnlinkedServicesWarning services={['github', 'discord']} />
      </MemoryRouter>,
    );
    const [compact, full] = screen.getAllByRole('status');
    expect(compact).toHaveTextContent(
      'GitHub isn’t linked. This workflow won’t run until it is.',
    );
    expect(full).toHaveTextContent(
      'This workflow uses GitHub and Discord, which aren’t linked to your account yet.',
    );
    expect(full).toHaveTextContent('It won’t run until you link them.');
  });
});
