package io.puth.spring.example;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ShimCoverageTests {
    private static final Pattern METHOD = Pattern.compile("(?m)^ +public \\S+ (\\w+)\\(");

    // Maven runs the tests in the directory of the example.
    private static final Path BROWSER = Path.of("../../client/src/main/java/io/puth/client/remote/Browser.java");
    private static final Path TESTS = Path.of("src/test/java/io/puth/spring/example");

    /** Every method of the browser is called by a test of this directory. */
    @Test
    void every_browser_method_is_called() throws IOException {
        Set<String> methods = new TreeSet<>();
        Matcher matcher = METHOD.matcher(Files.readString(BROWSER));
        while (matcher.find()) {
            methods.add(matcher.group(1));
        }
        assertTrue(methods.size() >= 150, () -> "only " + methods.size() + " methods were found");

        // A chain starts its lines with the dot, so the name of a method can follow the whitespace before it.
        StringBuilder calls = new StringBuilder();
        try (Stream<Path> files = Files.list(TESTS)) {
            for (Path file : files.filter(file -> file.toString().endsWith(".java")).collect(Collectors.toList())) {
                calls.append(Files.readString(file).replaceAll("\\s+", ""));
            }
        }

        List<String> uncalled = methods.stream()
                .filter(method -> calls.indexOf("." + method + "(") < 0)
                .collect(Collectors.toList());
        assertEquals(List.of(), uncalled, "no test calls these methods");
    }
}
