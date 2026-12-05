package puth

import "testing"

func TestTheGroupOfATestIsItsPackage(t *testing.T) {
	if group := group(t); group != "go.puth.io" {
		t.Errorf("the group is %q", group)
	}
	t.Run("also in a subtest", func(t *testing.T) {
		if group := group(t); group != "go.puth.io" {
			t.Errorf("the group is %q", group)
		}
	})
}

// A test that panicked has to be marked as failed on the instance, see panicking.
func TestAPanicIsSeenFromTheCallsItDefers(t *testing.T) {
	var during bool
	func() {
		defer func() { _ = recover() }()
		defer func() {
			// Not called by the deferred function directly, as a cleanup of a test is not.
			func() { during = panicking() }()
		}()
		panic("the test panicked")
	}()

	if !during {
		t.Error("the panic was not seen while it unwound")
	}
	if panicking() {
		t.Error("a panic was seen after it was recovered")
	}
}
