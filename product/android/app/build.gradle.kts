import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    kotlin("android")
    kotlin("plugin.serialization")
}

// FCM needs google-services.json (from the Firebase console, not committed). Without it the gms
// flavor still builds; FCM simply stays inactive and the WebSocket remains the only channel.
if (file("google-services.json").exists() || file("src/gms/google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

android {
    namespace = "com.kinguard.agent"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.kinguard.agent"
        minSdk = 28 // Android 9 / Fire OS 7+ (Fire tablets 2019 and newer)
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"

        val apiBase = (project.findProperty("kinguard.apiBaseUrl") as String?) ?: "https://api.kinguard.example"
        buildConfigField("String", "API_BASE_URL", "\"$apiBase\"")
        buildConfigField("String", "WS_BASE_URL", "\"${apiBase.replaceFirst("http", "ws")}\"")
    }

    flavorDimensions += "store"
    productFlavors {
        create("gms") {
            dimension = "store"
            buildConfigField("String", "PLATFORM", "\"android\"")
            buildConfigField("boolean", "HAS_GMS", "true")
        }
        create("fire") {
            dimension = "store"
            // Same package on both stores is allowed; keep separate signing keys per store.
            buildConfigField("String", "PLATFORM", "\"fire\"")
            buildConfigField("boolean", "HAS_GMS", "false")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        debug {
            // Same package id as release so the adb / Device Owner commands in the README are identical.
            // src/debug/AndroidManifest.xml marks debug builds testOnly, so `adb shell dpm
            // remove-active-admin` can remove Device Owner during development.
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }

    // Generated website-category pack (see :app:buildCategories). Stored uncompressed.
    sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/categories"))
    androidResources { noCompress += "kgcb" }
}

/**
 * Downloads the UT1 blacklists (CC BY-SA 4.0, Université Toulouse Capitole) and packs them into
 * build/generated/categories/categories.kgcb (Bloom filters read by core BloomCategoryLookup).
 *   ./gradlew :app:buildCategories                                   # official UT1 host
 *   ./gradlew :app:buildCategories -Pkinguard.categoriesSource=mirror # GitHub mirror
 * Add -Pkinguard.categories=true to any build to run it automatically before packaging.
 */
val buildCategories by tasks.registering(Exec::class) {
    group = "kinguard"
    description = "Download UT1 category lists and pack them into the categories.kgcb asset"
    val out = layout.buildDirectory.file("generated/categories/categories.kgcb").get().asFile
    outputs.file(out)
    commandLine(
        "python3", rootProject.file("tools/build_categories.py").absolutePath,
        "--out", out.absolutePath,
        "--source", (findProperty("kinguard.categoriesSource") as String?) ?: "ut1",
    )
}
if (findProperty("kinguard.categories") == "true") {
    tasks.named("preBuild") { dependsOn(buildCategories) }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation(project(":core"))

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-service:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Google Play Services only in the gms flavor; Fire OS has none.
    "gmsImplementation"("com.google.android.gms:play-services-location:21.3.0")
    "gmsImplementation"(platform("com.google.firebase:firebase-bom:33.7.0"))
    "gmsImplementation"("com.google.firebase:firebase-messaging")

    testImplementation(kotlin("test"))
}
