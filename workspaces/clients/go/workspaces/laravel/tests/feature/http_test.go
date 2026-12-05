package feature_test

import (
	"net/url"
	"testing"

	"app/tests"
)

func TestTheHomePageRenders(t *testing.T) {
	tests.New(t).Get("/").AssertOK().AssertSee("Laravel Go")
}

func TestASavedNameIsFlashed(t *testing.T) {
	client := tests.New(t)

	client.Post("/name", url.Values{"name": {"Ada"}}).AssertOK().AssertSee("Hello Ada")
}
