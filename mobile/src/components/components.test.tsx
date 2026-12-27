import { fireEvent, render, screen } from '@testing-library/react-native';

import '../i18n';
import { JsonBlock } from './Collapsible';
import { SegmentedTabs } from './SegmentedTabs';
import { ServiceBadge } from './ServiceBadge';
import { StatusBadge } from './StatusBadge';
import { ToggleSwitch } from './ToggleSwitch';

describe('StatusBadge', () => {
  it('labels every status, including Dead and Skipped', async () => {
    await render(
      <>
        <StatusBadge kind="workflow" status="paused" />
        <StatusBadge kind="run" status="DEAD" />
        <StatusBadge kind="step" status="SKIPPED" />
        <StatusBadge kind="run" status="RUNNING" />
      </>,
    );
    for (const label of ['Paused', 'Dead', 'Skipped', 'Running']) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });
});

describe('ServiceBadge', () => {
  it('shows a display name, and a monogram for an unknown service', async () => {
    await render(
      <>
        <ServiceBadge service="github" showName />
        <ServiceBadge service="acme_crm" />
      </>,
    );
    expect(screen.getByText('GitHub')).toBeOnTheScreen();
    expect(
      screen.getByText('AC', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });
});

describe('ToggleSwitch', () => {
  it('is a named switch that reports the next value', async () => {
    const onChange = jest.fn();
    await render(
      <ToggleSwitch
        checked
        label="Active state for Demo"
        onCheckedChange={onChange}
      />,
    );
    const toggle = screen.getByRole('switch', {
      name: 'Active state for Demo',
    });
    expect(toggle).toBeChecked();
    await fireEvent.press(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('ignores presses and reports busy while pending', async () => {
    const onChange = jest.fn();
    await render(
      <ToggleSwitch
        checked={false}
        pending
        label="Active state for Demo"
        onCheckedChange={onChange}
      />,
    );
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeBusy();
    await fireEvent.press(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('JsonBlock', () => {
  it('starts collapsed with a field count and a preview, and opens', async () => {
    await render(
      <JsonBlock
        title="Output"
        data={{ id: 'msg-1', channel: 'bugs' }}
        emptyText="No output recorded."
        testID="out"
      />,
    );
    const header = screen.getByRole('button', { name: 'Output, 2 fields' });
    expect(header).not.toBeExpanded();
    expect(screen.getByText('id: "msg-1" · channel: "bugs"')).toBeOnTheScreen();

    await fireEvent.press(header);
    expect(header).toBeExpanded();
    expect(screen.getByText(/"channel": "bugs"/)).toBeOnTheScreen();
  });

  it('makes the opened data a stop of its own after the header', async () => {
    await render(
      <JsonBlock
        testID="payload"
        title="Output"
        data={{ id: 'msg-1' }}
        emptyText="No output recorded."
      />,
    );
    expect(screen.getByText('id: "msg-1"')).toHaveProp('accessible', true);
    await fireEvent.press(screen.getByTestId('payload-toggle'));
    expect(screen.getByTestId('payload-body')).toHaveProp('accessible', true);
  });

  it('says which step it belongs to', async () => {
    await render(
      <JsonBlock
        title="Output"
        context="Step 2"
        data={{ id: 'msg-1' }}
        emptyText="No output recorded."
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Output, 1 field, Step 2' }),
    ).toBeOnTheScreen();
  });

  it('shows the empty text without a toggle', async () => {
    await render(
      <JsonBlock title="Output" data={null} emptyText="No output recorded." />,
    );
    expect(screen.getByText('No output recorded.')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });
});

describe('SegmentedTabs', () => {
  it('marks the selected tab and reports a change', async () => {
    const onChange = jest.fn();
    await render(
      <SegmentedTabs
        value="runs"
        onChange={onChange}
        options={[
          { value: 'runs', label: 'Recent runs' },
          { value: 'steps', label: 'Workflow steps' },
        ]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Recent runs' })).toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Workflow steps' }));
    expect(onChange).toHaveBeenCalledWith('steps');
  });
});
