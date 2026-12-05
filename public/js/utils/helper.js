export function setError(id, message) {
  const el = document.getElementById(id);
  if (el) el.textContent = message;
}

export function clearErrors(ids = []) {
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  });
}

// Loader
export function showLoader() {
  document.getElementById("loader").style.display = "block";
  document.getElementById("overlay").style.display = "block";
}

export function hideLoader() {
  document.getElementById("loader").style.display = "none";
  document.getElementById("overlay").style.display = "none";
}
// The eye beside a password field (sign-in, sign-up, profile): its picture
// and its label follow whether the password shows. One place for all three
// forms (shared-components rule). `t`: the texts of the current language.
export function setPasswordEye(icon, shown, t) {
  if (!icon) return;
  icon.src = shown ? "assets/icons/eye.png" : "assets/icons/eye-off.png";
  icon.alt = shown ? (t?.hidePassword || "Hide password") : (t?.showPassword || "Show password");
}
