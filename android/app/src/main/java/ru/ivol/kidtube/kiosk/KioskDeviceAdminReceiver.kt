package ru.ivol.kidtube.kiosk

import android.app.admin.DeviceAdminReceiver

/**
 * Device admin receiver.
 *
 * Does nothing by itself; needed so the app can be
 * set as the device owner:
 *
 *   adb shell dpm set-device-owner ru.ivol.kidtube/.kiosk.KioskDeviceAdminReceiver
 *
 * Only with this status Lock Task Mode locks the tablet completely,
 * without a confirmation dialog and without exiting by swipes.
 */
class KioskDeviceAdminReceiver : DeviceAdminReceiver()
