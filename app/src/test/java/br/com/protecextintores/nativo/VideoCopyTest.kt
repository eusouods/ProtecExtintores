package br.com.protecextintores.nativo

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.CancellationException

class VideoCopyTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun validAndExactlyAtLimit() {
        val content = byteArrayOf(1, 2, 3, 4)
        val target = temp.root.resolve("valid.mp4")
        assertEquals(VideoCopyStatus.OK, copyLimitedVideo({ ByteArrayInputStream(content) }, target, 4))
        assertArrayEquals(content, target.readBytes())
    }

    @Test fun nullStreamDoesNotCreateAFile() {
        val target = temp.root.resolve("missing.mp4")
        assertEquals(VideoCopyStatus.UNAVAILABLE, copyLimitedVideo({ null }, target))
        assertFalse(target.exists())
    }

    @Test fun oversizedStreamRemovesOnlyThePartialFile() {
        val other = temp.newFile("existing.mp4").apply { writeText("preserve") }
        val target = temp.root.resolve("partial.mp4")
        assertEquals(VideoCopyStatus.TOO_LARGE, copyLimitedVideo({ ByteArrayInputStream(ByteArray(4)) }, target, 3))
        assertFalse(target.exists())
        assertEquals("preserve", other.readText())
    }

    @Test fun readFailureRemovesPartialFile() {
        val target = temp.root.resolve("failed.mp4")
        val stream = object : InputStream() {
            override fun read(): Int = throw IOException("failure")
        }
        assertEquals(VideoCopyStatus.UNAVAILABLE, copyLimitedVideo({ stream }, target))
        assertFalse(target.exists())
    }

    @Test fun existingDestinationIsNeverOverwrittenOrRemoved() {
        val target = temp.newFile("existing.mp4").apply { writeText("preserve") }
        assertEquals(VideoCopyStatus.UNAVAILABLE, copyLimitedVideo({ ByteArrayInputStream(byteArrayOf(1)) }, target))
        assertEquals("preserve", target.readText())
    }

    @Test fun cancellationIsPropagatedAndPartialFileRemoved() {
        val target = temp.root.resolve("cancelled.mp4")
        var calls = 0
        assertThrows(CancellationException::class.java) {
            copyLimitedVideo({ ByteArrayInputStream(ByteArray(40_000)) }, target) {
                if (++calls == 2) throw CancellationException("cancelled")
            }
        }
        assertFalse(target.exists())
    }

    @Test fun cancellationBeforeCreationDoesNotDeleteExistingFile() {
        val target = temp.newFile("existing.mp4").apply { writeText("preserve") }
        assertThrows(CancellationException::class.java) {
            copyLimitedVideo({ throw CancellationException("cancelled") }, target)
        }
        assertEquals("preserve", target.readText())
    }
}
