package expo.modules.builtmodehealthconnect

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// Health Connect requires a screen explaining how BuiltMode uses health data.
// The privacy policy covers it, so this opens the policy and closes itself.
class PermissionsRationaleActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(PRIVACY_POLICY_URL)))
    } catch (_: ActivityNotFoundException) {
      // No browser installed; nothing else to show.
    }
    finish()
  }

  private companion object {
    const val PRIVACY_POLICY_URL = "https://getbuiltmode.com/privacy"
  }
}
