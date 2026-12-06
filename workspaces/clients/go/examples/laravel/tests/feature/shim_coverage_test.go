package feature_test

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var method = regexp.MustCompile(`(?m)^func \(b \*Browser\) ([A-Z]\w*)\(`)

// Every method of the browser is called by a test of this directory.
func TestEveryBrowserMethodIsCalled(t *testing.T) {
	read := func(path string) string {
		source, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}

		return string(source)
	}

	client := filepath.Join("..", "..", "..", "..")
	// The methods that are written by hand follow this comment.
	_, written, found := strings.Cut(read(filepath.Join(client, "browser.go")), "// The methods below need more than a call")
	if !found {
		t.Fatal("the comment above the methods of browser.go is gone")
	}
	methods := method.FindAllStringSubmatch(read(filepath.Join(client, "browser_generated.go"))+written, -1)
	if len(methods) < 200 {
		t.Fatalf("only %d methods were found", len(methods))
	}

	files, err := filepath.Glob("*_test.go")
	if err != nil {
		t.Fatal(err)
	}
	// A chain ends its lines with the dot, so the name of a method can follow it on the next line.
	var calls strings.Builder
	for _, file := range files {
		calls.WriteString(strings.Join(strings.Fields(read(file)), ""))
	}

	var uncalled []string
	for _, method := range methods {
		if !strings.Contains(calls.String(), "."+method[1]+"(") {
			uncalled = append(uncalled, method[1])
		}
	}
	if len(uncalled) > 0 {
		t.Errorf("no test calls %v", uncalled)
	}
}
