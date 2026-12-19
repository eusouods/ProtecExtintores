package br.com.protecextintores.nativo

import org.json.JSONObject

/** Reject ambiguous, overlong or cross-company delegated sessions before storing them. */
internal fun delegatedScope(response: JSONObject, expected: MasterCompany): CompanyScope? {
    val identity = response.optJSONObject("company") ?: return null
    if (response.optString("role") != "admin" ||
        !Regex("d[0-9a-f]{64}").matches(response.optString("token")) ||
        response.optInt("expiresInSeconds") !in 1..600 ||
        identity.optInt("id") != expected.id || identity.optString("slug") != expected.slug) return null
    return if (expected.id == 1) CompanyScope.PRIMARY
        else runCatching { CompanyScope.secondary(expected.slug) }.getOrNull()
}
