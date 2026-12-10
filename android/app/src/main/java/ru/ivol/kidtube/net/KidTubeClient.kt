package ru.ivol.kidtube.net

import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import ru.ivol.kidtube.data.ErrorMessage
import ru.ivol.kidtube.data.FeedSelectedMessage
import ru.ivol.kidtube.data.PlayerStateMessage
import ru.ivol.kidtube.data.ServerMessage
import ru.ivol.kidtube.data.WatchProgressMessage
import java.util.concurrent.TimeUnit

/**
 * Tablet WebSocket client.
 *
 * The connection is optional: if the Mac is not on the network, the app
 * keeps working on the local feed copy and the client silently
 * reconnects in the background.
 */
class KidTubeClient(
    private val scope: CoroutineScope,
    private val deviceName: String,
) {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val http = OkHttpClient.Builder()
        // Ping from our side: the router silently drops idle connections
        .pingInterval(25, TimeUnit.SECONDS)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var serverAddress: String? = null
    private var feedVersion: Int = 0
    private var stopped = false

    private val _connected = MutableStateFlow(false)
    val connected = _connected.asStateFlow()

    private val _messages = MutableSharedFlow<ServerMessage>(extraBufferCapacity = 32)
    val messages = _messages.asSharedFlow()

    fun connect(address: String, currentFeedVersion: Int) {
        serverAddress = address
        feedVersion = currentFeedVersion
        stopped = false
        openSocket()
    }

    fun updateFeedVersion(version: Int) {
        feedVersion = version
    }

    private fun openSocket() {
        val address = serverAddress ?: return
        val request = Request.Builder().url("ws://$address/ws").build()

        webSocket = http.newWebSocket(request, object : WebSocketListener() {

            override fun onOpen(ws: WebSocket, response: Response) {
                Log.i(TAG, "Connected to $address")
                _connected.value = true
                // Report our feed version: the server sends a fresh one only if we are behind
                send(
                    """{"type":"hello","role":"tablet","deviceName":"$deviceName","version":$feedVersion}"""
                )
            }

            override fun onMessage(ws: WebSocket, text: String) {
                val msg = runCatching { json.decodeFromString<ServerMessage>(text) }
                    .getOrElse {
                        Log.w(TAG, "Failed to parse message: ${it.message}")
                        return
                    }
                scope.launch { _messages.emit(msg) }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                Log.w(TAG, "Connection lost: ${t.message}")
                _connected.value = false
                scheduleReconnect()
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                _connected.value = false
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        if (stopped) return
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(RECONNECT_DELAY_MS)
            if (!stopped) openSocket()
        }
    }

    fun send(payload: String) {
        webSocket?.send(payload)
    }

    // Explicit overloads instead of a generic one: Kotlin 2.0 cannot infer the serializer
    // for a reified parameter without a strategy

    fun sendJson(message: PlayerStateMessage) {
        send(json.encodeToString(PlayerStateMessage.serializer(), message))
    }

    fun sendJson(message: FeedSelectedMessage) {
        send(json.encodeToString(FeedSelectedMessage.serializer(), message))
    }

    fun sendJson(message: WatchProgressMessage) {
        send(json.encodeToString(WatchProgressMessage.serializer(), message))
    }

    fun sendJson(message: ru.ivol.kidtube.data.AppVisibilityMessage) {
        send(json.encodeToString(ru.ivol.kidtube.data.AppVisibilityMessage.serializer(), message))
    }

    fun sendJson(message: ErrorMessage) {
        send(json.encodeToString(ErrorMessage.serializer(), message))
    }

    fun disconnect() {
        stopped = true
        reconnectJob?.cancel()
        webSocket?.close(1000, null)
        webSocket = null
        _connected.value = false
    }

    companion object {
        private const val TAG = "KidTubeClient"
        private const val RECONNECT_DELAY_MS = 4000L
    }
}
