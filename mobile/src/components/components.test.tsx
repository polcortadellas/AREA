import { fireEvent, render, screen } from '@testing-library/react-native';

import '../i18n';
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
        <ServiceBadge service="openweather" />
      </>,
    );
    expect(screen.getByText('GitHub')).toBeOnTheScreen();
    expect(
      screen.getByText('OP', { includeHiddenElements: true }),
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
