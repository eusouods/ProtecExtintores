package br.com.protecextintores.nativo

import org.junit.Assert.*
import org.junit.Test

class CompanyScopeTest {
    @Test fun primaryKeysRemainCompatible() {
        val base = "https://api.example"
        val account = "admin:ana"
        assertEquals(registrationTokenKey("$base|$account"), CompanyScope.PRIMARY.queueAccountKey(base, account))
        assertEquals(account, CompanyScope.PRIMARY.draftKey(account))
        assertEquals("", CompanyScope.PRIMARY.apiPrefix)
    }

    @Test fun companyKeysAndRoutesAreIsolated() {
        val a = CompanyScope.secondary("empresa-a")
        val b = CompanyScope.secondary("empresa-b")
        assertEquals("/t/empresa-a", a.apiPrefix)
        assertEquals("/t/empresa-a/api/session", a.routeApiPath("/api/session"))
        assertEquals("/api/session", CompanyScope.PRIMARY.routeApiPath("/api/session"))
        assertThrows(IllegalArgumentException::class.java) { a.routeApiPath("/media/test") }
        assertNotEquals(a.queueAccountKey("https://api.example", "admin"), b.queueAccountKey("https://api.example", "admin"))
        assertNotEquals(a.draftKey("admin"), b.draftKey("admin"))
        assertNotEquals(a.draftKey("admin"), CompanyScope.PRIMARY.draftKey("admin"))
    }

    @Test fun invalidCompanyNamesAreRejected() {
        listOf("", "a", "../empresa", "Empresa", "a/b", "-abc", "abc-", "abc?x=1").forEach { slug ->
            assertThrows(IllegalArgumentException::class.java) { CompanyScope.secondary(slug) }
        }
    }
}
