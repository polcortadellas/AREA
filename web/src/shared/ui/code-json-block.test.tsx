import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CodeJsonBlock } from './code-json-block';

describe('CodeJsonBlock', () => {
  const data = { message_id: '1309', channel_id: '1187', posted_at: 'now' };

  it('starts collapsed with a summary, expands, and copies the JSON', async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    render(
      <CodeJsonBlock
        title="Output"
        data={data}
        emptyText="No output recorded."
      />,
    );

    const toggle = screen.getByRole('button', { name: /Output\s*3 fields/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByText(
        'message_id: "1309" · channel_id: "1187" · posted_at: "now"',
      ),
    ).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/"posted_at": "now"/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy Output' }));
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(data, null, 2));
    expect(await screen.findByRole('status')).toHaveTextContent('Copied');
  });

  it('shows the empty text, with nothing to expand or copy', () => {
    render(
      <CodeJsonBlock
        title="Output"
        data={null}
        emptyText="No output recorded."
      />,
    );
    expect(screen.getByText('No output recorded.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Output\s*empty/ }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: /Copy/ }),
    ).not.toBeInTheDocument();
  });
});
