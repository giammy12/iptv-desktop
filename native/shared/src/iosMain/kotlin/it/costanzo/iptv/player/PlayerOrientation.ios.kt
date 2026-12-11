@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package it.costanzo.iptv.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import platform.UIKit.UIDevice
import platform.UIKit.UIInterfaceOrientationLandscapeRight
import platform.UIKit.UIInterfaceOrientationPortrait
import platform.UIKit.UIViewController

@Composable
actual fun LandscapePlayer() {
    DisposableEffect(Unit) {
        UIDevice.currentDevice.setValue(UIInterfaceOrientationLandscapeRight, forKey = "orientation")
        UIViewController.attemptRotationToDeviceOrientation()
        onDispose {
            UIDevice.currentDevice.setValue(UIInterfaceOrientationPortrait, forKey = "orientation")
            UIViewController.attemptRotationToDeviceOrientation()
        }
    }
}
