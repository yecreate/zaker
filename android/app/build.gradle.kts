plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The pages: Tom, the timer and the cat maker from web/, a few parts of the desktop app, and what only the phone has.
val pages = tasks.register<Sync>("pages") {
    into(layout.buildDirectory.dir("pages"))
    into("page") {
        from("../page")
        from("../../desktop/page") {
            include("picker.js", "words.js", "home.css")
            rename("words.js", "desktop-words.js")
            rename("home.css", "desktop-home.css")
        }
        into("web") { from("../../web") { include("css/**", "fonts/*.woff2", "js/**") } }
    }
}

// The key for releases stays on the machine that signs them. Without it, the app gets the usual test key.
val key: String? = System.getenv("ZAKER_KEY_FILE")

android {
    namespace = "io.github.yecreate.zaker"
    compileSdk = 36
    defaultConfig {
        applicationId = "io.github.yecreate.zaker"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "0.7.0"
    }
    signingConfigs {
        if (key != null) create("release") {
            storeFile = file(key)
            storePassword = System.getenv("ZAKER_KEY_PASSWORD")
            keyAlias = "zaker"
            keyPassword = System.getenv("ZAKER_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro")
            signingConfig = signingConfigs.getByName(if (key != null) "release" else "debug")
        }
    }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("pages"))
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    dependenciesInfo { includeInApk = false }
    lint { warningsAsErrors = false }
}

tasks.named("preBuild") { dependsOn(pages) }

dependencies {
    // Only for signing in with Google: the phone's own list of accounts.
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
