package io.puth.spring.example.controller;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

// The pages that the tests of the browser methods run against. They are in resources/shim, and the same as those
// of the examples of the other clients.
@RestController
public class ShimController {
    private final Resource vue;

    public ShimController() throws IOException {
        // The WebJar has its version in the path. It is the development build, because the production build does
        // not leave the component on its element, where the Vue assertions of Puth read its state.
        Resource[] found = new PathMatchingResourcePatternResolver()
                .getResources("classpath*:/META-INF/resources/webjars/vue/*/dist/vue.global.js");
        if (found.length != 1) {
            throw new IllegalStateException("Expected one build of Vue on the classpath, but found " + found.length + ".");
        }
        vue = found[0];
    }

    // The frame is what the iframe of the elements page shows, and what its link opens in a second page.
    @GetMapping(value = "/shim/{page:elements|forms|mouse|waiting|dialogs|frame}", produces = MediaType.TEXT_HTML_VALUE)
    public Resource page(@PathVariable("page") String page) {
        return new ClassPathResource("shim/" + page + ".html");
    }

    @GetMapping(value = "/vendor/vue.js", produces = "text/javascript")
    public Resource vue() {
        return vue;
    }
}
