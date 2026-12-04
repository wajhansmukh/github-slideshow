# kotlinx.serialization: keep generated serializers for core model classes.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class com.kinguard.core.** {
    *** Companion;
}
-keepclasseswithmembers class com.kinguard.core.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.kinguard.core.**$$serializer { *; }

# Components referenced from the manifest are kept by AAPT; receivers/services by name:
-keep class com.kinguard.agent.admin.KinDeviceAdminReceiver
