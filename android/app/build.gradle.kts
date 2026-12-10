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

    buildTypes {
        release {
            isMinifyEnabled = false
            // Signed with the debug key: the app is installed only on our own tablet
            // and is not published to the Play Store
            signingConfig = signingConfigs.getByName("debug")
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

    // Built-in web server: parent panel + WebSocket right on the tablet
    val ktor = "2.3.12"
    implementation("io.ktor:ktor-server-core:$ktor")
    implementation("io.ktor:ktor-server-cio:$ktor")
    implementation("io.ktor:ktor-server-websockets:$ktor")
    implementation("io.ktor:ktor-server-content-negotiation:$ktor")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktor")
    implementation("io.ktor:ktor-server-status-pages:$ktor")
}
