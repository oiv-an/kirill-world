package ru.ivol.kidtube.net

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.util.Log
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import java.net.InetAddress
import kotlin.coroutines.resume

/**
 * Finds the server on the local network via mDNS.
 *
 * Otherwise the IP would have to be typed on the tablet every time
 * the Mac address changes, and DHCP changes it regularly.
 */
class ServerDiscovery(context: Context) {

    private val nsdManager =
        context.getSystemService(Context.NSD_SERVICE) as NsdManager

    /**
     * Finds the server and returns an address like "192.168.1.10:3000".
     * @return null if nobody responded in time
     */
    suspend fun discover(timeoutMs: Long = 8000): String? =
        withTimeoutOrNull(timeoutMs) {
            suspendCancellableCoroutine { cont ->
                var finished = false

                val resolveListener = object : NsdManager.ResolveListener {
                    override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {
                        Log.w(TAG, "Failed to resolve service: $errorCode")
                    }

                    override fun onServiceResolved(info: NsdServiceInfo) {
                        if (finished) return
                        val host = info.hostAddress() ?: return
                        finished = true
                        cont.resume("${host}:${info.port}")
                    }
                }

                val discoveryListener = object : NsdManager.DiscoveryListener {
                    override fun onDiscoveryStarted(serviceType: String) {
                        Log.d(TAG, "Server discovery started")
                    }

                    override fun onServiceFound(info: NsdServiceInfo) {
                        Log.d(TAG, "Found service: ${info.serviceName}")
                        @Suppress("DEPRECATION")
                        nsdManager.resolveService(info, resolveListener)
                    }

                    override fun onServiceLost(info: NsdServiceInfo) {}

                    override fun onDiscoveryStopped(serviceType: String) {}

                    override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                        if (!finished) {
                            finished = true
                            cont.resume(null)
                        }
                    }

                    override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
                }

                nsdManager.discoverServices(
                    SERVICE_TYPE,
                    NsdManager.PROTOCOL_DNS_SD,
                    discoveryListener,
                )

                cont.invokeOnCancellation {
                    runCatching { nsdManager.stopServiceDiscovery(discoveryListener) }
                }
            }
        }

    /** In API 34 hostAddresses replaced the deprecated host. */
    private fun NsdServiceInfo.hostAddress(): String? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            hostAddresses.firstOrNull()?.hostAddressOrNull()
        } else {
            @Suppress("DEPRECATION")
            host?.hostAddressOrNull()
        }

    private fun InetAddress.hostAddressOrNull(): String? = hostAddress

    companion object {
        private const val TAG = "ServerDiscovery"
        private const val SERVICE_TYPE = "_kidtube._tcp."
    }
}
