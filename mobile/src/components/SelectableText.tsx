import { useEffect, useState } from 'react';
import { AccessibilityInfo, Text, type TextProps } from 'react-native';

/**
 * Text that can be selected and copied, except while a screen reader is on:
 * selectable text takes the focus on Android, which moves TalkBack away from
 * the control in use. TalkBack has its own command to copy what it reads.
 */
export function SelectableText(props: Omit<TextProps, 'selectable'>) {
  const [screenReader, setScreenReader] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled().then(
      enabled => active && setScreenReader(enabled),
      () => undefined,
    );
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      setScreenReader,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return <Text {...props} selectable={!screenReader} />;
}
