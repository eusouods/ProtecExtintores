package br.com.protecextintores.nativo

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

internal fun registrationTokenKey(token: String): String = MessageDigest.getInstance("SHA-256")
    .digest(token.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 0xff) }

internal fun registrationAccountKey(account: String): String = CompanyScope.PRIMARY.queueAccountKey(Api.BASE, account)

internal fun scheduleRegistrationSync(context: Context) {
    val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
    val work = OneTimeWorkRequestBuilder<RegistrationSyncWorker>()
        .setConstraints(constraints)
        .build()
    val manager = WorkManager.getInstance(context)
    manager.enqueueUniqueWork("registration-sync", ExistingWorkPolicy.KEEP, work)
    val periodic = PeriodicWorkRequestBuilder<RegistrationSyncWorker>(15, TimeUnit.MINUTES)
        .setConstraints(constraints).build()
    manager.enqueueUniquePeriodicWork("registration-sync-periodic", ExistingPeriodicWorkPolicy.KEEP, periodic)
}

class RegistrationSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Store.init(applicationContext)
        val token = Store.token
        if (token.isBlank()) return Result.success()
        val scope = Store.scopeForToken(token) ?: return Result.success()
        val vault = RegistrationDraftStore(applicationContext)
        val admin = Store.portalRole == "admin"
        val path = if (admin) "/api/offline/admin/registration-catalog" else "/api/offline/bootstrap"
        val identity = Api.teamSection(token, path)
        if (!identity.ok) return if (identity.code == 401 || identity.code == 403) Result.success() else Result.retry()
        val account = RegistrationCatalog(identity.json).account
        if (account.isBlank() || Store.token != token) return Result.success()
        val prefix = "queue:" + scope.queueAccountKey(Api.BASE, account) + ":"
        for (key in vault.keys(prefix)) {
            if (Store.token != token) return Result.success()
            val item = try { vault.read(key) } catch (_: Exception) { return Result.retry() } ?: continue
            if (item.optBoolean("conflict")) continue
            val operation = item.optString("operation")
            if (runCatching { org.json.JSONObject(operation).optString("accountKey") }.getOrDefault("") != account || item.optBoolean("admin") != admin) continue
            val response = Api.registerService(token, item.optBoolean("admin"), operation)
            if (response.ok && response.json.optBoolean("ok")) {
                if (!vault.clear(key)) return Result.retry()
            } else if (response.code == 401) {
                return Result.success()
            } else if (response.code in 400..499 && response.code != 408 && response.code != 429) {
                item.put("conflict", true).put("error", response.error.ifBlank { "O servidor recusou a ordem. Revise os dados." })
                if (!vault.write(key, item)) return Result.retry()
            } else return Result.retry()
        }
        return Result.success()
    }
}
