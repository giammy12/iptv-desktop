package it.costanzo.iptv.ui

import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.layout.ContentScale
import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.get
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.Image as SkiaImage
import platform.CoreFoundation.CFDataGetBytePtr
import platform.CoreFoundation.CFDataGetLength
import platform.CoreFoundation.CFRelease
import platform.CoreGraphics.CGColorSpaceCreateDeviceRGB
import platform.CoreGraphics.CGDataProviderCopyData
import platform.CoreGraphics.CGImageAlphaInfo
import platform.CoreGraphics.CGImageCreateCopyWithColorSpace
import platform.CoreGraphics.CGImageGetAlphaInfo
import platform.CoreGraphics.CGImageGetBytesPerRow
import platform.CoreGraphics.CGImageGetDataProvider
import platform.CoreGraphics.CGImageGetHeight
import platform.CoreGraphics.CGImageGetWidth
import platform.Foundation.NSData
import platform.Foundation.NSURL
import platform.Foundation.create
import platform.UIKit.UIImage

private val imageSemaphore = Semaphore(4)

@Composable
actual fun PlatformImage(
    model: String,
    contentDescription: String?,
    modifier: Modifier,
    contentScale: ContentScale,
    alpha: Float,
) {
    var bitmap by remember(model) { mutableStateOf(ImageCache.get(model)) }
    LaunchedEffect(model) {
        if (bitmap == null) {
            val loaded = withContext(Dispatchers.Default) { imageSemaphore.withPermit { decodeImage(model) } }
            if (loaded != null) {
                ImageCache.put(model, loaded)
                bitmap = loaded
            }
        }
    }
    val current = bitmap
    if (current != null) {
        Image(
            bitmap = current,
            contentDescription = contentDescription,
            modifier = modifier,
            contentScale = contentScale,
            alpha = alpha,
        )
    }
}

@OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)
private fun decodeImage(url: String): ImageBitmap? {
    val nsUrl = NSURL.URLWithString(url) ?: return null
    val data = NSData.create(contentsOfURL = nsUrl) ?: return null
    val uiImage = UIImage.imageWithData(data) ?: return null
    return uiImage.toImageBitmap()
}

@OptIn(ExperimentalForeignApi::class)
private fun UIImage.toImageBitmap(): ImageBitmap? {
    val imageRef = CGImageCreateCopyWithColorSpace(this.CGImage, CGColorSpaceCreateDeviceRGB()) ?: return null
    val width = CGImageGetWidth(imageRef).toInt()
    val height = CGImageGetHeight(imageRef).toInt()
    if (width <= 0 || height <= 0) {
        CFRelease(imageRef)
        return null
    }
    val bytesPerRow = CGImageGetBytesPerRow(imageRef).toInt()
    val data = CGDataProviderCopyData(CGImageGetDataProvider(imageRef)) ?: run {
        CFRelease(imageRef)
        return null
    }
    val bytePointer = CFDataGetBytePtr(data)
    val length = CFDataGetLength(data).toInt()
    if (bytePointer == null || length <= 0) {
        CFRelease(data)
        CFRelease(imageRef)
        return null
    }

    val alphaType = when (CGImageGetAlphaInfo(imageRef)) {
        CGImageAlphaInfo.kCGImageAlphaPremultipliedFirst,
        CGImageAlphaInfo.kCGImageAlphaPremultipliedLast -> ColorAlphaType.PREMUL
        CGImageAlphaInfo.kCGImageAlphaFirst,
        CGImageAlphaInfo.kCGImageAlphaLast -> ColorAlphaType.UNPREMUL
        CGImageAlphaInfo.kCGImageAlphaNone,
        CGImageAlphaInfo.kCGImageAlphaNoneSkipFirst,
        CGImageAlphaInfo.kCGImageAlphaNoneSkipLast -> ColorAlphaType.OPAQUE
        else -> ColorAlphaType.UNKNOWN
    }

    val bytes = ByteArray(length) { index -> bytePointer[index].toByte() }
    CFRelease(data)
    CFRelease(imageRef)

    return SkiaImage.makeRaster(
        imageInfo = ImageInfo(
            width = width,
            height = height,
            colorType = ColorType.BGRA_8888,
            alphaType = alphaType,
        ),
        bytes = bytes,
        rowBytes = bytesPerRow,
    ).toComposeImageBitmap()
}

/**
 * Cache in memoria delle immagini decodificate. Viene usata solo dal thread principale
 * (composizione e ripresa dei coroutine), quindi non serve sincronizzazione.
 */
private object ImageCache {
    private const val MAX_BYTES = 64L * 1024L * 1024L
    private val map = LinkedHashMap<String, ImageBitmap>()
    private var bytes = 0L

    fun get(url: String): ImageBitmap? = map[url]

    fun put(url: String, bitmap: ImageBitmap) {
        if (map.containsKey(url)) return
        map[url] = bitmap
        bytes += sizeOf(bitmap)
        if (bytes > MAX_BYTES) {
            val iterator = map.entries.iterator()
            while (bytes > MAX_BYTES && iterator.hasNext()) {
                val entry = iterator.next()
                bytes -= sizeOf(entry.value)
                iterator.remove()
            }
        }
    }

    private fun sizeOf(bitmap: ImageBitmap): Long =
        bitmap.width.toLong() * bitmap.height.toLong() * 4L
}
