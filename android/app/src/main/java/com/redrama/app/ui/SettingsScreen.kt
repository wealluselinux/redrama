package com.redrama.app.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.redrama.app.BuildConfig
import com.redrama.app.data.AppVersionResponse
import com.redrama.app.data.AuthSession
import com.redrama.app.data.ReDramaRepository
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    repository: ReDramaRepository,
    session: AuthSession?,
    onSignedOut: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val savedUrl by repository.prefs.baseApiUrlFlow.collectAsState(initial = BuildConfig.DEFAULT_API_URL)
    val useDynamicColor by repository.prefs.useDynamicColorFlow.collectAsState(initial = false)

    var urlInput by remember { mutableStateOf(savedUrl) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var updateInfo by remember { mutableStateOf<AppVersionResponse?>(null) }
    var updateStatus by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(savedUrl) {
        urlInput = savedUrl
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.surface)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            text = "Settings",
            style = MaterialTheme.typography.headlineMedium,
        )

        // Signed-In Account Card
        if (session != null) {
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surfaceContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(session.username, style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = session.email,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Surface(
                            shape = CircleShape,
                            color = if (session.isOwner) MaterialTheme.colorScheme.primaryContainer
                            else MaterialTheme.colorScheme.secondaryContainer,
                        ) {
                            Text(
                                text = if (session.isOwner) "Owner" else "Member",
                                style = MaterialTheme.typography.labelMedium,
                                color = if (session.isOwner) MaterialTheme.colorScheme.onPrimaryContainer
                                else MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        // Owner-Only Admin Center shortcut (hidden from all non-owner accounts)
                        if (session.isOwner) {
                            FilledTonalButton(
                                onClick = {
                                    val adminUrl = "${savedUrl.trimEnd('/')}/admin"
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(adminUrl)))
                                },
                                shape = CircleShape,
                            ) {
                                Icon(Icons.Rounded.AdminPanelSettings, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("Admin Center")
                            }
                        }

                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    repository.clearSession()
                                    onSignedOut()
                                }
                            },
                            shape = CircleShape,
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text("Sign out")
                        }
                    }
                }
            }
        }

        // Server Configuration Card
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surfaceContainer,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("Backend API Server", style = MaterialTheme.typography.titleMedium)
                Text(
                    text = "Point the app to your deployed Render service or local development server.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    label = { Text("Base API URL") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            scope.launch {
                                repository.prefs.setBaseApiUrl(urlInput)
                                statusText = "Testing connection..."
                                runCatching {
                                    val health = repository.api().getHealth()
                                    statusText = "Connected to ${health.app ?: "ReDrama"} (${health.db ?: "ok"})"
                                }.onFailure { err ->
                                    statusText = "Saved URL, but health check failed: ${err.localizedMessage}"
                                }
                            }
                        },
                        shape = CircleShape,
                    ) {
                        Icon(Icons.Rounded.CloudDone, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("Save & Test")
                    }

                    OutlinedButton(
                        onClick = { urlInput = "http://10.0.2.2:3000" },
                        shape = CircleShape,
                    ) {
                        Text("Emulator Local")
                    }
                }

                if (statusText != null) {
                    Text(
                        text = statusText!!,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }

        // Material You Theme Card
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surfaceContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Material You Dynamic Color", style = MaterialTheme.typography.titleMedium)
                        Text(
                            text = "Adapt accent colors to your Android wallpaper",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Switch(
                        checked = useDynamicColor,
                        onCheckedChange = { enabled ->
                            scope.launch { repository.prefs.setUseDynamicColor(enabled) }
                        },
                    )
                }
            }
        }

        // App Version & In-App Update Checker
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surfaceContainer,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("App Version & Updates", style = MaterialTheme.typography.titleMedium)
                Text(
                    text = "Installed: v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                FilledTonalButton(
                    onClick = {
                        scope.launch {
                            updateStatus = "Checking /api/app/version..."
                            runCatching {
                                val remote = repository.api().getAppVersion()
                                updateInfo = remote
                                updateStatus = if (remote.versionCode > BuildConfig.VERSION_CODE) {
                                    "Update available: v${remote.version} (Build ${remote.versionCode})"
                                } else {
                                    "You're up to date (latest: v${remote.version})."
                                }
                            }.onFailure { err ->
                                updateStatus = "Update check failed: ${err.localizedMessage}"
                            }
                        }
                    },
                    shape = CircleShape,
                ) {
                    Icon(Icons.Rounded.SystemUpdate, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Check for Updates")
                }

                if (updateStatus != null) {
                    Text(
                        text = updateStatus!!,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.secondary,
                    )
                }

                val remote = updateInfo
                if (remote != null && remote.versionCode > BuildConfig.VERSION_CODE) {
                    Spacer(Modifier.height(4.dp))
                    Button(
                        onClick = {
                            val downloadUrl = repository.resolveMediaUrl(savedUrl, remote.downloadEndpoint)
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl))
                            context.startActivity(intent)
                        },
                        shape = CircleShape,
                    ) {
                        Icon(Icons.Rounded.Download, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Download v${remote.version} APK")
                    }
                }
            }
        }
    }
}
