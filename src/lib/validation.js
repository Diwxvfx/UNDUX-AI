// Pure validation + auth-error helpers. No Firebase imports so Node tests can run them.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ALLOWED_PASSWORD_CHARS = /^[A-Za-z0-9@]+$/;

export const PASSWORD_RULES = [
  "8 to 12 characters",
  "At least one uppercase letter and one lowercase letter",
  "At least one number",
  "Only letters, numbers and @ — no other symbols",
];

export function validateFirstName(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter your first name.";
  if (text.length > 60) return "First name must be 60 characters or fewer.";
  return "";
}

export function validateLastName(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter your last name.";
  if (text.length > 60) return "Last name must be 60 characters or fewer.";
  return "";
}

export function validateEmail(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter your email address.";
  if (text.length > 254 || !EMAIL_PATTERN.test(text)) return "Enter a valid email address.";
  return "";
}

/**
 * Sign-up password policy: 8-12 characters, upper + lower + number, and `@`
 * is the only symbol allowed. Never applied to sign-in, so older accounts keep working.
 */
export function validatePassword(password) {
  const value = String(password ?? "");
  if (!value) return "Enter a password.";
  if (value.length < 8) return "Password must be at least 8 characters.";
  if (value.length > 12) return "Password must be 12 characters or fewer.";
  if (!/[A-Z]/.test(value)) return "Add at least one uppercase letter.";
  if (!/[a-z]/.test(value)) return "Add at least one lowercase letter.";
  if (!/[0-9]/.test(value)) return "Add at least one number.";
  if (!ALLOWED_PASSWORD_CHARS.test(value)) return "Use only letters, numbers and @. No other symbols.";
  return "";
}

export function validateRetypePassword(password, retype) {
  if (!retype) return "Retype your password.";
  if (password !== retype) return "Passwords do not match.";
  return "";
}

export function validateSignIn({ email = "", password = "" } = {}) {
  const errors = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (!password) errors.password = "Enter your password.";
  return errors;
}

export function validateSignUp({
  firstName = "",
  lastName = "",
  email = "",
  password = "",
  retype = "",
} = {}) {
  const errors = {};
  const firstError = validateFirstName(firstName);
  if (firstError) errors.firstName = firstError;
  const lastError = validateLastName(lastName);
  if (lastError) errors.lastName = lastError;
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  const retypeError = validateRetypePassword(password, retype);
  if (retypeError) errors.retype = retypeError;
  return errors;
}

export function hasErrors(errors) {
  return Object.values(errors || {}).some(Boolean);
}

export function friendlyAuthError(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email or password is incorrect.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/email-already-in-use":
      return "An account already exists for this email. Sign in instead.";
    case "auth/weak-password":
      return "Password does not meet the sign-up rules.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a minute and try again.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/operation-not-allowed":
      return "Email and password sign-in is not enabled for this Firebase project yet.";
    case "auth/unauthorized-domain":
      return "This site address is not listed under Authorized domains in Firebase Auth.";
    case "auth/invalid-api-key":
    case "auth/api-key-not-valid.-please-pass-a-valid-api-key.":
      return "The Firebase web API key is not valid. Check frontend/.env.local.";
    default:
      break;
  }
  const message = String(error?.message || "").trim();
  if (message) return message;
  return "Sign-in did not finish. Try again.";
}
