package com.robofleet.api;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ApiApplicationTests {

    @Test
    void 애플리케이션_컨텍스트가_뜬다() {}
}
