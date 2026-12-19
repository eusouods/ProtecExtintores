package br.com.protecextintores.nativo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiResponseTest {
    @Test fun validObjectAndListRemainSuccessful() {
        val obj = Api.parseResponse(200, """{"revision":3}""")
        assertTrue(obj.ok)
        assertEquals(3, obj.json.getInt("revision"))
        val list = Api.parseResponse(200, """[{"id":"servico"}]""")
        assertTrue(list.ok)
        assertEquals("servico", list.json.getJSONArray("items").getJSONObject(0).getString("id"))
    }

    @Test fun successfulHtmlCannotOverwriteOfflineState() {
        val result = Api.parseResponse(200, "<html>proxy indisponível</html>")
        assertFalse(result.ok)
        assertEquals(502, result.code)
        assertFalse(result.json.toString().contains("<html>"))
    }

    @Test fun failedHttpStatusIsPreservedForRetryAndAuthentication() {
        val unauthorized = Api.parseResponse(401, "resposta inválida")
        assertEquals(401, unauthorized.code)
        val temporary = Api.parseResponse(503, "temporariamente indisponível")
        assertEquals(503, temporary.code)
        assertFalse(temporary.ok)
    }
}
