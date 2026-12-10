package it.costanzo.iptv

import android.app.Application
import it.costanzo.iptv.di.initKoin

class CostanzoApp : Application() {
    override fun onCreate() {
        super.onCreate()
        initKoin()
    }
}
