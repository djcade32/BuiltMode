import { initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import {
  connectAuthEmulator,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js";

// The same public settings the app uses in lib/firebase.ts.
const app = initializeApp({
  apiKey: "AIzaSyCQ8jRXtG4oiI8xPxTiX7yirskttvyEScM",
  authDomain: "builtmode-90430.firebaseapp.com",
  projectId: "builtmode-90430",
  appId: "1:181901947527:web:5b8304145e20d0e74a7e22",
});

// Kept in memory only, so every connection needs a fresh sign-in.
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const functions = getFunctions(app);

if (location.hostname === "localhost") {
  connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
  connectFunctionsEmulator(functions, "localhost", 5001);
}

const completeAiConnection = httpsCallable(functions, "completeAiConnection");
const externalAuthId = new URLSearchParams(location.search).get("external_auth_id");

const form = document.getElementById("login-form");
const submitButton = document.getElementById("submit");
const errorText = document.getElementById("error");
const readTrainingBox = document.getElementById("can-read-training");
const editTemplatesBox = document.getElementById("can-edit-templates");

function getErrorMessage(error) {
  switch (error.code) {
    case "auth/invalid-credential":
    case "auth/invalid-email":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "That email or password is incorrect.";
    case "auth/user-disabled":
      return "This account is disabled.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "Check your internet connection and try again.";
    // completeAiConnection writes these messages for the user.
    case "functions/failed-precondition":
    case "functions/invalid-argument":
    case "functions/not-found":
      return error.message;
    default:
      return "Something went wrong. Try again.";
  }
}

async function handleSubmit(event) {
  event.preventDefault();
  submitButton.disabled = true;
  errorText.textContent = "";

  try {
    await signInWithEmailAndPassword(auth, form.email.value.trim(), form.password.value);
    const { data } = await completeAiConnection({
      externalAuthId,
      canReadTraining: readTrainingBox.checked,
      canEditTemplates: editTemplatesBox.checked,
    });
    // This link grants access to the account, so never show or log it.
    location.replace(data.redirectUrl);
  } catch (error) {
    errorText.textContent = getErrorMessage(error);
    submitButton.disabled = false;
  }
}

// An assistant has to read a template before it can edit it, so the two boxes follow each other.
editTemplatesBox.addEventListener("change", () => {
  if (editTemplatesBox.checked) readTrainingBox.checked = true;
});
readTrainingBox.addEventListener("change", () => {
  if (!readTrainingBox.checked) editTemplatesBox.checked = false;
});

if (externalAuthId) {
  form.addEventListener("submit", handleSubmit);
  submitButton.disabled = false;
} else {
  errorText.textContent = "This link is incomplete. Start again from your AI assistant.";
}
