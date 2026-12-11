package ru.ivol.kidtube.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Invisible exit zone in the screen corner.
 *
 * A five-second hold is enough so the child does not open it by accident,
 * and fast enough for an adult who knows where to press.
 */
@Composable
fun HoldToExitCorner(
    onHoldComplete: () -> Unit,
    modifier: Modifier = Modifier,
    holdDurationMs: Long = 5000,
) {
    var progress by remember { mutableStateOf(0f) }
    val scope = rememberCoroutineScopeCompat()

    Box(
        modifier = modifier
            .size(90.dp)
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = {
                        val job = scope.launch {
                            val step = 100L
                            var elapsed = 0L
                            while (elapsed < holdDurationMs) {
                                delay(step)
                                elapsed += step
                                progress = elapsed.toFloat() / holdDurationMs
                            }
                            onHoldComplete()
                        }
                        // Finger lifted too early: cancel and reset
                        tryAwaitRelease()
                        job.cancel()
                        progress = 0f
                    }
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        // The hint appears only while the finger is held:
        // the child will not discover it by accident
        if (progress > 0.15f) {
            Box(
                Modifier
                    .size((12 + progress * 26).dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = progress * 0.35f))
            )
        }
    }
}

@Composable
private fun rememberCoroutineScopeCompat() =
    androidx.compose.runtime.rememberCoroutineScope()

/** PIN dialog. The last barrier before leaving the kiosk. */
@Composable
fun PinDialog(
    expectedPin: String,
    onSuccess: () -> Unit,
    onDismiss: () -> Unit,
) {
    var pin by remember { mutableStateOf("") }
    var error by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Выход из детского режима", "Exit kiosk mode")) },
        text = {
            Column {
                OutlinedTextField(
                    value = pin,
                    onValueChange = {
                        if (it.length <= 8) {
                            pin = it.filter(Char::isDigit)
                            error = false
                        }
                    },
                    label = { Text(tr("PIN-код", "PIN code")) },
                    singleLine = true,
                    isError = error,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                        keyboardType = KeyboardType.NumberPassword,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (error) {
                    Spacer(Modifier.height(8.dp))
                    Text(tr("Неверный код", "Wrong code"), color = Color(0xFFFF5C5C))
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    if (ru.ivol.kidtube.ParentPin.check(pin)) onSuccess() else error = true
                }
            ) {
                Text(tr("Выйти", "Exit"))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(tr("Отмена", "Cancel")) }
        },
    )
}
