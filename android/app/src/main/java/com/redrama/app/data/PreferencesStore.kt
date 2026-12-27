package com.redrama.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.redrama.app.BuildConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.util.UUID

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "redrama_prefs")

data class AuthSession(
    val token: String,
    val username: String,
    val email: String,
    val role: String,
    val isOwner: Boolean,
)

class PreferencesStore(private val context: Context) {

    companion object {
        private val KEY_API_URL = stringPreferencesKey("base_api_url")
        private val KEY_DEVICE_ID = stringPreferencesKey("device_id")
        private val KEY_DYNAMIC_COLOR = booleanPreferencesKey("use_dynamic_color")
        private val KEY_AUTH_TOKEN = stringPreferencesKey("auth_token")
        private val KEY_USER_NAME = stringPreferencesKey("user_username")
        private val KEY_USER_EMAIL = stringPreferencesKey("user_email")
        private val KEY_USER_ROLE = stringPreferencesKey("user_role")
        private val KEY_USER_OWNER = booleanPreferencesKey("user_is_owner")
        private fun progressKey(seriesId: Int) = stringPreferencesKey("progress_series_$seriesId")
    }

    val baseApiUrlFlow: Flow<String> = context.dataStore.data.map { prefs ->
        normalizeBaseUrl(prefs[KEY_API_URL] ?: BuildConfig.DEFAULT_API_URL)
    }

    val useDynamicColorFlow: Flow<Boolean> = context.dataStore.data.map { prefs ->
        prefs[KEY_DYNAMIC_COLOR] ?: false
    }

    val authSessionFlow: Flow<AuthSession?> = context.dataStore.data.map { prefs ->
        val token = prefs[KEY_AUTH_TOKEN]
        if (token.isNullOrBlank()) {
            null
        } else {
            AuthSession(
                token = token,
                username = prefs[KEY_USER_NAME] ?: "",
                email = prefs[KEY_USER_EMAIL] ?: "",
                role = prefs[KEY_USER_ROLE] ?: "user",
                isOwner = prefs[KEY_USER_OWNER] ?: false,
            )
        }
    }

    suspend fun getAuthToken(): String = context.dataStore.data.first()[KEY_AUTH_TOKEN] ?: ""

    suspend fun saveAuthSession(token: String, user: UserDto) {
        context.dataStore.edit { prefs ->
            prefs[KEY_AUTH_TOKEN] = token
            prefs[KEY_USER_NAME] = user.username
            prefs[KEY_USER_EMAIL] = user.email
            prefs[KEY_USER_ROLE] = user.role
            prefs[KEY_USER_OWNER] = user.isOwner && user.role == "owner"
        }
    }

    suspend fun clearAuthSession() {
        context.dataStore.edit { prefs ->
            prefs.remove(KEY_AUTH_TOKEN)
            prefs.remove(KEY_USER_NAME)
            prefs.remove(KEY_USER_EMAIL)
            prefs.remove(KEY_USER_ROLE)
            prefs.remove(KEY_USER_OWNER)
        }
    }

    suspend fun getOrCreateDeviceId(): String {
        val current = context.dataStore.data.first()[KEY_DEVICE_ID]
        if (!current.isNullOrBlank()) return current
        val generated = "android_${UUID.randomUUID().toString().replace("-", "").take(16)}"
        context.dataStore.edit { it[KEY_DEVICE_ID] = generated }
        return generated
    }

    suspend fun setBaseApiUrl(url: String) {
        val clean = normalizeBaseUrl(url)
        context.dataStore.edit { it[KEY_API_URL] = clean }
    }

    suspend fun setUseDynamicColor(enabled: Boolean) {
        context.dataStore.edit { it[KEY_DYNAMIC_COLOR] = enabled }
    }

    suspend fun saveLocalProgress(seriesId: Int, episodeId: Int, positionSec: Long) {
        context.dataStore.edit {
            it[progressKey(seriesId)] = "$episodeId:$positionSec"
        }
    }

    suspend fun getLocalProgress(seriesId: Int): Pair<Int, Long>? {
        val raw = context.dataStore.data.first()[progressKey(seriesId)] ?: return null
        val parts = raw.split(":")
        if (parts.size != 2) return null
        val epId = parts[0].toIntOrNull() ?: return null
        val pos = parts[1].toLongOrNull() ?: 0L
        return epId to pos
    }

    private fun normalizeBaseUrl(raw: String): String {
        val trimmed = raw.trim().ifBlank { BuildConfig.DEFAULT_API_URL }
        val withScheme = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }
        return withScheme.trimEnd('/')
    }
}
