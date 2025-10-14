const token = location.pathname.split("/").pop();
const card = document.querySelector("#survey");
const form = document.querySelector("#survey-form");

function thank(message) {
  card.innerHTML = `<span class="brand-mark">O</span><h1>Thank you</h1><p class="muted">${message}</p>`;
}

async function loadSurvey() {
  const response = await fetch(`/api/surveys/${token}`);
  if (!response.ok) {
    thank("This survey link is no longer valid.");
    return;
  }
  const survey = await response.json();
  if (survey.score) {
    thank("You have already answered this survey.");
    return;
  }
  document.querySelector("#survey-title").textContent = `${survey.firstName}, how did we do?`;
  document.querySelector("#survey-subject").textContent = `About your request “${survey.subject}”`;
  const preselected = new URLSearchParams(location.search).get("score");
  form.querySelector(`input[value="${preselected}"]`)?.click();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const answer = Object.fromEntries(new FormData(form));
  const response = await fetch(`/api/surveys/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(answer),
  });
  thank(
    response.ok
      ? Number(answer.score) <= 2
        ? "We are sorry we let you down. A team lead has been notified and will get back to you personally."
        : "Your feedback helps us improve Oakline support."
      : "Something went wrong, please try again later.",
  );
});

loadSurvey();
