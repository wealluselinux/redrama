package com.redrama.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.VpnKey
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.redrama.app.BuildConfig
import com.redrama.app.data.CheckEmailRequest
import com.redrama.app.data.LoginRequest
import com.redrama.app.data.ReDramaRepository
import com.redrama.app.data.RegisterRequest
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import retrofit2.HttpException

@Composable
fun AuthGateScreen(
    repository: ReDramaRepository,
    onAuthenticated: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val savedUrl by repository.prefs.baseApiUrlFlow.collectAsState(initial = BuildConfig.DEFAULT_API_URL)

    var isRegisterMode by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var accessCode by remember { mutableStateOf("") }
    var isOwnerSetupEligible by remember { mutableStateOf(false) }

    var showServerConfig by remember { mutableStateOf(false) }
    var serverUrlInput by remember { mutableStateOf(savedUrl) }
    var isSubmitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(savedUrl) {
        serverUrlInput = savedUrl
    }

    // Live check if entered email qualifies for first-time Owner setup (no access code required)
    LaunchedEffect(isRegisterMode, email, savedUrl) {
        if (!isRegisterMode) {
            isOwnerSetupEligible = false
            return@LaunchedEffect
        }
        val cleanEmail = email.trim().lowercase()
        if (!cleanEmail.contains("@")) {
            isOwnerSetupEligible = false
            return@LaunchedEffect
        }
        delay(220)
        runCatching {
            val res = repository.api().checkEmail(CheckEmailRequest(cleanEmail))
            isOwnerSetupEligible = res.isOwnerSetup
        }.onFailure {
            isOwnerSetupEligible = false
        }
    }

    fun parseHttpError(err: Throwable): String {
        if (err is HttpException) {
            val raw = runCatching { err.response()?.errorBody()?.string() }.getOrNull()
            if (!raw.isNullOrBlank()) {
                val parsed = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                if (!parsed.isNullOrBlank()) return parsed
            }
            return "Request failed (HTTP ${err.code()})"
        }
        return err.localizedMessage ?: "Connection failed. Check Server URL."
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.surface)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surfaceContainer,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.primaryContainer,
                        modifier = Modifier.size(48.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        }
                    }
                    Column {
                        Text(
                            text = "ReDrama",
                            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.ExtraBold),
                        )
                        Text(
                            text = "Invite-only vertical microdramas",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                // Segmented Pill Toggle: Sign In / Create Account
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val signInModifier = Modifier.weight(1f)
                        if (!isRegisterMode) {
                            FilledTonalButton(
                                onClick = {
                                    isRegisterMode = false
                                    errorMsg = null
                                },
                                shape = CircleShape,
                                modifier = signInModifier,
                            ) { Text("Sign in") }
                        } else {
                            TextButton(
                                onClick = {
                                    isRegisterMode = false
                                    errorMsg = null
                                },
                                shape = CircleShape,
                                modifier = signInModifier,
                            ) { Text("Sign in") }
                        }

                        val regModifier = Modifier.weight(1f)
                        if (isRegisterMode) {
                            FilledTonalButton(
                                onClick = {
                                    isRegisterMode = true
                                    errorMsg = null
                                },
                                shape = CircleShape,
                                modifier = regModifier,
                            ) { Text("Create account") }
                        } else {
                            TextButton(
                                onClick = {
                                    isRegisterMode = true
                                    errorMsg = null
                                },
                                shape = CircleShape,
                                modifier = regModifier,
                            ) { Text("Create account") }
                        }
                    }
                }

                if (isRegisterMode) {
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        label = { Text("Username") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text(if (isRegisterMode) "Email address" else "Email or username") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                if (isRegisterMode) {
                    if (isOwnerSetupEligible) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.VerifiedUser,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                )
                                Text(
                                    text = "Owner setup — no access code required",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                                )
                            }
                        }
                    } else {
                        OutlinedTextField(
                            value = accessCode,
                            onValueChange = { accessCode = it.uppercase() },
                            label = { Text("Access code") },
                            placeholder = { Text("RD-XXXX-XXXX") },
                            leadingIcon = { Icon(Icons.Rounded.VpnKey, contentDescription = null) },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = FontFamily.Monospace),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                if (errorMsg != null) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = errorMsg!!,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                }

                Button(
                    onClick = {
                        scope.launch {
                            errorMsg = null
                            isSubmitting = true
                            runCatching {
                                val api = repository.api()
                                val authRes = if (isRegisterMode) {
                                    api.register(
                                        RegisterRequest(
                                            username = username.trim(),
                                            email = email.trim(),
                                            password = password,
                                            accessCode = if (isOwnerSetupEligible) null else accessCode.trim().uppercase(),
                                        )
                                    )
                                } else {
                                    api.login(
                                        LoginRequest(
                                            identifier = email.trim(),
                                            password = password,
                                        )
                                    )
                                }
                                repository.setSession(authRes.token, authRes.user)
                            }.onSuccess {
                                onAuthenticated()
                            }.onFailure { err ->
                                errorMsg = parseHttpError(err)
                            }
                            isSubmitting = false
                        }
                    },
                    enabled = !isSubmitting,
                    shape = CircleShape,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                ) {
                    if (isSubmitting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onPrimary,
                        )
                    } else {
                        Text(if (isRegisterMode) "Create account" else "Sign in")
                    }
                }

                // Collapsible Server URL Config so users can point to Render or local emulator before signing in
                TextButton(
                    onClick = { showServerConfig = !showServerConfig },
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                ) {
                    Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (showServerConfig) "Hide server URL" else "Server: $savedUrl")
                }

                if (showServerConfig) {
                    OutlinedTextField(
                        value = serverUrlInput,
                        onValueChange = { serverUrlInput = it },
                        label = { Text("Backend API URL") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledTonalButton(
                            onClick = {
                                scope.launch {
                                    repository.prefs.setBaseApiUrl(serverUrlInput)
                                    showServerConfig = false
                                }
                            },
                            shape = CircleShape,
                        ) {
                            Text("Save URL")
                        }
                        TextButton(
                            onClick = { serverUrlInput = "http://10.0.2.2:3000" },
                        ) {
                            Text("Use Emulator Local")
                        }
                    }
                }
            }
        }
    }
}
