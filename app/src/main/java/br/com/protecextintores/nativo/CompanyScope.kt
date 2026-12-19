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
