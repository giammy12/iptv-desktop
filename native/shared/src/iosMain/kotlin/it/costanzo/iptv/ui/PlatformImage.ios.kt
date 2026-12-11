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
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.usePinned
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.Image as SkiaImage
import platform.CoreGraphics.CGBitmapContextCreate
import platform.CoreGraphics.CGBitmapContextGetData
import platform.CoreGraphics.CGColorSpaceCreateDeviceRGB
import platform.CoreGraphics.CGColorSpaceRelease
import platform.CoreGraphics.CGContextDrawImage
import platform.CoreGraphics.CGContextRelease
import platform.CoreGraphics.CGImageAlphaInfo
import platform.CoreGraphics.CGImageGetHeight
import platform.CoreGraphics.CGImageGetWidth
import platform.CoreGraphics.CGRectMake
import platform.CoreGraphics.kCGBitmapByteOrder32Big
import platform.Foundation.NSData
import platform.Foundation.NSURL
import platform.Foundation.create
import platform.UIKit.UIImage
import platform.posix.memcpy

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

/**
 * Decodifica con ImageIO/CoreGraphics (mai Skia): VLCKit esporta i simboli libpng/libjpeg
 * e finirebbero per sovrascrivere quelli di Skia, come nel crash SIGBUS precedente.
 * Il disegno in un CGBitmapContext dedicato garantisce sempre RGBA 8888 premoltiplicato,
 * qualunque sia il formato dell'immagine (PNG, JPEG, WebP, HEIC, palette, scala di grigi).
 */
@OptIn(ExperimentalForeignApi::class)
private fun UIImage.toImageBitmap(): ImageBitmap? {
    val cgImage = this.CGImage ?: return null
    val width = CGImageGetWidth(cgImage).toInt()
    val height = CGImageGetHeight(cgImage).toInt()
    if (width <= 0 || height <= 0) return null

    val bytesPerRow = width * 4
    val colorSpace = CGColorSpaceCreateDeviceRGB()
    val context = CGBitmapContextCreate(
        data = null,
        width = width.toULong(),
        height = height.toULong(),
        bitsPerComponent = 8u,
        bytesPerRow = bytesPerRow.toULong(),
        space = colorSpace,
        bitmapInfo = CGImageAlphaInfo.kCGImageAlphaPremultipliedLast.value or kCGBitmapByteOrder32Big,
    )
    CGColorSpaceRelease(colorSpace)
    if (context == null) return null

    CGContextDrawImage(context, CGRectMake(0.0, 0.0, width.toDouble(), height.toDouble()), cgImage)
    val raw = CGBitmapContextGetData(context)
    if (raw == null) {
        CGContextRelease(context)
        return null
    }

    val total = bytesPerRow * height
    val bytes = ByteArray(total)
    bytes.usePinned { pinned ->
        memcpy(pinned.addressOf(0), raw, total.toULong())
    }
    CGContextRelease(context)

    return SkiaImage.makeRaster(
        imageInfo = ImageInfo(
            width = width,
            height = height,
            colorType = ColorType.RGBA_8888,
            alphaType = ColorAlphaType.PREMUL,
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
