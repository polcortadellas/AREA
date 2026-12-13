import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ServiceBadge } from '@/shared/ui/service-badge';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('shows an icon and a label for every status, never colour alone', () => {
    render(
      <>
        <StatusBadge kind="workflow" status="paused" />
        <StatusBadge kind="run" status="DEAD" />
        <StatusBadge kind="step" status="SKIPPED" />
      </>,
    );
    for (const label of ['Paused', 'Dead', 'Skipped']) {
      expect(screen.getByText(label).querySelector('svg')).not.toBeNull();
    }
    expect(screen.getByText('Dead')).toHaveClass('bg-destructive');
    expect(screen.getByText('Skipped')).toHaveClass('border-dashed');
  });
});

describe('ServiceBadge', () => {
  it('shows the display name, and a monogram for an unknown service', () => {
    render(
      <>
        <ServiceBadge service="github" showName />
        <ServiceBadge service="openweather" showName />
      </>,
    );
    expect(screen.getByText('GitHub')).toBeInTheDocument();
    expect(screen.getByText('Openweather')).toBeInTheDocument();
    expect(screen.getByText('OP')).toBeInTheDocument();
  });
});
