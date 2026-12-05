package feature_test

import (
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/model"
	puthlaravel "go.puth.io/laravel"

	"app/models"
	"app/tests"
)

// The test and the requests of its browser share one database, which is built in memory for the test.

func TestTheBrowserSeesWhatTheTestWrote(t *testing.T) {
	client := tests.New(t)
	if err := model.Create(client.Context(), &models.Note{Body: "Written by the test"}); err != nil {
		t.Fatal(err)
	}

	puthlaravel.NewBrowser(t, client).Visit("/notes").AssertSee("Written by the test")
}

func TestTheTestSeesWhatTheBrowserWrote(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).Visit("/notes").Type("body", "Written in the browser").Press("Add").AssertSee("Written in the browser")

	client.AssertDatabaseHas("notes", db.Values{"body": "Written in the browser"})
}

func TestNoTestSeesTheNotesOfAnother(t *testing.T) {
	client := tests.New(t)

	if notes := puthlaravel.NewBrowser(t, client).Visit("/notes").Text("ul"); notes != "" {
		t.Errorf("the browser sees the notes %q", notes)
	}

	client.AssertDatabaseEmpty("notes")
}

// The session of the browser is a row of that database too.
func TestSessionsAreStoredInTheDatabase(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).Visit("/").Type("name", "Ada").Press("Save").AssertSee("Hello Ada")

	client.AssertDatabaseCount("sessions", 1)
}

// Only the cookies of the browser are sent, not those that a test client kept from earlier responses.
func TestACookieTheBrowserDroppedIsNotSentAgain(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	browser.Visit("/").Visit("/")
	client.AssertDatabaseCount("sessions", 1)

	browser.DeleteCookie(config.From(client.Context()).Session.Cookie).Visit("/")
	client.AssertDatabaseCount("sessions", 2)
}
