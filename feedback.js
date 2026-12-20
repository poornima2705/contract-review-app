(function () {
  var dialog = document.getElementById("feedback-dialog");
  var form = document.getElementById("feedback-form");
  var success = document.getElementById("feedback-success");
  var submitBtn = document.getElementById("feedback-submit");
  var formError = document.getElementById("feedback-error");
  var comment = document.getElementById("feedback-comment");
  var nameInput = document.getElementById("feedback-name");
  var email = document.getElementById("feedback-email");
  var ratingField = form.querySelector("fieldset");

  var submitting = false;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // same rule as the database check

  function setError(id, control, message) {
    var node = document.getElementById(id);
    node.textContent = message;
    node.hidden = !message;
    if (control === ratingField) control.classList.toggle("invalid", !!message);
    else control.setAttribute("aria-invalid", message ? "true" : "false");
  }

  // Returns the first invalid control, or null when the form is valid
  function validate() {
    var rating = form.querySelector('input[name="rating"]:checked');
    var ratingMsg = rating ? "" : "Please choose a rating from 1 to 5.";
    var commentMsg = comment.value.trim() ? "" : "Please enter your feedback.";
    var emailValue = email.value.trim();
    var emailMsg = !emailValue || EMAIL.test(emailValue) ? "" : "Please enter a valid email address.";

    setError("rating-error", ratingField, ratingMsg);
    setError("comment-error", comment, commentMsg);
    setError("email-error", email, emailMsg);

    if (ratingMsg) return form.querySelector('input[name="rating"]');
    if (commentMsg) return comment;
    if (emailMsg) return email;
    return null;
  }

  function setSubmitting(busy) {
    submitting = busy;
    Array.prototype.forEach.call(form.elements, function (el) { el.disabled = busy; });
    submitBtn.textContent = busy ? "Submitting…" : "Submit feedback";
    if (busy) {
      var spinner = document.createElement("span");
      spinner.className = "spinner";
      spinner.setAttribute("aria-hidden", "true");
      submitBtn.prepend(spinner);
    }
  }

  function showForm() {
    form.reset();
    setError("rating-error", ratingField, "");
    setError("comment-error", comment, "");
    setError("email-error", email, "");
    formError.hidden = true;
    success.hidden = true;
    form.hidden = false;
  }

  document.getElementById("feedback-open").addEventListener("click", function () {
    if (!success.hidden) showForm(); // start fresh after a sent response
    dialog.showModal();
  });
  document.getElementById("feedback-close").addEventListener("click", function () { dialog.close(); });
  document.getElementById("feedback-done").addEventListener("click", function () { dialog.close(); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (submitting || !success.hidden) return; // no double or repeat submits

    formError.hidden = true;
    var invalid = validate();
    if (invalid) {
      invalid.focus();
      return;
    }

    var rating = Number(form.querySelector('input[name="rating"]:checked').value);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
    var row = {
      rating: rating,
      feedback: comment.value.trim(),
      name: nameInput.value.trim() || null,
      email: email.value.trim() || null
    };

    setSubmitting(true);
    window.DB.insert("feedback", row)
      .then(function () {
        setSubmitting(false);
        form.hidden = true;
        success.hidden = false;
        if (dialog.open) success.querySelector("h3").focus();
      })
      .catch(function (err) {
        console.warn("Feedback was not saved:", err.message);
        setSubmitting(false);
        formError.textContent = err.name === "AbortError"
          ? "We couldn't confirm that your feedback was saved. It may have gone through, so sending it again could create a duplicate."
          : "Your feedback couldn't be submitted. Your answers are still here, so please try again.";
        formError.hidden = false;
        if (dialog.open) submitBtn.focus({ preventScroll: true });
        dialog.scrollTop = 0;
      });
  });
})();
