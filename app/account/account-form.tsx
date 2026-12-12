"use client";

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { marketClient } from "../market";

type Method = "signin" | "signup" | "recovery";
type Task = Method | "link" | "password" | "signout" | "google-signin" | "google-link";

const needsPasswordKey = "health_futures_needs_password";
const recoveryKey = "health_futures_recovery_user";
const googleEnabled = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH === "true";

function verifiedEmail(user: User | null) {
  return Boolean(user?.email && user.email_confirmed_at);
}

function isGuest(user: User | null | undefined) {
  return Boolean(user && !verifiedEmail(user) && (user.is_anonymous || user.user_metadata[needsPasswordKey] === true));
}

function errorMessage(cause: unknown) {
  const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
  switch (code) {
    case "access_denied":
      return "Sign-in was cancelled. You can try again.";
    case "email_exists":
    case "identity_already_exists":
    case "user_already_exists":
      return "This email already has an account. Sign in or use another email.";
    case "invalid_credentials":
      return "Check your email and password and try again.";
    case "email_not_confirmed":
      return "Open the confirmation link in your email before signing in.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many requests. Wait a few minutes and try again.";
    case "email_address_not_authorized":
      return "Email delivery is unavailable for this address.";
    case "otp_expired":
      return "This link has expired or was already used. Request a new one if needed.";
    case "weak_password":
      return "Choose a stronger password with at least 8 characters.";
    case "same_password":
      return "Choose a password you haven’t used for this account.";
    case "reauthentication_needed":
      return "Request a fresh password reset link and try again.";
    default:
      return "We couldn’t finish that account action. Try again.";
  }
}

