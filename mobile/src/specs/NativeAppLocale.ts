import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /** Sets the language Android uses for this app, as a BCP 47 tag ("es"). */
  setLanguage(languageTag: string): void;
}

// Null where the native code is missing: Jest.
export default TurboModuleRegistry.get<Spec>('AppLocale');
