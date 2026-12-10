package com.vernu.sms.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val LightColorScheme = lightColorScheme(
    primary = Color(0xFF5E4035),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF0E4D9),
    onPrimaryContainer = Color(0xFF302A25),
    secondary = Color(0xFF356B64),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE4EEE9),
    onSecondaryContainer = Color(0xFF28564F),
    background = Color(0xFFF7F4EE),
    onBackground = Color(0xFF302A25),
    surface = Color(0xFFFFFEFA),
    onSurface = Color(0xFF302A25),
    surfaceVariant = Color(0xFFEEE8DF),
    onSurfaceVariant = Color(0xFF6E655D),
    outline = Color(0xFF87675B),
    outlineVariant = Color(0xFFE4DCD1),
    error = Color(0xFFA22E40),
    surfaceContainerLowest = Color(0xFFFFFEFA),
    surfaceContainerLow = Color(0xFFF9F5EF),
    surfaceContainer = Color(0xFFF5EFE7),
    surfaceContainerHigh = Color(0xFFF1EAE0),
    surfaceContainerHighest = Color(0xFFEEE8DF),
)

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFFF2DBCF),
    onPrimary = Color(0xFF382823),
    primaryContainer = Color(0xFF5E4035),
    onPrimaryContainer = Color(0xFFF2DBCF),
    secondary = Color(0xFFA9D2C8),
    onSecondary = Color(0xFF142F2A),
    secondaryContainer = Color(0xFF28564F),
    onSecondaryContainer = Color(0xFFE4EEE9),
    background = Color(0xFF211B17),
    onBackground = Color(0xFFF1E8DF),
    surface = Color(0xFF2A221D),
    onSurface = Color(0xFFF1E8DF),
    surfaceVariant = Color(0xFF453930),
    onSurfaceVariant = Color(0xFFD7C9BC),
    outline = Color(0xFFA39285),
    outlineVariant = Color(0xFF453930),
    error = Color(0xFFFFB3BB),
    surfaceContainerLowest = Color(0xFF1C1612),
    surfaceContainerLow = Color(0xFF2A221D),
    surfaceContainer = Color(0xFF302721),
    surfaceContainerHigh = Color(0xFF3B3028),
    surfaceContainerHighest = Color(0xFF453930),
)

@Composable
fun TextbeeTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColorScheme
        else -> LightColorScheme
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            window.statusBarColor = colorScheme.background.toArgb()
            WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !darkTheme
            // Up to Android 14 the navigation bar stays dark, so its icons stay light there
            if (Build.VERSION.SDK_INT >= 35) {
                WindowCompat.getInsetsController(window, view).isAppearanceLightNavigationBars = !darkTheme
            }
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
