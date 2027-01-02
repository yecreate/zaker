# The pages call these by name.
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# The credentials library finds its connection to Google Play services by name.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
