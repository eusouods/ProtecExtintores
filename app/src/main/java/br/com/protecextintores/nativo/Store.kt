package br.com.protecextintores.nativo

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/** Guarda no aparelho o login, a última lista de serviços e o tema escolhido. */
object Store {
    private lateinit var prefs: SharedPreferences
    private val tokenScopes = java.util.concurrent.ConcurrentHashMap<String, CompanyScope>()

    @Synchronized fun init(context: Context) {
        prefs = context.getSharedPreferences("protec", Context.MODE_PRIVATE)
        val token = token
        val slug = prefs.getString("companySlug", "").orEmpty()
        if (token.isNotBlank()) {
            val scope = if (slug.isBlank()) CompanyScope.PRIMARY else runCatching { CompanyScope.secondary(slug) }.getOrNull()
            val known = tokenScopes[token]
            if (scope == null || (known != null && known.slug != scope.slug)) clearSession()
            else tokenScopes.putIfAbsent(token, scope)
        }
    }

    internal fun scopeForToken(token: String): CompanyScope? = tokenScopes[token]

    @Synchronized internal fun beginSession(token: String, scope: CompanyScope): Boolean {
        if (token.isBlank()) return false
        tokenScopes[token]?.let { if (it.slug != scope.slug) return false }
        val saved = prefs.edit().remove("profile").remove("portalRole").remove("portalState")
            .putString("token", token).putString("companySlug", scope.slug.orEmpty()).commit()
        if (saved) tokenScopes[token] = scope
        return saved
    }

    var token: String
        get() = prefs.getString("token", "") ?: ""
        set(value) {
            prefs.edit().putString("token", value).apply()
        }

    var profile: String
        get() = prefs.getString("profile", "") ?: ""
        set(value) {
            prefs.edit().putString("profile", value).apply()
        }

    var portalRole: String
        get() = prefs.getString("portalRole", "") ?: ""
        set(value) { prefs.edit().putString("portalRole", value).apply() }

    var portalState: String
        get() = prefs.getString("portalState", "") ?: ""
        set(value) { prefs.edit().putString("portalState", value).apply() }

    var theme: String
        get() = prefs.getString("theme", "auto") ?: "auto"
        set(value) {
            prefs.edit().putString("theme", value).apply()
        }

    val deviceId: String
        get() {
            var id = prefs.getString("device", "") ?: ""
            if (id.isEmpty()) {
                id = UUID.randomUUID().toString()
                prefs.edit().putString("device", id).apply()
            }
            return id
        }

    @Synchronized fun clearSession() {
        prefs.edit().remove("token").remove("profile").remove("portalRole").remove("portalState").remove("companySlug").apply()
    }
}
