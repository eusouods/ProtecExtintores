package br.com.protecextintores.nativo

import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject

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

    @Test fun aliasesOfThePrimaryCompanyUseTheOriginalKeys() {
        val alias = CompanyScope.secondary("protec")
        val identity = JSONObject().put("id", 1).put("slug", "protec")
        val scope = canonicalLoginScope(alias, identity)!!
        assertNull(scope.slug)
        assertEquals(CompanyScope.PRIMARY.draftKey("admin"), scope.draftKey("admin"))
        assertEquals(CompanyScope.PRIMARY.queueAccountKey("https://api.example", "admin"), scope.queueAccountKey("https://api.example", "admin"))
    }

    @Test fun unknownOrMismatchedCompaniesFailClosed() {
        val requested = CompanyScope.secondary("empresa-a")
        assertNull(canonicalLoginScope(requested, null))
        assertNull(canonicalLoginScope(requested, JSONObject().put("id", 2).put("slug", "empresa-b")))
        assertNull(canonicalLoginScope(CompanyScope.PRIMARY, JSONObject().put("id", 2).put("slug", "empresa-a")))
        assertNotNull(canonicalLoginScope(requested, JSONObject().put("id", 2).put("slug", "empresa-a")))
        assertNotNull(canonicalLoginScope(CompanyScope.PRIMARY, null))
    }
}
