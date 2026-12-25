import { useCallback, useEffect, useState } from "react";

import { signInAccount, signOutAccount, signUpAccount, watchAccount } from "./cloud.js";
import { isFirebaseConfigured } from "./firebase.js";
import { friendlyAuthError } from "./validation.js";

/**
 * Firebase Authentication state. Sign-in methods throw Error with a friendly
 * message so the login and admin screens can show it inline.
 */
export function useAccount() {
  const configured = isFirebaseConfigured();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!configured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!configured) return undefined;
    let active = true;
    let unsubscribe = () => {};
    watchAccount((next) => {
      if (!active) return;
      setUser(next);
      setReady(true);
    })
      .then((stop) => {
        if (active) unsubscribe = stop;
        else stop();
      })
      .catch(() => {
        if (!active) return;
        setReady(true);
        setError("The Firebase SDK did not load. Check the web config in frontend/.env.local.");
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [configured]);

  const signIn = useCallback(
    async (email, password) => {
      if (!configured) throw new Error("Sign-in is not configured on this build.");
      try {
        return await signInAccount(email, password);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    [configured],
  );

  const signUp = useCallback(
    async (fields) => {
      if (!configured) throw new Error("Sign-up is not configured on this build.");
      try {
        return await signUpAccount(fields);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    [configured],
  );

  const signOut = useCallback(async () => {
    if (!configured) return;
    try {
      await signOutAccount();
    } catch {
      throw new Error("Sign-out did not finish. Try again.");
    }
  }, [configured]);

  return { configured, user, ready, error, signIn, signUp, signOut };
}
