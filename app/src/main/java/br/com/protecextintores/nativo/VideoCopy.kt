package br.com.protecextintores.nativo

import java.io.File
import java.io.InputStream
import java.util.concurrent.CancellationException

internal enum class VideoCopyStatus { OK, UNAVAILABLE, TOO_LARGE }

/** Copies into a new temporary file and removes only that file on failure. */
internal fun copyLimitedVideo(
    openInput: () -> InputStream?,
    destination: File,
    limitBytes: Long = 50L * 1024 * 1024,
    onCreated: () -> Unit = {},
    checkCancelled: () -> Unit = {}
): VideoCopyStatus {
    var created = false
    var complete = false
    try {
        val stream = openInput() ?: return VideoCopyStatus.UNAVAILABLE
        stream.use { input ->
            if (!destination.createNewFile()) return VideoCopyStatus.UNAVAILABLE
            created = true
            onCreated()
            destination.outputStream().use { output ->
                val buffer = ByteArray(32 * 1024)
                var total = 0L
                while (true) {
                    checkCancelled()
                    val read = input.read(buffer)
                    if (read < 0) break
                    total += read
                    if (total > limitBytes) return VideoCopyStatus.TOO_LARGE
                    output.write(buffer, 0, read)
                }
            }
        }
        complete = true
        return VideoCopyStatus.OK
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        return VideoCopyStatus.UNAVAILABLE
    } finally {
        if (created && !complete) destination.delete()
    }
}
