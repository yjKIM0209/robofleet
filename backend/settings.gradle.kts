rootProject.name = "robofleet-backend"

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        mavenCentral()
    }
}

// sim-core: 순수 Java 시뮬레이터 (Spring 의존 없음)
// api:      Spring Boot (REST, WebSocket, JPA, Security)
include("sim-core", "api")
