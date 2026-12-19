package br.com.protecextintores.nativo

/** Immutable routing and storage scope for one company. Never derive this from a mutable screen. */
internal class CompanyScope private constructor(val slug: String?) {
    companion object {
        val PRIMARY = CompanyScope(null)
        private val slugPattern = Regex("[a-z0-9][a-z0-9-]{0,28}[a-z0-9]")

        fun secondary(slug: String): CompanyScope {
            require(slugPattern.matches(slug)) { "Identificador de empresa inválido" }
            return CompanyScope(slug)
        }
    }

    val apiPrefix: String get() = slug?.let { "/t/$it" } ?: ""
    fun routeApiPath(path: String): String {
        require(path.startsWith("/api/")) { "Caminho da API inválido" }
        return apiPrefix + path
    }
    fun queueAccountKey(base: String, account: String): String =
        registrationTokenKey(base + apiPrefix + "|" + account)

    // Keep the original primary-company key readable without moving or deleting drafts.
    fun draftKey(account: String): String = slug?.let {
        "tenant:" + registrationTokenKey(it) + ":" + registrationTokenKey(account)
    } ?: account
}

/** Do not create a second local queue for an alias of the principal company. */
internal fun canonicalLoginScope(requested: CompanyScope, company: org.json.JSONObject?): CompanyScope? = when {
    company == null && requested.slug == null -> CompanyScope.PRIMARY
    company == null -> null // Old server: no safe way to identify a company alias.
    company.optInt("id") == 1 && (requested.slug == null || company.optString("slug") == requested.slug) -> CompanyScope.PRIMARY
    company.optInt("id") > 1 && company.optString("slug") == requested.slug -> requested
    else -> null
}
