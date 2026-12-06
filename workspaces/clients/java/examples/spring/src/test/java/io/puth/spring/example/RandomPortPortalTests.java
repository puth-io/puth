package io.puth.spring.example;

import io.puth.spring.PuthTest;
import org.springframework.boot.test.context.SpringBootTest;

/** The requests of the browser are sent to the server that the test started. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@PuthTest
class RandomPortPortalTests extends PortalScenarios {
}
