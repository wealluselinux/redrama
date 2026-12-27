package com.redrama.app.data

import android.net.Uri
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

class ReDramaRepository(val prefs: PreferencesStore) {

    @Volatile
    private var cachedBaseUrl: String = ""

    @Volatile
    private var cachedApi: ReDramaApi? = null

    @Volatile
    private var cachedToken: String = ""

    suspend fun getBaseUrl(): String = prefs.baseApiUrlFlow.first()

    suspend fun setSession(token: String, user: UserDto) {
        cachedToken = token
        prefs.saveAuthSession(token, user)
    }

    suspend fun clearSession() {
        cachedToken = ""
        prefs.clearAuthSession()
    }

    suspend fun api(): ReDramaApi {
        val baseUrl = getBaseUrl()
        val tokenNow = prefs.getAuthToken()
        cachedToken = tokenNow

        val existing = cachedApi
        if (existing != null && cachedBaseUrl == baseUrl) {
            return existing
        }

        val deviceId = prefs.getOrCreateDeviceId()
        val headerInterceptor = Interceptor { chain ->
            val token = cachedToken.ifBlank { runBlocking { prefs.getAuthToken() } }
            val builder = chain.request().newBuilder()
                .header("X-Device-Id", deviceId)
            if (token.isNotBlank()) {
                builder.header("Authorization", "Bearer $token")
            }
            chain.proceed(builder.build())
        }

        val client = OkHttpClient.Builder()
            .addInterceptor(headerInterceptor)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()

        val retrofit = Retrofit.Builder()
            .baseUrl("$baseUrl/")
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()

        val created = retrofit.create(ReDramaApi::class.java)
        cachedBaseUrl = baseUrl
        cachedApi = created
        return created
    }

    fun resolveMediaUrl(baseUrl: String, url: String?): String {
        if (url.isNullOrBlank()) return ""
        val resolved = if (url.startsWith("http://") || url.startsWith("https://")) {
            url
        } else {
            val cleanBase = baseUrl.trimEnd('/')
            val cleanPath = if (url.startsWith("/")) url else "/$url"
            "$cleanBase$cleanPath"
        }

        if (resolved.contains("/api/stream/") && cachedToken.isNotBlank() && !resolved.contains("token=")) {
            val sep = if (resolved.contains("?")) "&" else "?"
            return "$resolved${sep}token=${Uri.encode(cachedToken)}"
        }
        return resolved
    }

    suspend fun saveWatchProgress(seriesId: Int, episodeId: Int, positionSec: Long) {
        prefs.saveLocalProgress(seriesId, episodeId, positionSec)
        runCatching {
            api().saveProgress(
                ProgressRequest(
                    seriesId = seriesId,
                    episodeId = episodeId,
                    positionSeconds = positionSec.toDouble(),
                )
            )
        }
    }
}

fun formatViewsCompact(views: Long): String = when {
    views >= 1_000_000 -> String.format("%.1fM", views / 1_000_000.0)
    views >= 1_000 -> String.format("%.1fK", views / 1_000.0)
    else -> views.toString()
}

fun formatDurationShort(seconds: Int): String {
    val safe = seconds.coerceAtLeast(0)
    val mins = safe / 60
    val secs = safe % 60
    return String.format("%d:%02d", mins, secs)
}
