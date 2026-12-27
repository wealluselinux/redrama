package com.redrama.app.theme

import android.os.Build
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Material Design 3 Dark Scheme — Coral/Amber HCT Palette on Obsidian Charcoal Surfaces
val ObsidianSurface = Color(0xFF0F0F13)
val SurfaceLowest = Color(0xFF0A0A0E)
val SurfaceLow = Color(0xFF15151C)
val SurfaceContainer = Color(0xFF1A1A22)
val SurfaceHigh = Color(0xFF23232E)
val SurfaceHighest = Color(0xFF2D2D3A)

val CoralPrimary = Color(0xFFFFB4A4)
val OnCoralPrimary = Color(0xFF5D1708)
val CoralPrimaryContainer = Color(0xFF8A2916)
val OnCoralPrimaryContainer = Color(0xFFFFDBD2)

val AmberSecondary = Color(0xFFF8BD68)
val OnAmberSecondary = Color(0xFF432B00)
val AmberSecondaryContainer = Color(0xFF5F3F08)
val OnAmberSecondaryContainer = Color(0xFFFFDFB5)

val RoseTertiary = Color(0xFFE5B8DA)
val OnRoseTertiary = Color(0xFF44253F)
val RoseTertiaryContainer = Color(0xFF5D3B57)
val OnRoseTertiaryContainer = Color(0xFFFFD6F4)

val VibrantCoralAccent = Color(0xFFFF6B57)

private val ReDramaDarkColorScheme = darkColorScheme(
    primary = CoralPrimary,
    onPrimary = OnCoralPrimary,
    primaryContainer = CoralPrimaryContainer,
    onPrimaryContainer = OnCoralPrimaryContainer,
    secondary = AmberSecondary,
    onSecondary = OnAmberSecondary,
    secondaryContainer = AmberSecondaryContainer,
    onSecondaryContainer = OnAmberSecondaryContainer,
    tertiary = RoseTertiary,
    onTertiary = OnRoseTertiary,
    tertiaryContainer = RoseTertiaryContainer,
    onTertiaryContainer = OnRoseTertiaryContainer,
    background = ObsidianSurface,
    onBackground = Color(0xFFF2EFF7),
    surface = ObsidianSurface,
    onSurface = Color(0xFFF2EFF7),
    surfaceVariant = SurfaceHigh,
    onSurfaceVariant = Color(0xFFC8C3D2),
    surfaceContainerLowest = SurfaceLowest,
    surfaceContainerLow = SurfaceLow,
    surfaceContainer = SurfaceContainer,
    surfaceContainerHigh = SurfaceHigh,
    surfaceContainerHighest = SurfaceHighest,
    outline = Color(0xFF928D9C),
    outlineVariant = Color(0xFF464350),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
)

private val ReDramaTypography = Typography(
    displaySmall = TextStyle(
        fontSize = 34.sp,
        lineHeight = 40.sp,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = (-0.5).sp,
    ),
    headlineMedium = TextStyle(
        fontSize = 26.sp,
        lineHeight = 32.sp,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = (-0.25).sp,
    ),
    headlineSmall = TextStyle(
        fontSize = 22.sp,
        lineHeight = 28.sp,
        fontWeight = FontWeight.Bold,
    ),
    titleLarge = TextStyle(
        fontSize = 20.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.Bold,
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    bodyLarge = TextStyle(
        fontSize = 15.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Normal,
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal,
    ),
    labelLarge = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.SemiBold,
    ),
)

private val ReDramaShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun ReDramaTheme(
    useDynamicColor: Boolean = false,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val colorScheme = if (useDynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        dynamicDarkColorScheme(context)
    } else {
        ReDramaDarkColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = ReDramaTypography,
        shapes = ReDramaShapes,
        content = content,
    )
}
