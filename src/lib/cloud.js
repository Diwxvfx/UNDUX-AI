// Firebase email/password authentication plus the authenticated API calls that
// back the server-side profile, history and uploads. Every request carries the
// short-lived Firebase ID token; passwords are handled only by Firebase Auth.
import { apiRequest } from "./api.js";
import { getFirebase } from "./firebase.js";

function accountFrom(user) {
  return user ? { uid: user.uid, email: user.email || "", name: user.displayName || "" } : null;
}

export async function watchAccount(onUser) {
  const fb = await getFirebase();
  if (!fb) return () => {};
  return fb.authModule.onAuthStateChanged(fb.auth, (user) => onUser(accountFrom(user)));
}

export async function getAuthToken(forceRefresh = false) {
  const fb = await getFirebase();
  const user = fb?.auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function signUpAccount({ firstName, lastName, email, password }) {
  const fb = await getFirebase();
  if (!fb) throw new Error("Sign-in is not configured. Add the Firebase web config to frontend/.env.local.");
  const { auth, authModule } = fb;
  const cleanFirst = String(firstName || "").trim();
  const cleanLast = String(lastName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const credential = await authModule.createUserWithEmailAndPassword(auth, cleanEmail, password);
  const displayName = `${cleanFirst} ${cleanLast}`.trim();
  try {
    await authModule.updateProfile(credential.user, { displayName });
  } catch {
    /* the profile endpoint also falls back to the email local part */
  }
  try {
    const token = await credential.user.getIdToken();
    await apiRequest("/api/me/profile", {
      method: "PUT",
      token,
      body: { firstName: cleanFirst, lastName: cleanLast },
    });
  } catch {
    /* the server creates the profile from the display name on the first read */
  }
  return credential.user;
}

export async function signInAccount(email, password) {
  const fb = await getFirebase();
  if (!fb) throw new Error("Sign-in is not configured. Add the Firebase web config to frontend/.env.local.");
  const { auth, authModule } = fb;
  const credential = await authModule.signInWithEmailAndPassword(auth, String(email || "").trim().toLowerCase(), password);
  return credential.user;
}

export async function signOutAccount() {
  const fb = await getFirebase();
  if (fb) await fb.authModule.signOut(fb.auth);
}

// ------------------------------------------------------------------ account API
export async function fetchProfile() {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  return apiRequest("/api/me/profile", { token });
}

export async function fetchThreads() {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  const data = await apiRequest("/api/threads", { token });
  return Array.isArray(data?.threads) ? data.threads : [];
}

export async function saveThread(thread) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to save this run.");
  return apiRequest(`/api/threads/${encodeURIComponent(thread.id)}`, { method: "PUT", token, body: thread });
}

export async function deleteThread(threadId) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to delete saved runs.");
  return apiRequest(`/api/threads/${encodeURIComponent(threadId)}`, { method: "DELETE", token });
}

export async function clearThreads() {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to clear saved runs.");
  return apiRequest("/api/threads", { method: "DELETE", token });
}

export async function uploadImage({ filename, dataUrl }) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to attach images.");
  return apiRequest("/api/uploads", { method: "POST", token, body: { filename, data_url: dataUrl } });
}

// Provider setup. The API key is sent only to test and save; it is never read back.
export async function fetchSetup() {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  return apiRequest("/api/setup", { token });
}

export async function testSetup({ baseUrl, apiKey }) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to test your provider.");
  return apiRequest("/api/setup/test", {
    method: "POST",
    token,
    body: { base_url: baseUrl, api_key: apiKey },
  });
}

/** Test a saved key without the browser ever seeing its ciphertext. */
export async function testSavedSetupKey(keyId) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to test your provider.");
  return apiRequest("/api/setup/test", {
    method: "POST",
    token,
    body: { key_id: keyId },
  });
}

/** Save the full provider list. Keys are only sent when new or changed. */
export async function saveSetupProviders(providers) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to save your providers.");
  return apiRequest("/api/setup", {
    method: "PUT",
    token,
    body: { providers },
  });
}

/** Save model selections for existing providers without touching their keys. */
export async function saveSetupSelections(selections) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to save your selection.");
  return apiRequest("/api/setup/selection", {
    method: "PUT",
    token,
    body: { providers: selections },
  });
}

/**
 * Legacy single-provider save, for backends that predate multiple provider keys.
 * The current backend accepts this shape as well, so it is a safe fallback when
 * exactly one provider is being saved.
 */
export async function saveSetupLegacy(payload) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to save your provider.");
  return apiRequest("/api/setup", {
    method: "PUT",
    token,
    body: payload,
  });
}

export async function fetchAdminOverview() {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  return apiRequest("/api/admin/overview", { token });
}

export async function fetchAdminChat(threadId) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  return apiRequest(`/api/admin/chats/${encodeURIComponent(threadId)}`, { token });
}

export async function fetchAdminUserThreads(uid) {
  const token = await getAuthToken();
  if (!token) throw new Error("Sign in again to continue.");
  return apiRequest(`/api/admin/users/${encodeURIComponent(uid)}/threads`, { token });
}
