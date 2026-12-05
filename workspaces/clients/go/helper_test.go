package puth_test

import (
	"fmt"
	"runtime"
	"strings"
	"sync"
	"testing"
)

// A test whose failures are kept instead of failing the test that looks at them. Fatal ends the function that
// runs in fails, as it ends a test.
type failing struct {
	testing.TB

	mu     sync.Mutex
	fatal  string
	errors []string
}

type stopped struct{}

func (f *failing) Fatal(args ...any) {
	f.mu.Lock()
	f.fatal = fmt.Sprint(args...)
	f.mu.Unlock()
	panic(stopped{})
}

func (f *failing) Fatalf(format string, args ...any) {
	f.Fatal(fmt.Sprintf(format, args...))
}

func (f *failing) Errorf(format string, args ...any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.errors = append(f.errors, fmt.Sprintf(format, args...))
}

func (f *failing) reported() []string {
	f.mu.Lock()
	defer f.mu.Unlock()

	return append([]string(nil), f.errors...)
}

// Runs what is expected to end with Fatal, and returns the message.
func fails(t *testing.T, run func(t testing.TB)) string {
	t.Helper()

	failing := &failing{TB: t}
	func() {
		defer func() {
			if recovered := recover(); recovered != nil {
				if _, ok := recovered.(stopped); !ok {
					panic(recovered)
				}
			}
		}()
		run(failing)
		t.Fatal("the test went on, but it should have been ended with Fatal")
	}()

	return failing.fatal
}

func goroutine() string {
	buffer := make([]byte, 64)

	return strings.Fields(string(buffer[:runtime.Stack(buffer, false)]))[1]
}
