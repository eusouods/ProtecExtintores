package br.com.protecextintores.nativo

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class MasterContractTest {
    private val company = MasterCompany(2, "empresa-a", "Empresa A")
    private fun valid() = JSONObject().put("token", "d" + "a".repeat(64)).put("role", "admin")
        .put("expiresInSeconds", 600).put("company", JSONObject().put("id", 2).put("slug", "empresa-a"))

    @Test fun acceptsOnlyTheRequestedCompanyAndShortSession() {
        assertEquals("empresa-a", delegatedScope(valid(), company)?.slug)
        assertNull(delegatedScope(valid().put("role", "employee"), company))
        assertNull(delegatedScope(valid().put("token", "invalid"), company))
        assertNull(delegatedScope(valid().put("expiresInSeconds", 601), company))
        assertNull(delegatedScope(valid().put("company", JSONObject().put("id", 3).put("slug", "empresa-a")), company))
        assertNull(delegatedScope(valid().put("company", JSONObject().put("id", 2).put("slug", "empresa-b")), company))
    }

    @Test fun principalDelegationUsesOriginalStorageScope() {
        val principal = MasterCompany(1, "protec", "Principal")
        val data = valid().put("company", JSONObject().put("id", 1).put("slug", "protec"))
        assertNull(delegatedScope(data, principal)!!.slug)
    }
}
