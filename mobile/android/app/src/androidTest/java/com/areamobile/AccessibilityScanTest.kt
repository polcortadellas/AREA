package com.areamobile

import android.content.Intent
import android.graphics.Bitmap
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckPreset
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResult.AccessibilityCheckResultType
import com.google.android.apps.common.testing.accessibility.framework.Parameters
import com.google.android.apps.common.testing.accessibility.framework.uielement.AccessibilityHierarchyAndroid
import com.google.android.apps.common.testing.accessibility.framework.uielement.ViewHierarchyElement
import com.google.android.apps.common.testing.accessibility.framework.utils.contrast.BitmapImage
import java.util.Locale
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Runs the Accessibility Test Framework, the engine inside Google's Accessibility Scanner app, on
 * every screen in both themes: labels, touch targets, text and image contrast, duplicate items.
 *
 * It signs in to a fake server, so start from a fresh install:
 * `./gradlew connectedReleaseAndroidTest`
 */
@RunWith(AndroidJUnit4::class)
class AccessibilityScanTest {
  private val instrumentation = InstrumentationRegistry.getInstrumentation()
  private val device = UiDevice.getInstance(instrumentation)
  private val server = FakeServer()
  private val checks =
    AccessibilityCheckPreset.getAccessibilityHierarchyChecksForPreset(
      AccessibilityCheckPreset.LATEST)
  private val findings = sortedSetOf<String>()
  private var scans = 0

  @Before
  fun launch() {
    device.executeShellCommand("cmd uimode night no")
    val context = instrumentation.targetContext
    context.startActivity(
      context.packageManager
        .getLaunchIntentForPackage(context.packageName)!!
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
  }

  @After
  fun restore() {
    device.executeShellCommand("cmd uimode night no")
    server.close()
  }

  @Test
  fun everyScreenPassesTheScanner() {
    find(id("server-url-input"))
    scan("Server setup")
    tap(id("server-save"))
    scan("Server setup, error")
    type("server-url-input", server.url)
    tap(id("server-test"))
    find(id("server-status"))
    scan("Server setup, connected")
    tap(id("server-save"))

    find(id("login-email"))
    scan("Log in")

    tap(id("login-open-register"))
    find(id("register-email"))
    scan("Register")
    tap(id("register-submit"))
    scan("Register, invalid fields")
    type("register-email", "refused@example.com")
    type("register-password", "correct-horse")
    type("register-confirm-password", "correct-horse")
    tap(id("register-password-toggle"))
    tap(id("register-submit"))
    find(id("register-error"))
    scan("Register, refused, password shown")
    type("register-email", "alice@example.com")
    tap(id("register-submit"))
    find(id("check-email-sent"))
    scan("Check your email")
    tap(id("check-email-login"))

    find(id("login-email"))
    tap(id("login-submit"))
    scan("Log in, missing fields")
    type("login-email", "alice@example.com")
    type("login-password", "wrong")
    tap(id("login-submit"))
    find(id("login-error"))
    scan("Log in, refused")
    type("login-password", "correct-horse")
    tap(id("login-submit"))

    find(id("workflow-w1"))
    scan("Workflows")
    tap(id("workflow-toggle-w1"))
    find(id("workflows-feedback"))
    scan("Workflows, change refused")
    type("workflows-search", "nothing like this")
    find(id("workflows-empty-filtered"))
    scan("Workflows, no match")
    tap(id("workflows-search-clear"))

    tap(id("workflow-open-w1"))
    find(id("runs-list"))
    scan("Workflow, runs")
    tap(id("workflow-detail-tabs-steps"))
    tap(id("workflow-step-config-issue-toggle"))
    scan("Workflow, steps")
    tap(id("workflow-detail-tabs-runs"))

    tap(id("run-row-aaaa1111-1111-4111-8111-111111111111"))
    tap(id("run-detail-payload-toggle"))
    scan("Run")
    device.pressBack()
    find(id("runs-list"))
    device.pressBack()

    tap(id("tab-services"))
    find(id("services-list"))
    scan("Services")
    tap(id("tab-settings"))
    find(id("settings-email"))
    scan("Settings")

    Log.i(TAG, "$scans scans, ${findings.size} findings")
    assertTrue("only $scans scans ran", scans >= 36)
    assertEquals("Accessibility findings", "", findings.joinToString("\n"))
  }

  private fun id(testId: String): BySelector = By.res(testId)

  private fun find(selector: BySelector): UiObject2 {
    device.wait(Until.findObject(selector), 8_000)?.let {
      return it
    }
    // Below the fold: scroll down to it, or up again.
    for (direction in listOf(Direction.DOWN, Direction.UP)) {
      repeat(12) {
        device.findObject(selector)?.let {
          return it
        }
        page()?.scroll(direction, 0.5f)
      }
    }
    throw AssertionError("$selector is not on the screen")
  }

  private fun page(): UiObject2? =
    device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }

