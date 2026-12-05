package feature_test

import (
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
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
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/dashboard").AssertDontSee("Dashboard")
	browser.ActingAs(ada).Refresh().AssertSee("Dashboard of Ada")
}

func TestEveryBrowserHasItsOwnUser(t *testing.T) {
	client := tests.New(t)
	first, second, guest := puthlaravel.NewBrowser(t, client), puthlaravel.NewBrowser(t, client), puthlaravel.NewBrowser(t, client)

	first.ActingAs(user(t, client, "Ada")).Visit("/dashboard").AssertSee("Dashboard of Ada")
	second.ActingAs(user(t, client, "Grace")).Visit("/dashboard").AssertSee("Dashboard of Grace")
	guest.Visit("/dashboard").AssertDontSee("Dashboard")
	first.Refresh().AssertSee("Dashboard of Ada")
}

func TestABrowserChangesItsUserAndBecomesAGuestAgain(t *testing.T) {
	client := tests.New(t)
	ada, grace := user(t, client, "Ada"), user(t, client, "Grace")
	browser := puthlaravel.NewBrowser(t, client)

	browser.ActingAs(ada).Visit("/dashboard").AssertSee("Dashboard of Ada")
	browser.ActingAs(grace).Refresh().AssertSee("Dashboard of Grace")
	browser.Guest().Refresh().AssertDontSee("Dashboard")
}

// The user is not one of the session, so the logout of the application does not end it.
func TestALogoutDoesNotEndWhatTheTestSet(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	browser.ActingAs(user(t, client, "Ada")).Visit("/dashboard").Press("Log out").AssertSee("Dashboard of Ada")
}

// A browser starts as a guest, whatever the client it was started with was given.
func TestABrowserDoesNotTakeTheUserOfItsClient(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client.ActingAs(user(t, client, "Ada"))).Visit("/dashboard").AssertDontSee("Dashboard")
}

// A browser that is answered by a client of the test has what the test set on that client.
func TestABrowserIsAnsweredByAClientOfTheTest(t *testing.T) {
	client := tests.New(t)
	ada := user(t, client, "Ada")
	browser := puthlaravel.NewBrowser(t, client)

	browser.As(client.NewBrowser().ActingAs(ada)).Visit("/dashboard").AssertSee("Dashboard of Ada")
	browser.Guest().Refresh().AssertDontSee("Dashboard")
}
