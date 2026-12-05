package feature_test

import (
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	puth "go.puth.io"
	puthlaravel "go.puth.io/laravel"

	"app/models"
	"app/tests"
)

func user(t *testing.T, client *laraveltest.Client, name string) *models.User {
	t.Helper()

	user := &models.User{Name: name, Email: strings.ToLower(name) + "@example.com", Password: "password"}
	if err := model.Create(client.Context(), user); err != nil {
		t.Fatal(err)
	}

	return user
}

func TestABrowserActsAsAUser(t *testing.T) {
	client := tests.New(t)
	ada := user(t, client, "Ada")

	puth.NewBrowser(t).Visit("/dashboard").AssertDontSee("Dashboard")
	puth.NewBrowser(t, puthlaravel.ActingAs(client, ada)).Visit("/dashboard").AssertSee("Dashboard of Ada")
}

func TestEveryBrowserHasItsOwnUser(t *testing.T) {
	client := tests.New(t)
	first := puth.NewBrowser(t, puthlaravel.ActingAs(client, user(t, client, "Ada")))
	second := puth.NewBrowser(t, puthlaravel.ActingAs(client, user(t, client, "Grace")))
	guest := puth.NewBrowser(t)

	first.Visit("/dashboard").AssertSee("Dashboard of Ada")
	second.Visit("/dashboard").AssertSee("Dashboard of Grace")
	guest.Visit("/dashboard").AssertDontSee("Dashboard")
	first.Refresh().AssertSee("Dashboard of Ada")
}

// The user is not one of the session, so the logout of the application does not end it.
func TestALogoutDoesNotEndWhatTheTestSet(t *testing.T) {
	client := tests.New(t)
	browser := puth.NewBrowser(t, puthlaravel.ActingAs(client, user(t, client, "Ada")))

	browser.Visit("/dashboard").Press("Log out").AssertSee("Dashboard of Ada")
}

// A browser that is answered by a client of the test has what the test set on that client.
func TestABrowserIsAnsweredByAClientOfTheTest(t *testing.T) {
	client := tests.New(t)
	ada := user(t, client, "Ada")

	browser := puth.NewBrowser(t, puthlaravel.As(client.NewBrowser().ActingAs(ada)))

	browser.Visit("/dashboard").AssertSee("Dashboard of Ada")
}
