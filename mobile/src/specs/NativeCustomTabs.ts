import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /** https only: the native side rejects other schemes. */
  open(url: string): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('CustomTabs');
