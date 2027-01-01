package api

import "testing"

func TestEvalThreshold(t *testing.T) {
	if !evalThreshold(90, ">", 85) {
		t.Fatal("expected 90 > 85 to be true")
	}
	if evalThreshold(80, ">", 85) {
		t.Fatal("expected 80 > 85 to be false")
	}
	if !evalThreshold(5, "<=", 5) {
		t.Fatal("expected 5 <= 5 to be true")
	}
}

func TestComputeLineDiff(t *testing.T) {
	diff := computeLineDiff("hostname sw1\ninterface Gi0/1\n", "hostname sw1\ninterface Gi0/2\n")
	added, removed := 0, 0
	for _, d := range diff {
		if d.Type == "added" {
			added++
		} else if d.Type == "removed" {
			removed++
		}
	}
	if added != 1 || removed != 1 {
		t.Fatalf("expected 1 added and 1 removed, got added=%d removed=%d", added, removed)
	}
}

