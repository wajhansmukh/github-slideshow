pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "kinguard-android"

include(":core")
include(":app")

// NOTE: building from this root requires the Android Gradle Plugin (Google Maven) and an
// Android SDK. For SDK-less environments (CI linters, backend devs) build the pure-JVM
// policy core on its own:  cd core && gradle test   (core/settings.gradle.kts).
