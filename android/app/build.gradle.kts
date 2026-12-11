plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "ru.ivol.kidtube"
    compileSdk = 34

    defaultConfig {
        applicationId = "ru.ivol.kidtube"
        minSdk = 26
        targetSdk = 34
        // Auto-increment: minutes since 2026-01-01, so every build is newer than the previous one (needed for auto-update)
        val buildMinutes = ((System.currentTimeMillis() / 60000L) - 29_453_760L).toInt()
        versionCode = buildMinutes
        versionName = "1.0.$buildMinutes"
        val kwTokenFile = listOf(
            rootProject.file("../game/.kw-token"),
            rootProject.file("../.kw-token"),
        ).firstOrNull { it.exists() }
        val kwToken = kwTokenFile?.readText()?.trim().orEmpty()
        buildConfigField("String", "KW_TOKEN", "\"${kwToken.replace("\\", "\\\\").replace("\"", "\\\"")}\"")
        val ytKeyFile = rootProject.file("../.youtube-api-key")
        val ytKey = if (ytKeyFile.exists()) ytKeyFile.readText().trim() else ""
        buildConfigField("String", "YOUTUBE_API_KEY", "\"${ytKey.replace("\\", "\\\\").replace("\"", "\\\"")}\"")
    }

    // Release signing: Ivan's single Android key. Read from git-ignored android/key.properties
    // or the local env file; nothing secret is stored in the repo. No key = release build fails.
    val signProps = mutableMapOf<String, String>()
    listOf(
        rootProject.file("key.properties"),
        rootProject.file(System.getProperty("user.home") + "/.config/ivol/signing/ivol-android.env"),
    ).firstOrNull { it.isFile }?.readLines()?.forEach { line ->
        val i = line.indexOf('=')
        if (i > 0 && !line.trimStart().startsWith("#")) {
            signProps[line.substring(0, i).trim().removePrefix("export ")] = line.substring(i + 1).trim().trim('"', '\'')
        }
    }
    val releaseStore = signProps["IVOL_ANDROID_STORE_FILE"]
    if (releaseStore != null) {
        signingConfigs.create("release") {
            storeFile = rootProject.file(releaseStore)
            storePassword = signProps["IVOL_ANDROID_STORE_PASSWORD"]
            keyAlias = signProps["IVOL_ANDROID_KEY_ALIAS"]
            keyPassword = signProps["IVOL_ANDROID_KEY_PASSWORD"]
        }
    }

    buildTypes {
        release {
            // Public build: never bake the owner's YouTube key (parents enter their own in the panel)
            // and lock live game push with a random token nobody knows.
            buildConfigField("String", "YOUTUBE_API_KEY", "\"\"")
            buildConfigField("String", "KW_TOKEN", "\"rel${System.nanoTime()}x${(Math.random() * 1e15).toLong()}\"")
            isMinifyEnabled = false
            // Public APK: signed with the release key only (no silent debug signing).
            // Ivan's own tablet keeps debug builds (device owner app; a signer change needs reinstall).
            // Without android/key.properties (IVOL_ANDROID_* values) the APK stays unsigned.
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("gameAssets"))

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
            // Ktor and kotlinx bring identical metadata files
            excludes += "/META-INF/INDEX.LIST"
            excludes += "/META-INF/io.netty.versions.properties"
            excludes += "/META-INF/*.kotlin_module"
        }
    }
    
    // Sync embedded "Мир Кирилла" games from ../game (public/ + web/) when the folder is present.
    val prepareGameAssets = tasks.register<Sync>("prepareGameAssets") {
        val gamePublic = rootProject.file("../game/public")
        val gameWeb = rootProject.file("../game/web")
        if (gamePublic.isDirectory) {
            from(gamePublic) {
                into("kw/public")
                exclude("index.html", "app.js", "style.css", "manifest.json")
            }
        }
        if (gameWeb.isDirectory) {
            from(gameWeb) {
                into("kw/web")
            }
        }
        into(layout.buildDirectory.dir("gameAssets"))
        exclude("**/.DS_Store")
    }
    
    tasks.named("preBuild") {
        dependsOn(prepareGameAssets)
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.10.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.datastore:datastore-preferences:1.1.1")

    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    implementation("io.coil-kt:coil-compose:2.7.0")
    // QR code for the "set up KidTube" screen (parent panel link)
    implementation("com.google.zxing:core:3.5.3")

    // Built-in web server: parent panel + WebSocket right on the tablet
    val ktor = "2.3.12"
    implementation("io.ktor:ktor-server-core:$ktor")
    implementation("io.ktor:ktor-server-cio:$ktor")
    implementation("io.ktor:ktor-server-websockets:$ktor")
    implementation("io.ktor:ktor-server-content-negotiation:$ktor")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktor")
    implementation("io.ktor:ktor-server-status-pages:$ktor")
}
