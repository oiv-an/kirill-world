package ru.ivol.kidtube.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Child UI language ("ru" / "en"), chosen by the parent in the panel settings.
 * Compose state: screens recompose as soon as the panel changes it.
 * The panel server runs in the same process and updates it from StoredSettings.childLanguage.
 */
object Tr {
    var lang by mutableStateOf("ru")
    val ru: Boolean get() = lang != "en"
}

/** Pick the string for the current child UI language. */
fun tr(ru: String, en: String): String = if (Tr.ru) ru else en
