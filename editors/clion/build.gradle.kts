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
        bundledPlugins("com.intellij.modules.jcef", "com.intellij.modules.json")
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

// npm run editors puts the built page of Clover Notebook there.
val page = layout.projectDirectory.dir("page")
tasks.withType<PrepareSandboxTask>().configureEach {
    from(page) { into(pluginName.map { "$it/page" }) }
    from("../../LICENSE") { into(pluginName) }
}

// The tests show notebooks in a real window, so they need a screen.
tasks.test {
    systemProperty("java.awt.headless", "false")
    systemProperty("ide.browser.jcef.testMode.enabled", "true")
    systemProperty("ide.browser.jcef.headless.enabled", "true")
    systemProperty("ide.browser.jcef.run-under-superuser.allowed", "true")
}