  private fun tap(selector: BySelector) {
    device.waitForIdle()
    find(selector).click()
    device.waitForIdle()
  }

  private fun type(testId: String, text: String) {
    find(id(testId)).text = text
    device.waitForIdle()
  }

  /** Every part of the page, a screenful at a time, in both themes. */
  private fun scan(screen: String) {
    for (theme in listOf("light", "dark")) {
      device.executeShellCommand("cmd uimode night ${if (theme == "dark") "yes" else "no"}")
      SystemClock.sleep(900)
      page()?.scroll(Direction.UP, 10f)
      var part = 1
      var more = page() != null
      while (true) {
        SystemClock.sleep(400)
        scanVisible(screen, theme, part++)
        if (!more || part > 12) break
        // False at the end of the page, which still has to be scanned.
        more = page()?.scroll(Direction.DOWN, 0.6f) == true
      }
    }
    device.executeShellCommand("cmd uimode night no")
    SystemClock.sleep(600)
    page()?.scroll(Direction.UP, 10f)
  }

  private fun scanVisible(screen: String, theme: String, part: Int) {
    val automation = instrumentation.uiAutomation
    val root = automation.rootInActiveWindow
    assertEquals(BuildConfig.APPLICATION_ID, root.packageName)
    val picture = automation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
    val hierarchy =
      AccessibilityHierarchyAndroid.newBuilder(root, instrumentation.targetContext).build()
    val parameters = Parameters().apply { putScreenCapture(BitmapImage(picture)) }
    scans++
    for (check in checks) {
      for (result in check.runCheckOnHierarchy(hierarchy, null, parameters)) {
        if (result.type != AccessibilityCheckResultType.ERROR &&
          result.type != AccessibilityCheckResultType.WARNING) {
          continue
        }
        val view = result.element
        if (view != null && isJustified(check.javaClass.simpleName, view, root)) continue
        val finding =
          "$screen | $theme | ${check.javaClass.simpleName} | ${result.type} | " +
            "${view?.resourceName ?: view?.className} \"${view?.text ?: view?.contentDescription ?: ""}\" " +
            "${view?.boundsInScreen} | ${result.getMessage(Locale.ENGLISH)}"
        if (findings.add(finding)) Log.e(TAG, finding)
      }
    }
    picture.compress(
      Bitmap.CompressFormat.PNG,
      100,
      java.io.File(
          instrumentation.targetContext.getExternalFilesDir(null),
          "${screen.replace(Regex("\\W+"), "-")}-$theme-$part.png")
        .outputStream())
  }

  /** The findings that are not problems. docs/ACCESSIBILITY.md lists them too. */
  private fun isJustified(
    check: String,
    view: ViewHierarchyElement,
    root: AccessibilityNodeInfo,
  ): Boolean {
    val id = view.resourceName.orEmpty()
    return when (check) {
      // React Native links a field to its label with labeledBy, which TalkBack
      // reads ("Edit box for Email") and the framework does not follow.
      "SpeakableTextPresentCheck" ->
        id.isNotEmpty() && !node(root, id)?.labeledBy?.text.isNullOrBlank()
      // The twin is the title of the screen or section, not another control;
      // each "View services" opens the same screen.
      "DuplicateSpeakableTextCheck" ->
        id.startsWith("tab-") ||
          id in setOf("login-submit", "workflow-detail-tabs-runs") ||
          view.text?.toString() == "View services" ||
          view.contentDescription?.toString() == "View services"
      // Cut by the edge of the page, so there is hardly any text to measure; or
      // measured on the field's border instead of the placeholder (8.19:1).
      // contrast.test.ts computes the ratio of every colour pair.
      "TextContrastCheck" ->
        view.boundsInScreen.height < 30 || id == "server-url-input"
      else -> false
    }
  }

  /** By testID: Android's own lookup only takes "package:id/name". */
  private fun node(from: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? {
    if (from.viewIdResourceName == id) return from
    return (0 until from.childCount).firstNotNullOfOrNull { index ->
      from.getChild(index)?.let { node(it, id) }
    }
  }

  private companion object {
    const val TAG = "AccessibilityScan"
  }
}
