package io.puth.spring.example;

import io.puth.spring.PuthTest;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

/** The requests of the browser are answered by MockMvc, so no server runs. */
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest
class MockMvcPortalTests extends PortalScenarios {
}
