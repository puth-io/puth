package feature_test

import (
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"
	puthlaravel "go.puth.io/laravel"

	"app/models"
	"app/tests"
)

func TestAValidFormIsSaved(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).
		Visit("/register").
		Type("name", "Ada").
		Type("email", "ada@example.com").
		Type("age", "30").
		Check("terms").
		Press("Register").
		WaitForText("Registered Ada").
		AssertSeeIn("#members", "Ada (ada@example.com)").
		AssertInputValue("name", "").
		AssertMissing(".error")

	client.AssertDatabaseHas("members", db.Values{"email": "ada@example.com", "age": 30})
}

func TestAnInvalidFormShowsItsErrorsAndKeepsTheInput(t *testing.T) {
	client := tests.New(t)
	browser := puthlaravel.NewBrowser(t, client)

	browser.
		Visit("/register").
		Type("name", "A name that is far too long").
		Type("email", "not an email").
		Type("age", "17").
		Press("Register").
		WaitFor("#error-name").
		AssertSeeIn("#error-name", "20").
		AssertSeeIn("#error-email", "email").
		AssertSeeIn("#error-age", "18").
		AssertVisible("#error-terms").
		AssertInputValue("name", "A name that is far too long").
		AssertInputValue("email", "not an email").
		AssertMissing("#status").
		AssertPathIs("/register")

	client.AssertDatabaseEmpty("members")

	// Fixing the fields one by one removes their errors.
	browser.Type("name", "Ada").Type("age", "18").Check("terms").Press("Register").WaitUntilMissing("#error-name")
	browser.AssertMissing("#error-age").AssertMissing("#error-terms").AssertVisible("#error-email")

	client.AssertDatabaseEmpty("members")
}

func TestAnEmailCanOnlyRegisterOnce(t *testing.T) {
	client := tests.New(t)
	if err := model.Create(client.Context(), &models.Member{Name: "Ada", Email: "ada@example.com", Age: 30}); err != nil {
		t.Fatal(err)
	}

	puthlaravel.NewBrowser(t, client).
		Visit("/register").
		AssertSeeIn("#members", "Ada (ada@example.com)").
		Type("name", "Another Ada").
		Type("email", "ada@example.com").
		Type("age", "40").
		Check("terms").
		Press("Register").
		WaitFor("#error-email").
		AssertMissing("#error-name").
		AssertDontSee("Another Ada")

	client.AssertDatabaseCount("members", 1)
}

func TestAnEmptyFormIsNotSaved(t *testing.T) {
	client := tests.New(t)

	puthlaravel.NewBrowser(t, client).Visit("/register").Press("Register").WaitFor(".error").AssertVisible("#error-name").AssertVisible("#error-email")

	client.AssertDatabaseEmpty("members")
}
