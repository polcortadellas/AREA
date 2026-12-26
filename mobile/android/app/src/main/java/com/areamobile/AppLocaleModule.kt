package com.areamobile

import android.app.LocaleManager
import android.os.Build
import android.os.LocaleList
import com.areamobile.specs.NativeAppLocaleSpec
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/**
 * Tells Android which language the app shows, so TalkBack and the system
 * dialogs follow the language switcher. React Native only supports this on iOS
 * (accessibilityLanguage). Android 13+; older versions keep the device language.
 */
class AppLocaleModule(reactContext: ReactApplicationContext) : NativeAppLocaleSpec(reactContext) {

  override fun setLanguage(languageTag: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      reactApplicationContext
          .getSystemService(LocaleManager::class.java)
          .applicationLocales = LocaleList.forLanguageTags(languageTag)
    }
  }
}

class AppLocalePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == NativeAppLocaleSpec.NAME) AppLocaleModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(
        NativeAppLocaleSpec.NAME to
            ReactModuleInfo(
                name = NativeAppLocaleSpec.NAME,
                className = NativeAppLocaleSpec.NAME,
                canOverrideExistingModule = false,
                needsEagerInit = false,
                isCxxModule = false,
                isTurboModule = true,
            )
    )
  }
}
