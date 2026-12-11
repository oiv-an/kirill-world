package ru.ivol.kidtube.ui

import android.webkit.WebView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.Menu
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.AsyncImage
import ru.ivol.kidtube.KioskUiState
import ru.ivol.kidtube.data.FeedGroup
import ru.ivol.kidtube.data.FeedVideo

internal val Background = Color(0xFF0E1014)
private val Panel = Color(0xFF171A21)
private val Card = Color(0xFF1E222C)
internal val TextPrimary = Color(0xFFECEFF6)
internal val TextMuted = Color(0xFF8A93A8)
internal val Accent = Color(0xFF4A9EFF)
private val Success = Color(0xFF3ECF8E)

@Composable
fun KioskScreen(
    state: KioskUiState,
    webView: WebView,
    gamesView: android.view.View,
    onVideoClick: (FeedVideo) -> Boolean,
    onCornerHold: () -> Unit,
    update: ru.ivol.kidtube.server.Updater.State,
    onInstallUpdate: () -> Unit,
    onChildContinue: () -> Unit,
    onOpenFeed: () -> Unit,
    onResetSwitchLock: () -> Unit = {},
    onOpenGames: () -> Unit = {},
) {
    // The feed is unavailable in the last 30 seconds and after time is up.
    val feedAllowed = !state.musicActive && state.sessionActive &&
        (state.sessionUnlimited || state.sessionRemaining > 30)
    var feedOpen by remember { mutableStateOf(true) }
    LaunchedEffect(feedAllowed) {
        if (!feedAllowed) feedOpen = false
    }
    LaunchedEffect(state.currentVideoId) {
        if (state.currentVideoId != null) feedOpen = false
    }
    // Follow explicit feed requests in both directions, including replaying the same film.
    LaunchedEffect(state.showFeed, feedAllowed) {
        feedOpen = state.showFeed && feedAllowed
    }
    // Hard collapse: accepted selection, playback start, tap on the video.
    LaunchedEffect(state.collapseFeedTick) {
        if (state.collapseFeedTick > 0 && state.currentVideoId != null) feedOpen = false
    }
    // Overlay buttons auto-hide while the video plays; a tap on the video shows them for 4 s.
    var overlayVisible by remember { mutableStateOf(true) }
    LaunchedEffect(state.tapTick, state.playing, feedOpen) {
        overlayVisible = true
        if (state.playing && !feedOpen) {
            kotlinx.coroutines.delay(4000)
            overlayVisible = false
        }
    }

    // Browsing has no timeout. Close on accepted selection, video change or feed restriction.

    Box(Modifier.fillMaxSize().background(Background)) {

        Row(Modifier.fillMaxSize()) {
            // Feed on the left: about 340 dp with a 1182 dp wide screen
            AnimatedVisibility(
                visible = feedOpen && feedAllowed,
                enter = expandHorizontally(expandFrom = Alignment.Start),
                exit = shrinkHorizontally(shrinkTowards = Alignment.Start),
            ) {
                FeedPanel(
                    state = state,
                    onVideoClick = { video ->
                        if (onVideoClick(video)) feedOpen = false
                    },
                    update = update,
                    onInstallUpdate = onInstallUpdate,
                    onOpenGames = onOpenGames,
                    modifier = Modifier.width(340.dp).fillMaxHeight(),
                )
            }

            // Player on the right. The WebView is created once and lives all the time:
            // recreating it would reset the YouTube IFrame API
            Box(Modifier.weight(1f).fillMaxHeight().background(Color.Black)) {
                AndroidView(
                    factory = { webView },
                    modifier = Modifier.fillMaxSize(),
                )

                if (state.showFeed || state.currentVideoId == null) {
                    PlayerPlaceholder(state)
                }

                // Drawer button: open the list / expand the player to full screen
                if (state.currentVideoId != null && feedAllowed && (overlayVisible || feedOpen)) {
                    Box(
                        Modifier
                            .align(Alignment.TopStart)
                            .padding(14.dp)
                            .size(52.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable {
                                if (!feedOpen) onOpenFeed()
                                feedOpen = !feedOpen
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            if (feedOpen) Icons.Default.Fullscreen else Icons.Default.Menu,
                            contentDescription = if (feedOpen) tr("Во весь экран", "Full screen") else tr("Список мультиков", "Cartoon list"),
                            tint = Color.White,
                            modifier = Modifier.size(30.dp),
                        )
                    }
                }

                // Home button on full-screen player (when feed drawer is closed): back to "Мир Кирилла" hub
                if (!feedOpen && !state.musicActive && (overlayVisible || state.currentVideoId == null)) {
                    val startOffset = if (state.currentVideoId != null && feedAllowed) 78.dp else 14.dp
                    Box(
                        Modifier
                            .align(Alignment.TopStart)
                            .padding(start = startOffset, top = 14.dp)
                            .size(52.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable(onClick = onOpenGames),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("🏠", fontSize = 24.sp)
                    }
                }

                // Switch-lock timer button: visible while the lock runs.
                // Long press (parent) resets the lock so the child can switch again.
                if (state.switchLockRemaining > 0 && state.currentVideoId != null && !state.musicActive &&
                    (overlayVisible || feedOpen)
                ) {
                    val left = state.switchLockRemaining
                    val lockOffset = if (!feedOpen) 142.dp else 78.dp
                    Box(
                        Modifier
                            .align(Alignment.TopStart)
                            .padding(start = lockOffset, top = 14.dp)
                            .height(52.dp)
                            .clip(RoundedCornerShape(26.dp))
                            .background(Color.Black.copy(alpha = 0.55f))
                            .pointerInput(Unit) {
                                detectTapGestures(onLongPress = { onResetSwitchLock() })
                            }
                            .padding(horizontal = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "🔒 %d:%02d".format(left / 60, left % 60),
                            color = Color.White,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }

        // Empty library (fresh public install): parent onboarding with panel link + QR code.
        // Waits for the local server connection so it does not flash while the feed is loading.
        if (state.connected && state.feed.allVideos.isEmpty() && state.currentVideoId == null &&
            !state.musicActive
        ) {
            SetupScreen(
                port = ru.ivol.kidtube.server.KidTubeServerService.PORT,
                onOpenGames = onOpenGames,
                modifier = Modifier.background(Background),
            )
        }

        // Embedded "Мир Кирилла" hub & games layer (kept alive inside KioskActivity, covers cartoons when in gamesMode)
        if (state.gamesMode) {
            AndroidView(
                factory = { gamesView },
                modifier = Modifier.fillMaxSize(),
            )
        }

        // Only the parent controls music. Do not allow tapping the player or choosing tracks.
        if (state.musicActive) {
            Box(
                Modifier.fillMaxSize().background(Background).clickable(onClick = {}),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    Modifier.padding(40.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Text(tr("♫ Музыка", "♫ Music"), color = Accent, fontSize = 42.sp, fontWeight = FontWeight.Bold)
                    Text(state.currentTitle.orEmpty(), color = TextPrimary, fontSize = 24.sp, maxLines = 3)
                    Text(
                        state.errorMessage ?: "Started by parent · cartoon time is not used",
                        color = TextMuted, fontSize = 20.sp,
                    )
                }
            }
        }

        // Screen blanked by the parent from the Mac
        if (state.screenLocked) {
            LockedOverlay()
        }

        // Only the floating button shows remaining time: the separate kiosk timer was removed.

        // All short messages are compact at the top, not over the video center.
        state.sessionWarning?.let { text ->
            Box(
                Modifier
                    .align(Alignment.TopCenter)
                    .padding(horizontal = 80.dp, vertical = 12.dp)
                    .widthIn(max = 640.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.Black.copy(alpha = 0.8f))
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            ) {
                Text(
                    text,
                    color = Color(0xFFFFC857),
                    fontSize = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        // No session: watching is not allowed
        if (!state.musicActive && !state.sessionActive && !state.screenLocked) {
            TimeUpOverlay(
                hadVideo = state.currentVideoId != null,
                dayOver = state.dayExhausted,
                extensionSeconds = state.childExtensionSeconds,
                extensionsLeft = state.childExtensionsLeft,
                continueEnabled = state.connected && !state.childExtensionPending,
                onContinue = onChildContinue,
            )
        }

        // Invisible exit zone in the bottom-right corner
        HoldToExitCorner(
            onHoldComplete = onCornerHold,
            modifier = Modifier.align(Alignment.BottomEnd),
        )
    }
}

@Composable
private fun FeedPanel(
    state: KioskUiState,
    onVideoClick: (FeedVideo) -> Unit,
    update: ru.ivol.kidtube.server.Updater.State,
    onInstallUpdate: () -> Unit,
    onOpenGames: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(modifier = modifier, color = Panel) {
        Column(Modifier.fillMaxSize()) {
            // Return to the root "Мир Кирилла" hub: large target for a child's finger, always on top of the feed.
            Box(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 12.dp, end = 12.dp, top = 12.dp)
                    .height(72.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF7B4DFF))
                    .clickable(onClick = onOpenGames),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "🏠 Игры",
                    color = Color.White,
                    fontSize = 30.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            // Outside LazyColumn: update is always on top regardless of video scrolling.
            if (update.hasUpdate) {
                androidx.compose.material3.Button(
                    onClick = onInstallUpdate,
                    enabled = !update.installing && !update.installRequested,
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                ) {
                    Text(
                        if (update.installing) "Confirm the installation…"
                        else "⬆ Update to ${update.availableVersion}",
                        fontSize = 18.sp,
                    )
                }
            }
            update.message?.let {
                Text(it, color = TextMuted, modifier = Modifier.padding(horizontal = 12.dp), fontSize = 13.sp)
            }

            Row(
                Modifier.fillMaxWidth().padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    tr("Что посмотрим?", "What shall we watch"),
                    color = TextPrimary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.weight(1f))
                if (state.switchLockRemaining > 0 && state.currentVideoId != null) {
                    Text(
                        "🔒 ${state.switchLockRemaining} s",
                        color = TextMuted,
                        fontSize = 15.sp,
                        modifier = Modifier.padding(end = 10.dp),
                    )
                }
                // Connection indicator: small, does not bother the child
                Box(
                    Modifier
                        .size(10.dp)
                        .clip(RoundedCornerShape(5.dp))
                        .background(if (state.connected) Success else Color(0xFF3A4152))
                )
            }

            if (state.feed.groups.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        tr("Пока ничего нет", "Nothing here yet"),
                        color = TextMuted,
                        fontSize = 15.sp,
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(
                        start = 12.dp, end = 12.dp, bottom = 24.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.feed.groups.forEach { group ->
                        item(key = "header-${group.sourceId}") {
                            GroupHeader(group)
                        }
                        items(group.videos, key = { "${group.sourceId}:${it.videoId}" }) { video ->
                            VideoRow(
                                video = video,
                                isCurrent = video.videoId == state.currentVideoId,
                                onClick = { onVideoClick(video) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GroupHeader(group: FeedGroup) {
    Text(
        text = group.title,
        color = TextMuted,
        fontSize = 13.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(top = 14.dp, bottom = 6.dp, start = 4.dp),
    )
}

@Composable
private fun VideoRow(
    video: FeedVideo,
    isCurrent: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        color = if (isCurrent) Accent.copy(alpha = 0.18f) else Card,
        shape = RoundedCornerShape(10.dp),
    ) {
        Row(
            Modifier.padding(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box {
                AsyncImage(
                    model = video.thumbnail,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .width(112.dp)
                        .aspectRatio(16f / 9f)
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(0xFF262B36)),
                )
                if (video.watched) {
                    Icon(
                        Icons.Default.CheckCircle,
                        contentDescription = tr("Уже смотрели", "Already watched"),
                        tint = Success,
                        modifier = Modifier.padding(4.dp).size(18.dp),
                    )
                }
            }

            Spacer(Modifier.width(10.dp))

            Column(Modifier.weight(1f)) {
                Text(
                    text = video.title,
                    color = TextPrimary,
                    fontSize = 14.sp,
                    lineHeight = 18.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                if (video.duration > 0) {
                    Spacer(Modifier.height(3.dp))
                    Text(
                        text = formatDuration(video.duration),
                        color = TextMuted,
                        fontSize = 12.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun PlayerPlaceholder(state: KioskUiState) {
    Box(
        Modifier.fillMaxSize().background(Background),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(
                Icons.Default.PlayArrow,
                contentDescription = null,
                tint = Color(0xFF39414F),
                modifier = Modifier.size(84.dp),
            )
            Spacer(Modifier.height(14.dp))
            Text(
                text = state.errorMessage ?: if (state.feed.allVideos.isEmpty())
                    tr("Новых мультиков нет. Попроси родителей добавить ещё", "No new videos available. Ask a parent to add more")
                else tr("Выбери мультик слева", "Pick a cartoon on the left"),
                color = if (state.errorMessage != null) Color(0xFFFF8080) else TextMuted,
                fontSize = 17.sp,
            )
        }
    }
}

@Composable
private fun SessionTimer(remaining: Int, modifier: Modifier = Modifier) {
    val m = remaining / 60
    val s = remaining % 60
    val color = when {
        remaining <= 60 -> Color(0xFFFF6B6B)
        remaining <= 5 * 60 -> Color(0xFFFFC857)
        else -> Color.White
    }
    Box(
        modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Color.Black.copy(alpha = 0.6f))
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Text(
            "%d:%02d".format(m, s),
            color = color,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun TimeUpOverlay(
    hadVideo: Boolean,
    dayOver: Boolean = false,
    extensionSeconds: Int = 0,
    extensionsLeft: Int = 0,
    continueEnabled: Boolean = false,
    onContinue: () -> Unit,
) {
    Box(
        Modifier
            .fillMaxSize()
            .background(Background)
            // Swallow all touches: nothing underneath can be pressed
            .clickable(enabled = true, onClick = {}),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                when { dayOver -> tr("На сегодня мультики всё", "No more cartoons today"); hadVideo -> tr("Время вышло", "Time is up"); else -> tr("Мультики пока выключены", "Cartoons are off for now") },
                color = TextPrimary,
                fontSize = 40.sp,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(14.dp))
            Text(
                if (extensionSeconds > 0) "You can continue $extensionsLeft more ${timesWord(extensionsLeft)} today"
                else if (dayOver) tr("До завтра!", "See you tomorrow!")
                else tr("Попроси родителей включить ещё", "Ask a parent to turn on more"),
                color = TextMuted,
                fontSize = 22.sp,
            )
            if (extensionSeconds > 0) {
                Spacer(Modifier.height(24.dp))
                androidx.compose.material3.Button(onClick = onContinue, enabled = continueEnabled) {
                    Text(
                        "▶ Continue for ${formatDuration(extensionSeconds)} more",
                        fontSize = 26.sp,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            }
        }
    }
}

private fun timesWord(n: Int) = if (n == 1) "time" else "times"

@Composable
private fun LockedOverlay() {
    Box(
        Modifier.fillMaxSize().background(Color.Black),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            "Break",
            color = Color(0xFF39414F),
            fontSize = 34.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}

private fun formatDuration(seconds: Int): String {
    val h = seconds / 3600
    val m = (seconds % 3600) / 60
    val s = seconds % 60
    return if (h > 0) {
        "%d:%02d:%02d".format(h, m, s)
    } else {
        "%d:%02d".format(m, s)
    }
}
