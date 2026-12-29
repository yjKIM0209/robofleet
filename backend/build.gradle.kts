plugins {
    alias(libs.plugins.spring.boot) apply false
    alias(libs.plugins.spotless)
}

// 코드 스타일: google-java-format(AOSP, 4칸 들여쓰기). CI와 IntelliJ 플러그인이 같은 규칙을 씁니다.
spotless {
    java {
        target("*/src/**/*.java")
        googleJavaFormat().aosp()
        removeUnusedImports()
        trimTrailingWhitespace()
        endWithNewline()
    }
}

// 설계서 4-4: Java 21 LTS (Temurin) 고정. subprojects 블록 안에서는 libs 를 쓸 수 없어 밖에서 읽어 둡니다.
val javaVersion = libs.versions.java.get().toInt()

subprojects {
    apply(plugin = "java")

    extensions.configure<JavaPluginExtension> {
        toolchain {
            languageVersion.set(JavaLanguageVersion.of(javaVersion))
        }
    }

    tasks.withType<JavaCompile>().configureEach {
        options.encoding = "UTF-8"
        options.compilerArgs.add("-parameters")
    }

    tasks.withType<Test>().configureEach {
        useJUnitPlatform()
        // Windows 콘솔에서 한글 테스트 이름이 깨지지 않도록
        systemProperty("file.encoding", "UTF-8")
    }
}
