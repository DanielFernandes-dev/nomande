import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppColors {
  static const surface = Color(0xFF101415);
  static const surfaceDim = Color(0xFF101415);
  static const surfaceBright = Color(0xFF363a3b);
  static const surfaceContainerLowest = Color(0xFF0b0f10);
  static const surfaceContainerLow = Color(0xFF191c1e);
  static const surfaceContainer = Color(0xFF1d2022);
  static const surfaceContainerHigh = Color(0xFF272a2c);
  static const surfaceContainerHighest = Color(0xFF323537);
  static const onSurface = Color(0xFFe0e3e5);
  static const onSurfaceVariant = Color(0xFFc5c6cd);
  static const inverseSurface = Color(0xFFe0e3e5);
  static const inverseOnSurface = Color(0xFF2d3133);
  static const outline = Color(0xFF8f9097);
  static const outlineVariant = Color(0xFF45474c);

  static const primary = Color(0xFFb8c7e4);
  static const onPrimary = Color(0xFF223148);
  static const primaryContainer = Color(0xFF1a2940);
  static const onPrimaryContainer = Color(0xFF8190ac);
  static const inversePrimary = Color(0xFF505f78);

  static const secondary = Color(0xFFc3c0ff);
  static const onSecondary = Color(0xFF272377);
  static const secondaryContainer = Color(0xFF3e3c8f);
  static const onSecondaryContainer = Color(0xFFafadff);

  static const tertiary = Color(0xFF4edea3);
  static const onTertiary = Color(0xFF003824);
  static const tertiaryContainer = Color(0xFF00301e);
  static const onTertiaryContainer = Color(0xFF00a472);

  static const error = Color(0xFFffb4ab);
  static const onError = Color(0xFF690005);
  static const errorContainer = Color(0xFF93000a);
  static const onErrorContainer = Color(0xFFffdad6);

  static const background = Color(0xFF101415);
  static const onBackground = Color(0xFFe0e3e5);
  static const surfaceVariant = Color(0xFF323537);

  static const primaryFixed = Color(0xFFd5e3ff);
  static const secondaryFixed = Color(0xFFe2dfff);
  static const tertiaryFixed = Color(0xFF6ffbbe);
}

class AppSpacing {
  static const unit = 4.0;
  static const containerMax = 1200.0;
  static const gutter = 24.0;
  static const marginMobile = 16.0;
  static const marginDesktop = 40.0;
  static const stackSm = 8.0;
  static const stackMd = 16.0;
  static const stackLg = 32.0;
}

class AppRadius {
  static const sm = Radius.circular(2.0);
  static const defaultR = Radius.circular(4.0);
  static const md = Radius.circular(6.0);
  static const lg = Radius.circular(8.0);
  static const xl = Radius.circular(12.0);
  static const full = Radius.circular(9999.0);

  static BorderRadius get smAll => BorderRadius.all(sm);
  static BorderRadius get defaultAll => BorderRadius.all(defaultR);
  static BorderRadius get mdAll => BorderRadius.all(md);
  static BorderRadius get lgAll => BorderRadius.all(lg);
  static BorderRadius get xlAll => BorderRadius.all(xl);
  static BorderRadius get fullAll => BorderRadius.all(full);
}

class AppTheme {
  static ThemeData get dark {
    final interText = GoogleFonts.interTextTheme();
    final monoText = GoogleFonts.jetBrainsMonoTextTheme();

    final colorScheme = ColorScheme.dark(
      surface: AppColors.surface,
      onSurface: AppColors.onSurface,
      primary: AppColors.primary,
      onPrimary: AppColors.onPrimary,
      primaryContainer: AppColors.primaryContainer,
      onPrimaryContainer: AppColors.onPrimaryContainer,
      secondary: AppColors.secondary,
      onSecondary: AppColors.onSecondary,
      secondaryContainer: AppColors.secondaryContainer,
      onSecondaryContainer: AppColors.onSecondaryContainer,
      tertiary: AppColors.tertiary,
      onTertiary: AppColors.onTertiary,
      tertiaryContainer: AppColors.tertiaryContainer,
      onTertiaryContainer: AppColors.onTertiaryContainer,
      error: AppColors.error,
      onError: AppColors.onError,
      errorContainer: AppColors.errorContainer,
      onErrorContainer: AppColors.onErrorContainer,
      outline: AppColors.outline,
      outlineVariant: AppColors.outlineVariant,
      inverseSurface: AppColors.inverseSurface,
      onInverseSurface: AppColors.inverseOnSurface,
      surfaceContainerHighest: AppColors.surfaceContainerHighest,
      surfaceContainerHigh: AppColors.surfaceContainerHigh,
      surfaceContainer: AppColors.surfaceContainer,
      surfaceContainerLow: AppColors.surfaceContainerLow,
      surfaceContainerLowest: AppColors.surfaceContainerLowest,
      surfaceBright: AppColors.surfaceBright,
      surfaceDim: AppColors.surfaceDim,
      surfaceTint: AppColors.primary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: AppColors.surface,
      textTheme: TextTheme(
        headlineLarge: interText.headlineLarge?.copyWith(
          fontSize: 32,
          fontWeight: FontWeight.w700,
          height: 40 / 32,
          letterSpacing: -0.02,
        ),
        headlineMedium: interText.headlineMedium?.copyWith(
          fontSize: 20,
          fontWeight: FontWeight.w600,
          height: 28 / 20,
        ),
        bodyLarge: interText.bodyLarge?.copyWith(
          fontSize: 16,
          fontWeight: FontWeight.w400,
          height: 26 / 16,
        ),
        bodyMedium: interText.bodyMedium?.copyWith(
          fontSize: 14,
          fontWeight: FontWeight.w400,
          height: 22 / 14,
        ),
        labelSmall: monoText.labelSmall?.copyWith(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          height: 16 / 12,
          letterSpacing: 0.05,
        ),
        labelMedium: interText.labelMedium?.copyWith(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          height: 16 / 12,
        ),
        titleSmall: interText.titleSmall?.copyWith(
          fontSize: 24,
          fontWeight: FontWeight.w700,
          height: 32 / 24,
          letterSpacing: -0.01,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.surface.withValues(alpha: 0.85),
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleTextStyle: GoogleFonts.inter(
          fontSize: 20,
          fontWeight: FontWeight.w600,
          color: AppColors.onSurface,
        ),
      ),
      cardTheme: CardThemeData(
        color: AppColors.surfaceContainer,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.lgAll,
          side: const BorderSide(color: AppColors.outlineVariant),
        ),
        margin: EdgeInsets.zero,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: false,
        enabledBorder: const UnderlineInputBorder(
          borderSide: BorderSide(color: AppColors.outlineVariant),
        ),
        focusedBorder: const UnderlineInputBorder(
          borderSide: BorderSide(color: AppColors.primary, width: 2),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.gutter,
          vertical: AppSpacing.stackMd,
        ),
        hintStyle: GoogleFonts.inter(
          color: AppColors.onSurface.withValues(alpha: 0.4),
          fontSize: 16,
        ),
      ),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.defaultAll,
        ),
        side: const BorderSide(color: AppColors.outline),
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppColors.tertiary;
          }
          return Colors.transparent;
        }),
        checkColor: WidgetStateProperty.all(Colors.white),
      ),
      dividerTheme: const DividerThemeData(
        color: AppColors.outlineVariant,
        thickness: 1,
        space: 0,
      ),
    );
  }
}
