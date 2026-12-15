package br.com.protecextintores.nativo

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private val LightColors = lightColorScheme(
    primary = Color(0xFF1655C7),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFD8E6FC),
    onPrimaryContainer = Color(0xFF182137),
    secondary = Color(0xFF1655C7),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFD8E6FC),
    onSecondaryContainer = Color(0xFF182137),
    tertiary = Color(0xFF82500D),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFF0D5),
    onTertiaryContainer = Color(0xFF82500D),
    background = Color(0xFFF7F9FE),
    onBackground = Color(0xFF182137),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF182137),
    surfaceVariant = Color(0xFFEDF2FA),
    onSurfaceVariant = Color(0xFF536079),
    outline = Color(0xFFD7E0EF),
    outlineVariant = Color(0xFF72829D),
    surfaceTint = Color(0xFF1655C7),
    surfaceDim = Color(0xFFF1F4FA),
    surfaceBright = Color(0xFFFFFFFF),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF7F9FE),
    surfaceContainer = Color(0xFFEDF2FA),
    surfaceContainerHigh = Color(0xFFD8E6FC),
    surfaceContainerHighest = Color(0xFFE2EBFA),
    inverseSurface = Color(0xFF1A2538),
    inverseOnSurface = Color(0xFFEFF3FC),
    inversePrimary = Color(0xFFA4C7FF),
    scrim = Color(0xFF1C2E4B),
    error = Color(0xFFB3261E),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFE7E4),
    onErrorContainer = Color(0xFF8A201A)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFA4C7FF),
    onPrimary = Color(0xFF102541),
    primaryContainer = Color(0xFF2D4468),
    onPrimaryContainer = Color(0xFFEFF3FC),
    secondary = Color(0xFFA4C7FF),
    onSecondary = Color(0xFF102541),
    secondaryContainer = Color(0xFF2D4468),
    onSecondaryContainer = Color(0xFFEFF3FC),
    tertiary = Color(0xFFFFD38A),
    onTertiary = Color(0xFF44351A),
    tertiaryContainer = Color(0xFF42321E),
    onTertiaryContainer = Color(0xFFFFD38A),
    background = Color(0xFF101114),
    onBackground = Color(0xFFEFF3FC),
    surface = Color(0xFF1A1C20),
    onSurface = Color(0xFFEFF3FC),
    surfaceVariant = Color(0xFF24272D),
    onSurfaceVariant = Color(0xFFB9C2D1),
    outline = Color(0xFF404752),
    outlineVariant = Color(0xFF8D9AAE),
    surfaceTint = Color(0xFFA4C7FF),
    surfaceDim = Color(0xFF101114),
    surfaceBright = Color(0xFF303947),
    surfaceContainerLowest = Color(0xFF101114),
    surfaceContainerLow = Color(0xFF1A1C20),
    surfaceContainer = Color(0xFF24272D),
    surfaceContainerHigh = Color(0xFF2C3037),
    surfaceContainerHighest = Color(0xFF303947),
    inverseSurface = Color(0xFFFCFDFF),
    inverseOnSurface = Color(0xFF182137),
    inversePrimary = Color(0xFF1655C7),
    scrim = Color(0xFF090E17),
    error = Color(0xFFFF8A80),
    onError = Color(0xFF421B17),
    errorContainer = Color(0xFF5C2824),
    onErrorContainer = Color(0xFFFFDAD6)
)

private val ThemeEasing = CubicBezierEasing(.2f, 0f, 0f, 1f)

@Composable
private fun animatedThemeColor(color: Color, name: String): Color =
    animateColorAsState(color, animationSpec = tween(560, easing = ThemeEasing), label = name).value

