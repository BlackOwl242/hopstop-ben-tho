# Hopstop: Bunny Jam — ProGuard / R8 Rules for Capacitor 9 + Google Mobile Ads

-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*

# Keep Capacitor core & plugins reflection entrypoints
-keep public class * extends com.getcapacitor.Plugin
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class com.getcapacitor.community.admob.** { *; }

# Keep Google Mobile Ads & UMP Consent SDK classes
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.android.ump.** { *; }
-dontwarn com.google.android.gms.ads.**
