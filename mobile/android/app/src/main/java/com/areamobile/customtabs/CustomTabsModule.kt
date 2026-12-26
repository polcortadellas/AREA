package com.areamobile.customtabs

import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import com.areamobile.specs.NativeCustomTabsSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

class CustomTabsModule(reactContext: ReactApplicationContext) :
  NativeCustomTabsSpec(reactContext) {

  override fun getName() = NAME

  override fun open(url: String, promise: Promise) {
    val uri = Uri.parse(url)
    if (uri.scheme != "https") {
      promise.reject("invalid_url", "Only https pages can be opened")
      return
    }
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject("no_activity", "The app is not in the foreground")
      return
    }
    try {
      CustomTabsIntent.Builder().build().launchUrl(activity, uri)
      promise.resolve(null)
    } catch (e: ActivityNotFoundException) {
      promise.reject("no_browser", "No browser can open the page", e)
    }
  }

  companion object {
    const val NAME = "CustomTabs"
  }
}
