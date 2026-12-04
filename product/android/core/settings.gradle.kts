// Lets the pure-JVM core build standalone (no Android SDK / Google Maven needed):
//   cd product/android/core && gradle test
// When built from product/android (Android Studio) this file is ignored and the root
// settings.gradle.kts / build.gradle.kts supply plugin versions.
pluginManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
    plugins {
        kotlin("jvm") version "2.1.20"
        kotlin("plugin.serialization") version "2.1.20"
    }
}

dependencyResolutionManagement {
    repositories { mavenCentral() }
}

rootProject.name = "core"
