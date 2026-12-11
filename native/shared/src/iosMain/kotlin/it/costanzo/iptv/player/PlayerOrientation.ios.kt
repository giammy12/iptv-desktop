@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package it.costanzo.iptv.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import platform.Foundation.NSNumber
import platform.UIKit.UIDevice
import platform.UIKit.UIInterfaceOrientationLandscapeRight
import platform.UIKit.UIInterfaceOrientationPortrait

@Composable
actual fun LandscapePlayer() {
    DisposableEffect(Unit) {
        UIDevice.currentDevice.setValue(
            NSNumber.numberWithInt(UIInterfaceOrientationLandscapeRight.toInt()),
            forKey = "orientation",
        )
        onDispose {
            UIDevice.currentDevice.setValue(
                NSNumber.numberWithInt(UIInterfaceOrientationPortrait.toInt()),
                forKey = "orientation",
            )
        }
    }
}
