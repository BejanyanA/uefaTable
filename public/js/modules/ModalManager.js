import { langMap, currentLang } from './LanguageManager.js';
import { setPasswordEye } from '../utils/helper.js';

function forcePasswordIconReset(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);

  if (input && icon && input.type === 'text') {
    input.type = 'password';
    setPasswordEye(icon, false, langMap[currentLang]);
  }
}


// Login and Sign Up sit in the middle of the screen (owner, 2026-12-05). On a
// phone the keyboard covers the lower part, so while one of them is open it
// covers only the part Safari reports as visible (window.visualViewport) and
// its card stays centred above the keyboard.
let fitted = null;

function fitToVisibleArea() {
  const view = window.visualViewport;
  if (!fitted || !view) return;
  fitted.style.top = `${view.offsetTop}px`;
  fitted.style.height = `${view.height}px`;
}

function stopFitting() {
  if (!fitted) return;
  window.visualViewport.removeEventListener("resize", fitToVisibleArea);
  window.visualViewport.removeEventListener("scroll", fitToVisibleArea);
  fitted.style.top = "";
  fitted.style.height = "";
  fitted = null;
}

function startFitting(modal) {
  stopFitting();
  if (!modal.classList.contains("auth-modal") || !window.visualViewport) return;
  fitted = modal;
  window.visualViewport.addEventListener("resize", fitToVisibleArea);
  window.visualViewport.addEventListener("scroll", fitToVisibleArea);
  fitToVisibleArea();
}

export const ModalManager = {
  open(id) {
    stopFitting();
    document.querySelectorAll(".modal").forEach(modal => {
      modal.style.display = "none";
    });

    const modal = document.getElementById(id);
    if (!modal) return;

    const form = modal.querySelector("form");
    if (form) {
      form.reset();
      form.querySelectorAll(".error").forEach(el => (el.textContent = ""));
    }

    modal.style.display = "flex";
    startFitting(modal);
    document.body.classList.add("modal-open");
  },

  close(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    if (modal === fitted) stopFitting();

    if (id === 'loginModal') {
      // Reset fields specific to the Login Modal
      forcePasswordIconReset("loginPassword", "loginEyeToggle");
      sessionStorage.removeItem("postLoginAction");
      sessionStorage.removeItem("actionForLive");

    } else if (id === 'registerModal') { // Assuming your registration modal ID is 'registrationModal'
      // Reset fields specific to the Registration Modal
      forcePasswordIconReset("regPassword", "regEyeToggle");
      forcePasswordIconReset("regConfirmPassword", "regConfirmEyeToggle");
    }

    // ------------------------------------------

    modal.style.display = "none";

    const form = modal.querySelector("form");
    if (form) {
      form.reset();
      form.querySelectorAll(".error").forEach(el => (el.textContent = ""));
    }


    document.getElementById("actionButtons").style.display = "flex";
    document.getElementById("actionTitle").style.display = "block";
    document.getElementById("openCreateSection").style.display = "none";
    document.getElementById("leagueName").value = "";
    document.getElementById("leagueNameError").textContent = "";
    document.getElementById("createCompetition").style.display = "none";
    document.getElementById("confirmCreateBtn").style.display = "none";
    document.getElementById("count-select").style.display = "none";
    document.getElementById("user-select").style.display = "none";
    document.getElementById("teamCountError").textContent = "";
    document.getElementById("clubList").style.display = "none";
    document.getElementById("clubsError").textContent = "";
    document.getElementById("user-select").innerHTML = "";
    document.getElementById("clubList").innerHTML = "";
    document.getElementById("clubCount").innerHTML = "";
    document.getElementById("clubSearch").style.display = "none";
    document.getElementById("clubSearchLabel").style.display = "none";


    document.body.classList.remove("modal-open");
  },

  togglePassword(inputId, iconElement) {
    const input = document.getElementById(inputId);
    if (!input || !iconElement) return;

    const isPassword = input.type === "password";
    input.type = isPassword ? "text" : "password";
    setPasswordEye(iconElement, isPassword, langMap[currentLang]);
  }
};