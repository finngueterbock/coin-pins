plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val coinDebug = (findProperty("coinDebug") as String?)?.toBoolean() ?: true

// Signing details are passed in as Gradle properties, never kept in the repo.
// Without them the release build falls back to debug signing.
val storeFilePath = findProperty("coinStoreFile") as String?

// Releases take their version from the git tag: v1.2.3 becomes 1.2.3 (code 10203).
val coinVersion = (findProperty("coinVersion") as String?) ?: "0.0.1"
val (major, minor, patch) = coinVersion.split(".").map { it.toInt() }

android {
    namespace = "org.coinmanmafia.coinpins"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.coinmanmafia.coinpins"
        minSdk = 29 // saving to the gallery without a storage permission needs Android 10+
        targetSdk = 35
        versionCode = major * 10000 + minor * 100 + patch
        versionName = coinVersion
        buildConfigField("boolean", "COIN_DEBUG", coinDebug.toString())
    }

    signingConfigs {
        if (storeFilePath != null) {
            create("coin") {
                storeFile = file(storeFilePath)
                storePassword = findProperty("coinStorePassword") as String
                keyAlias = findProperty("coinKeyAlias") as String
                keyPassword = findProperty("coinKeyPassword") as String
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (storeFilePath != null) {
                signingConfigs.getByName("coin")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
}
