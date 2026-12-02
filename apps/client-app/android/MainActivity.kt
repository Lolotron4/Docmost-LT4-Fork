// LT4-Fork: Ersetzt die von "tauri android init" erzeugte MainActivity (siehe
// .github/workflows/lt4-client-app.yml). Die Paketzeile wird im Workflow aus der
// erzeugten Datei übernommen.
//
// Tauri schaltet Android auf "Edge-to-Edge": die Oberfläche läuft dann unter die
// Statusleiste (Uhrzeit, Akku) und die Navigationsleiste. Hier wird der Inhalt um
// genau diese Ränder eingerückt, damit Kopfleiste und Schaltflächen bedienbar bleiben.
// Die Bildschirmtastatur zählt unten mit, damit sie den Editor nicht verdeckt.
package de.lolotron4.lt4docs

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
      WindowInsetsCompat.CONSUMED
    }
    applyBarBackground()
    ViewCompat.requestApplyInsets(content)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    // Hell/Dunkel gewechselt: Symbolfarben der Leisten und Hintergrund anpassen.
    enableEdgeToEdge()
    applyBarBackground()
  }

  // Hintergrund hinter Status- und Navigationsleiste in der Farbe der App
  // (die App folgt dem System-Design: dunkel #242424, hell weiß).
  private fun applyBarBackground() {
    val night = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
    window.decorView.setBackgroundColor(if (night) Color.parseColor("#242424") else Color.WHITE)
  }
}
