package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DECISIONS-3112-CONTRACT 8.3: every switch over the vertical has a TOUR case. Scans the main sources of this service:
 * every switch that names a BUS case must name TOUR within the same switch (a default branch alone does not count).
 * A deliberate exception is marked with the comment "no TOUR case: ..." inside the switch.
 */
class TourVerticalCoverageTest {

    private static final Pattern BUS_CASE = Pattern.compile("case\\s+(OrderItemVertical\\.)?BUS\\b|case\\s+[A-Z_, ]*\\bBUS\\b\\s*(->|:|,)");

    @Test
    void everySwitchWithABusCaseHasATourCase() throws IOException {
        List<String> missing = new ArrayList<>();
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            for (Path f : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                List<String> lines = Files.readAllLines(f);
                for (int i = 0; i < lines.size(); i++) {
                    if (!BUS_CASE.matcher(lines.get(i)).find()) continue;
                    int start = i;
                    while (start > 0 && !lines.get(start).contains("switch")) start--;
                    int depth = 0;
                    boolean opened = false;
                    StringBuilder block = new StringBuilder();
                    for (int j = start; j < lines.size(); j++) {
                        String l = lines.get(j);
                        block.append(l).append('\n');
                        for (char c : l.toCharArray()) {
                            if (c == '{') { depth++; opened = true; }
                            if (c == '}') depth--;
                        }
                        if (opened && depth <= 0) break;
                    }
                    String b = block.toString();
                    if (!b.contains("TOUR") && !b.contains("no TOUR case:")) {
                        missing.add(f + ":" + (i + 1));
                    }
                }
            }
        }
        assertThat(missing).as("switches over the vertical without a TOUR case").isEmpty();
    }
}
