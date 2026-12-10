package ru.ivol.kidtube

import android.app.Application
import ru.ivol.kidtube.server.KidTubeServerService

class KidTubeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ru.ivol.kidtube.server.Updater.init(this)
        // The panel server lives on the tablet itself: start it on every process start
        KidTubeServerService.start(this)
    }
}
