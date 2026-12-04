// Root build (Android Studio entry point). Versions declared once, applied in modules.
plugins {
    id("com.android.application") version "8.7.3" apply false
    kotlin("android") version "2.1.20" apply false
    kotlin("jvm") version "2.1.20" apply false
    kotlin("plugin.serialization") version "2.1.20" apply false
    id("com.google.gms.google-services") version "4.4.2" apply false
}
