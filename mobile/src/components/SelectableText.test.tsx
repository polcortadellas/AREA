import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { SelectableText } from './SelectableText';

const isEnabled = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled');

afterAll(() => isEnabled.mockRestore());

describe('SelectableText', () => {
  it('can be selected without a screen reader', async () => {
    isEnabled.mockResolvedValue(false);
    await render(<SelectableText>run-1</SelectableText>);
    await act(async () => {});
    expect(screen.getByText('run-1')).toHaveProp('selectable', true);
  });

  it('does not take the focus from a screen reader', async () => {
    isEnabled.mockResolvedValue(true);
    await render(<SelectableText>run-1</SelectableText>);
    await act(async () => {});
    expect(screen.getByText('run-1')).toHaveProp('selectable', false);
  });
});
