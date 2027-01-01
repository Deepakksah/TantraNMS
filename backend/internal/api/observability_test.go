package api

import "testing"

func TestPromEscapeLabel(t *testing.T) {
	got := promEscapeLabel("a\"b\\c\nd")
	want := `a\"b\\c\nd`
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestIsNewerTag(t *testing.T) {
	if !isNewerTag("v2.2.0", "v2.1.0") {
		t.Fatal("expected v2.2.0 to be newer than v2.1.0")
	}
	if isNewerTag("v2.1.0", "v2.1.0") {
		t.Fatal("expected same version not to be newer")
	}
	if isNewerTag("", "v2.1.0") {
		t.Fatal("expected empty tag not to be newer")
	}
}

