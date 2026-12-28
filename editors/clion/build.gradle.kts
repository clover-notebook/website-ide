import org.gradle.api.tasks.testing.logging.TestExceptionFormat
import org.jetbrains.intellij.platform.gradle.IntelliJPlatformType
import org.jetbrains.intellij.platform.gradle.TestFrameworkType
import org.jetbrains.intellij.platform.gradle.tasks.PrepareSandboxTask

plugins {
    java
    id("org.jetbrains.intellij.platform") version "2.20.1"
}

group = "net.clover-notebook"
version = "0.1.0"

repositories {
    // Looking there for each part of CLion makes Maven Central refuse all of them.
    mavenCentral { content { excludeGroupByRegex("bundled.*|localIde") } }
    intellijPlatform { defaultRepositories() }
}

// An installed CLion saves a download of 2 GB: -PclionPath=/path/to/clion
val installed = providers.gradleProperty("clionPath")

dependencies {
    intellijPlatform {
        if (installed.isPresent) local(installed) else clion("2026.3")
        bundledPlugins("com.intellij.modules.json", "com.intellij.clion", "com.intellij.nativeDebug", "org.jetbrains.plugins.clion.radler", "org.intellij.plugins.markdown")
        testFramework(TestFrameworkType.Platform)
        pluginVerifier()
    }
    testImplementation("junit:junit:4.13.2")
}

java { toolchain { languageVersion = JavaLanguageVersion.of(25) } }

intellijPlatform {
    instrumentCode = false
    buildSearchableOptions = false
    pluginConfiguration {
        // Older versions were not tried with success yet.
        ideaVersion {
            sinceBuild = "263"
            untilBuild = provider { null }
        }
    }
    // What the Marketplace checks too.
    pluginVerification {
        ides {
            if (installed.isPresent) local(installed)
            else create(IntelliJPlatformType.CLion, "2026.3")
        }
    }
}

// npm run editors puts what a compiler needs of ours there.
val own = layout.projectDirectory.dir("own")
tasks.withType<PrepareSandboxTask>().configureEach {
    from(own) { into(pluginName.map { "$it/own" }) }
    from("../../LICENSE") { into(pluginName) }
}

// The tests show notebooks in a real window, so they need a screen.
tasks.test {
    systemProperty("java.awt.headless", "false")
    // GitHub only shows what is in the log.
    testLogging { exceptionFormat = TestExceptionFormat.FULL }
    // Keeps pictures of the window in a folder: -Ppictures=/tmp/pictures
    providers.gradleProperty("pictures").orNull?.let {
        systemProperty("clover.pictures", it)
        systemProperty("ide.experimental.ui", "true")
        systemProperty("sun.java2d.uiScale", "2")
    }
}
