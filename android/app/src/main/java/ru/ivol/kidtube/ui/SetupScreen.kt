package ru.ivol.kidtube.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.delay
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Shown on the child screen when the video library is empty (first launch of a public install):
 * tells the parent to open the panel link on a phone/computer in the same Wi-Fi, with a QR code.
 * Re-checks the tablet IP every 5 s so the link appears as soon as Wi-Fi connects.
 */
@Composable
fun SetupScreen(port: Int, onOpenGames: () -> Unit = {}, modifier: Modifier = Modifier) {
    var ip by remember { mutableStateOf(localIpv4()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(5_000)
            ip = localIpv4()
        }
    }
    val url = ip?.let { "http://$it:$port" }
    val qr = remember(url) { url?.let { qrBitmap(it, 512) } }

    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        // Big games button for the child while parents set things up.
        Box(
            Modifier
                .align(Alignment.TopStart)
                .padding(20.dp)
                .size(96.dp)
                .clip(RoundedCornerShape(28.dp))
                .background(Color(0xFF2B3240))
                .clickable(onClick = onOpenGames),
            contentAlignment = Alignment.Center,
        ) {
            Text("🎮", fontSize = 52.sp)
        }
        if (url == null || qr == null) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(32.dp)) {
                Text("📶", fontSize = 72.sp)
                Spacer(Modifier.height(16.dp))
                Text(
                    tr("Подключите планшет к Wi-Fi", "Connect the tablet to Wi-Fi"),
                    color = TextPrimary, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    tr("После подключения здесь появится ссылка для родителей,\nчтобы добавить мультики ребёнку.", "Once connected, a link for parents will appear here\nto add cartoons for the child."),
                    color = TextMuted, fontSize = 18.sp, textAlign = TextAlign.Center,
                )
            }
            return@Box
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(40.dp),
            modifier = Modifier.padding(32.dp),
        ) {
            Box(
                Modifier
                    .size(300.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color.White)
                    .padding(16.dp),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    bitmap = qr.asImageBitmap(),
                    contentDescription = url,
                    filterQuality = FilterQuality.None,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            Column(Modifier.width(520.dp)) {
                Text(tr("Добавьте мультики 🎬", "Add cartoons 🎬"), color = TextPrimary, fontSize = 32.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(16.dp))
                Text(
                    tr("Откройте эту ссылку на телефоне или компьютере (на компьютере удобнее):", "Open this link on a phone or computer (a computer is easier):"),
                    color = TextPrimary, fontSize = 19.sp,
                )
                Spacer(Modifier.height(10.dp))
                Text(url, color = Accent, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(10.dp))
                Text(tr("или наведите камеру телефона на QR-код.", "or point the phone camera at the QR code."), color = TextPrimary, fontSize = 19.sp)
                Spacer(Modifier.height(22.dp))
                Text(
                    tr("Телефон или компьютер должен быть подключён к тому же Wi-Fi, что и планшет. " +
                        "Чтобы добавлять каналы с YouTube, планшету нужен интернет.", "The phone or computer must be on the same Wi-Fi as the tablet. " +
                        "The tablet needs internet to add YouTube channels."),
                    color = TextMuted, fontSize = 16.sp,
                )
                Spacer(Modifier.height(10.dp))
                Text(tr("А пока можно поиграть в игры 🎮", "Meanwhile you can play games 🎮"), color = TextMuted, fontSize = 16.sp)
            }
        }
    }
}

/** First non-loopback IPv4 of an up interface (Wi-Fi on a tablet), or null when offline. */
fun localIpv4(): String? = runCatching {
    NetworkInterface.getNetworkInterfaces().toList()
        .filter { it.isUp && !it.isLoopback }
        .sortedBy { if (it.name.startsWith("wlan")) 0 else 1 }
        .flatMap { it.inetAddresses.toList() }
        .firstOrNull { it is Inet4Address && !it.isLoopbackAddress && !it.isLinkLocalAddress }
        ?.hostAddress
}.getOrNull()

private fun qrBitmap(text: String, size: Int): Bitmap? = runCatching {
    val matrix = QRCodeWriter().encode(
        text, BarcodeFormat.QR_CODE, size, size, mapOf(EncodeHintType.MARGIN to 1),
    )
    val w = matrix.width
    val h = matrix.height
    val px = IntArray(w * h) { i -> if (matrix.get(i % w, i / w)) 0xFF000000.toInt() else 0xFFFFFFFF.toInt() }
    Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888)
}.getOrNull()