export function AccountForm() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const [method, setMethod] = useState<Method>("signin");
  const [switchAccount, setSwitchAccount] = useState(false);
  const [recoveryUser, setRecoveryUser] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    const callback = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const client = marketClient();
    if (!client) {
      setAvailable(false);
      setReady(true);
      return;
    }

    const callbackError = callback.get("error") ?? query.get("error");
    const callbackCode = callback.get("error_code") ?? query.get("error_code") ?? callbackError;
    setRecoveryUser(window.sessionStorage.getItem(recoveryKey));

    const { data } = client.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY" && session?.user.id) {
        window.sessionStorage.setItem(recoveryKey, session.user.id);
        setRecoveryUser(session.user.id);
      }
      if (event === "SIGNED_OUT") {
        window.sessionStorage.removeItem(recoveryKey);
        setRecoveryUser(null);
        setSwitchAccount(false);
        setMethod("signin");
      }
      if (event === "INITIAL_SESSION") {
        if (callbackError) {
          const linkConflict = googleEnabled && isGuest(session?.user)
            && (callbackCode === "identity_already_exists" || callbackCode === "email_exists");
          setError(linkConflict
            ? "That account is already in use. Use another way to save your bets."
            : errorMessage({ code: callbackCode }));
          window.history.replaceState(window.history.state, "", window.location.pathname);
        }
        setReady(true);
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

  async function run(task: Task, values?: FormData) {
    if (busy.current) return;
    const client = marketClient();
    if (!client) return;

    const email = String(values?.get("email") ?? "").trim();
    const password = String(values?.get("password") ?? "");
    const redirectTo = new URL("/account", window.location.origin).href;
    busy.current = true;
    setPending(true);
    setError("");
    setNotice("");

    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const current = data.session?.user;
      if (current?.id !== user?.id) {
        setError("Your sign-in changed. Refresh the page and try again.");
        return;
      }
      if ((task === "signin" || task === "recovery") && isGuest(current) && values?.get("switch") !== "on") return;

      if (task === "google-signin" || task === "google-link") {
        const linking = task === "google-link";
        if (!googleEnabled || (linking ? !current?.is_anonymous : Boolean(current))) return;
        const credentials = { provider: "google" as const, options: { redirectTo, queryParams: { prompt: "select_account" } } };
        const result = linking ? await client.auth.linkIdentity(credentials) : await client.auth.signInWithOAuth(credentials);
        if (result.error) throw result.error;
      } else if (task === "signup") {
        if (current) return;
        const result = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (result.error) throw result.error;
        if (!result.data.session) {
          setMethod("signin");
          setNotice("Check your email for a confirmation link, then sign in.");
        }
      } else if (task === "signin") {
        const result = await client.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        window.sessionStorage.removeItem(recoveryKey);
        setRecoveryUser(null);
        setSwitchAccount(false);
      } else if (task === "recovery") {
        const result = await client.auth.resetPasswordForEmail(email, { redirectTo });
        if (result.error) throw result.error;
        setNotice("If an account uses this address, you’ll receive a password reset link.");
      } else if (task === "link") {
        if (!isGuest(current)) return;
        const result = await client.auth.updateUser({
          email, data: { [needsPasswordKey]: true },
        }, { emailRedirectTo: redirectTo });
        if (result.error) throw result.error;
        setNotice(`Check ${email} for a verification link. Open it to set your password.`);
      } else if (task === "password") {
        const verified = await client.auth.getUser();
        if (verified.error) throw verified.error;
        if (!choosePassword || verified.data.user?.id !== user?.id || !verifiedEmail(verified.data.user)) {
          setError("Verify your email before setting a password.");
          return;
        }
        const result = await client.auth.updateUser({ password, data: { [needsPasswordKey]: false } });
        if (result.error) throw result.error;
        window.sessionStorage.removeItem(recoveryKey);
        setRecoveryUser(null);
        setNotice(recovering ? "Password updated." : "Account saved. Your bets and demo balance are ready on any device.");
        await client.auth.refreshSession();
      } else {
        const result = await client.auth.signOut({ scope: "local" });
        if (result.error) throw result.error;
        setNotice("Signed out on this device.");
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function submit(task: Task) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void run(task, new FormData(event.currentTarget));
    };
  }

  function selectMethod(next: Method) {
    setMethod(next);
    setNotice("");
    setError("");
  }

  if (!ready) return <p role="status">Checking sign-in…</p>;
  if (!available) return <p role="status">Sign-in is temporarily unavailable.</p>;

  const guest = isGuest(user);
  const recovering = Boolean(user && user.id === recoveryUser);
  const linkedGoogle = user?.identities?.some((identity) => identity.provider === "google");
  const choosePassword = verifiedEmail(user) && (recovering || (!linkedGoogle && user?.user_metadata[needsPasswordKey] === true));
  const message = error
    ? <p className="form-error" role="alert">{error}</p>
    : notice && <p role="status">{notice}</p>;

  if (choosePassword) {
    return (
      <form className="host-form" onSubmit={submit("password")}>
        <h2>{recovering ? "Reset your password" : "Set a password"}</h2>
        <p>{user?.email}</p>
        <label>New password<input type="password" name="password" autoComplete="new-password" minLength={8} required /></label>
        {message}
        <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
      </form>
    );
  }

  if (user && !guest) {
    return (
      <section className="host-form" aria-label="Your account">
        <p>Signed in as <strong>{user.email}</strong>.</p>
        {message}
        <div className="form-actions">
          <Link className="button button-primary" href="/c/alex">Return to challenge</Link>
          <button className="button" type="button" disabled={pending} onClick={() => void run("signout")}>Sign out</button>
        </div>
      </section>
    );
  }

  if (guest && !switchAccount) {
    return (
      <form className="host-form" onSubmit={submit("link")}>
        <h2>Save your bets</h2>
        <p>{googleEnabled ? "Keep your bets and demo balance on any device." : "Verify your email, then set a password to keep your bets and demo balance on any device."}</p>
        <label>Email<input type="email" name="email" autoComplete="email" defaultValue={user?.new_email} required /></label>
        {user?.new_email && !message && <p role="status">Open the verification link we sent to {user.new_email}.</p>}
        {message}
        <div className="form-actions">
          <button className="button button-primary" disabled={pending}>
            {pending ? "Sending…" : user?.new_email ? "Send another link" : "Send verification link"}
          </button>
          {googleEnabled && user?.is_anonymous && (
            <button className="button" type="button" disabled={pending} onClick={() => void run("google-link")}>Save with Google</button>
          )}
          <button className="button" type="button" disabled={pending} onClick={() => {
            selectMethod("signin");
            setSwitchAccount(true);
          }}>Use an existing account</button>
        </div>
        <Link className="text-link" href="/c/alex">Continue as guest</Link>
      </form>
    );
  }

  return (
    <form className="host-form" key={method} onSubmit={submit(method)}>
      <h2>{method === "signin" ? "Sign in" : method === "signup" ? "Create an account" : "Reset your password"}</h2>
      <label>Email<input type="email" name="email" autoComplete="email" required /></label>
      {method !== "recovery" && (
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete={method === "signin" ? "current-password" : "new-password"}
            minLength={method === "signup" ? 8 : undefined}
            required
          />
        </label>
      )}
      {guest && (
        <label className="checkbox">
          <input type="checkbox" name="switch" required />
          If I switch accounts, I’ll lose access to my guest bets and demo balance.
        </label>
      )}
      {message}
      <button className="button button-primary" disabled={pending}>
        {pending ? "Please wait…" : method === "signin" ? "Sign in" : method === "signup" ? "Create account" : "Send reset link"}
      </button>
      <div className="form-actions">
        {googleEnabled && method === "signin" && !guest && (
          <button className="button" type="button" disabled={pending} onClick={() => void run("google-signin")}>Continue with Google</button>
        )}
        {method === "signin" && !guest && (
          <button className="button" type="button" disabled={pending} onClick={() => selectMethod("signup")}>Create account</button>
        )}
        {method === "signin" && (
          <button className="button" type="button" disabled={pending} onClick={() => selectMethod("recovery")}>Forgot password?</button>
        )}
        {method !== "signin" && (
          <button className="button" type="button" disabled={pending} onClick={() => selectMethod("signin")}>Back to sign-in</button>
        )}
        {guest ? (
          <button className="button" type="button" disabled={pending} onClick={() => {
            selectMethod("signin");
            setSwitchAccount(false);
          }}>Keep my guest bets</button>
        ) : <Link className="text-link" href="/c/alex">Continue as guest</Link>}
      </div>
    </form>
  );
}