@Composable
private fun animatedColorScheme(target: ColorScheme): ColorScheme = target.copy(
    primary = animatedThemeColor(target.primary, "primary"),
    onPrimary = animatedThemeColor(target.onPrimary, "onPrimary"),
    primaryContainer = animatedThemeColor(target.primaryContainer, "primaryContainer"),
    onPrimaryContainer = animatedThemeColor(target.onPrimaryContainer, "onPrimaryContainer"),
    secondary = animatedThemeColor(target.secondary, "secondary"),
    onSecondary = animatedThemeColor(target.onSecondary, "onSecondary"),
    secondaryContainer = animatedThemeColor(target.secondaryContainer, "secondaryContainer"),
    onSecondaryContainer = animatedThemeColor(target.onSecondaryContainer, "onSecondaryContainer"),
    tertiary = animatedThemeColor(target.tertiary, "tertiary"),
    onTertiary = animatedThemeColor(target.onTertiary, "onTertiary"),
    tertiaryContainer = animatedThemeColor(target.tertiaryContainer, "tertiaryContainer"),
    onTertiaryContainer = animatedThemeColor(target.onTertiaryContainer, "onTertiaryContainer"),
    background = animatedThemeColor(target.background, "background"),
    onBackground = animatedThemeColor(target.onBackground, "onBackground"),
    surface = animatedThemeColor(target.surface, "surface"),
    onSurface = animatedThemeColor(target.onSurface, "onSurface"),
    surfaceVariant = animatedThemeColor(target.surfaceVariant, "surfaceVariant"),
    onSurfaceVariant = animatedThemeColor(target.onSurfaceVariant, "onSurfaceVariant"),
    surfaceDim = animatedThemeColor(target.surfaceDim, "surfaceDim"),
    surfaceBright = animatedThemeColor(target.surfaceBright, "surfaceBright"),
    surfaceContainerLowest = animatedThemeColor(target.surfaceContainerLowest, "surfaceContainerLowest"),
    surfaceContainerLow = animatedThemeColor(target.surfaceContainerLow, "surfaceContainerLow"),
    surfaceContainer = animatedThemeColor(target.surfaceContainer, "surfaceContainer"),
    surfaceContainerHigh = animatedThemeColor(target.surfaceContainerHigh, "surfaceContainerHigh"),
    surfaceContainerHighest = animatedThemeColor(target.surfaceContainerHighest, "surfaceContainerHighest"),
    outline = animatedThemeColor(target.outline, "outline"),
    outlineVariant = animatedThemeColor(target.outlineVariant, "outlineVariant"),
    surfaceTint = animatedThemeColor(target.surfaceTint, "surfaceTint"),
    inverseSurface = animatedThemeColor(target.inverseSurface, "inverseSurface"),
    inverseOnSurface = animatedThemeColor(target.inverseOnSurface, "inverseOnSurface"),
    inversePrimary = animatedThemeColor(target.inversePrimary, "inversePrimary"),
    scrim = animatedThemeColor(target.scrim, "scrim"),
    error = animatedThemeColor(target.error, "error"),
    onError = animatedThemeColor(target.onError, "onError"),
    errorContainer = animatedThemeColor(target.errorContainer, "errorContainer"),
    onErrorContainer = animatedThemeColor(target.onErrorContainer, "onErrorContainer")
)

internal val ColorScheme.protecBrand: Color
    get() = surfaceContainer

internal val ColorScheme.protecOnBrand: Color
    get() = onSurface

internal val ColorScheme.protecAction: Color
    get() = if (background.luminance() > .5f) Color(0xFF1762DF) else Color(0xFF2867DD)

internal val ColorScheme.protecOnAction: Color
    get() = if (background.luminance() > .5f) Color(0xFFFFFFFF) else Color(0xFFFFFFFF)

internal val ColorScheme.protecSuccess: Color
    get() = if (background.luminance() > .5f) Color(0xFF1B6A52) else Color(0xFF9AE1CA)

internal val ColorScheme.protecSuccessContainer: Color
    get() = if (background.luminance() > .5f) Color(0xFFDBF3EA) else Color(0xFF204437)

@OptIn(ExperimentalTextApi::class)
private val Inter = FontFamily(
    listOf(400, 500, 600, 650, 700, 800, 900).map { value ->
        Font(R.font.inter, weight = FontWeight(value),
            variationSettings = FontVariation.Settings(FontVariation.weight(value)))
    }
)

private val ProtecTypography = Typography().let {
    Typography(
        displayLarge = it.displayLarge.copy(fontFamily = Inter),
        displayMedium = it.displayMedium.copy(fontFamily = Inter),
        displaySmall = it.displaySmall.copy(fontFamily = Inter),
        headlineLarge = it.headlineLarge.copy(fontFamily = Inter),
        headlineMedium = it.headlineMedium.copy(fontFamily = Inter),
        headlineSmall = it.headlineSmall.copy(fontFamily = Inter),
        titleLarge = it.titleLarge.copy(fontFamily = Inter),
        titleMedium = it.titleMedium.copy(fontFamily = Inter),
        titleSmall = it.titleSmall.copy(fontFamily = Inter),
        bodyLarge = it.bodyLarge.copy(fontFamily = Inter),
        bodyMedium = it.bodyMedium.copy(fontFamily = Inter),
        bodySmall = it.bodySmall.copy(fontFamily = Inter),
        labelLarge = it.labelLarge.copy(fontFamily = Inter, fontWeight = FontWeight(650)),
        labelMedium = it.labelMedium.copy(fontFamily = Inter),
        labelSmall = it.labelSmall.copy(fontFamily = Inter)
    )
}

@Composable
fun ProtecTheme(mode: String, content: @Composable () -> Unit) {
    val dark = when (mode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = animatedColorScheme(if (dark) DarkColors else LightColors),
        typography = ProtecTypography,
        shapes = Shapes(extraSmall = RoundedCornerShape(8.dp), small = RoundedCornerShape(12.dp),
            medium = RoundedCornerShape(16.dp), large = RoundedCornerShape(24.dp),
            extraLarge = RoundedCornerShape(28.dp)),
        content = content
    )
}
