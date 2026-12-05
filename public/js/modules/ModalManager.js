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
// its card stays centred above the keyboard. Sign Up is taller than that part,
// so the window then scrolls to the field being typed in (owner, 2026-12-05:
// the password fields stayed behind the keyboard).
let fitted = null;
const FIELD_ROOM = 16; // space kept between the field and the window's edge

function fitToVisibleArea() {
  const view = window.visualViewport;
  if (!fitted || !view) return;
  fitted.style.top = `${view.offsetTop}px`;
  fitted.style.height = `${view.height}px`;
  showFocusedField();
}

// Scrolls the window so the focused field and its error line are inside it.
// A password field (the one with the eye) brings the main button into view
// too, so Sign Up can be pressed without scrolling (owner, 2026-12-05). The
// field itself always stays in view, even when the button cannot fit.
function showFocusedField() {
  const field = document.activeElement;
  if (!fitted || !field || field === fitted || !fitted.contains(field)) return;
  const block = field.closest(".input-league-name") || field;
  const error = block.nextElementSibling?.classList.contains("error") ? block.nextElementSibling : null;
  const button = block.querySelector(".toggle-password") ? fitted.querySelector(".auth-submit") : null;
  const top = block.getBoundingClientRect().top;
  const bottom = (button || error || block).getBoundingClientRect().bottom;
  const area = fitted.getBoundingClientRect();
  const current = fitted.scrollTop;
  // The least scroll that shows everything down to `bottom`, so a field
  // higher up (Username after Password) brings the window back down
  // (owner, 2026-12-05); never so far that the field's top leaves the window.
  const wanted = current + bottom - (area.bottom - FIELD_ROOM);
  const limit = current + top - (area.top + FIELD_ROOM);
  const next = Math.max(0, Math.min(wanted, limit));
  if (Math.abs(next - current) > 1) fitted.scrollTop = next;
}

// The dimmed, blurred page behind Login and Sign Up. A layer of its own on
// the page, not part of the window: while the keyboard is up the window is
// only as tall as the part above it, and Safari cuts off anything inside it
// at its edge, even a fixed layer; Safari's keyboard is see-through, so the
// page then showed sharp behind it (owner, 2026-12-05).
let backdrop = null;

function showBackdrop(show) {
  if (show && !backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "auth-backdrop";
    document.body.append(backdrop);
  }
  if (backdrop) backdrop.hidden = !show;
}

function stopFitting() {
  if (!fitted) return;
  window.visualViewport.removeEventListener("resize", fitToVisibleArea);
  window.visualViewport.removeEventListener("scroll", fitToVisibleArea);
  fitted.removeEventListener("focusin", showFocusedField);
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
  fitted.addEventListener("focusin", showFocusedField);
  fitToVisibleArea();
}

export const ModalManager = {
  open(id) {
    stopFitting();
    showBackdrop(false);
    document.querySelectorAll(".modal").forEach(modal => {
      modal.style.display = "none";
    });

    const modal = document.getElementById(id);
    if (!modal) return;
    showBackdrop(modal.classList.contains("auth-modal"));

    const form = modal.querySelector("form");
    if (form) {
      form.reset();
      form.querySelectorAll(".error").forEach(el => (el.textContent = ""));
    }

    modal.style.display = "flex";
    modal.scrollTop = 0; // a window opened again starts at its top
    startFitting(modal);
    document.body.classList.add("modal-open");
  },

  close(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    if (modal === fitted) stopFitting();
    if (modal.classList.contains("auth-modal")) showBackdrop(false);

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