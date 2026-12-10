"use client";

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { marketClient } from "../market";

type Method = "signin" | "signup" | "recovery";
type Task = Method | "link" | "password" | "signout" | "github-signin" | "github-link";

const needsPasswordKey = "health_futures_needs_password";
const githubEnabled = process.env.NEXT_PUBLIC_ENABLE_GITHUB_AUTH === "true";

function verifiedEmail(user: User | null) {
  return Boolean(user?.email && user.email_confirmed_at);
}

function errorMessage(cause: unknown) {
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") {
    return cause.message;
  }
  return "We couldn’t finish that account action. Try again.";
}

export function AccountForm() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const [method, setMethod] = useState<Method>("signin");
  const [switchAccount, setSwitchAccount] = useState(false);
  const [recover, setRecover] = useState(false);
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

    if (callback.has("error") || query.has("error")) {
      const code = callback.get("error_code") ?? query.get("error_code");
      setError(code === "identity_already_exists"
        ? "That identity already belongs to an account. Use another method to save your guest wallet."
        : code === "otp_expired"
          ? "This verification link is invalid or has expired. Request a new link."
          : "We couldn’t complete that sign-in. Try again.");
    }

    const { data } = client.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") setRecover(true);
      if (event === "SIGNED_OUT") {
        setRecover(false);
        setSwitchAccount(false);
        setMethod("signin");
      }
      setReady(true);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  async function run(task: Task, values?: FormData) {
    if (busy.current) return;
    const github = task === "github-signin" || task === "github-link";
    if (github && !githubEnabled) return;
    const client = marketClient();
    if (!client) return;

    const email = String(values?.get("email") ?? "").trim();
    const password = String(values?.get("password") ?? "");
    const redirectTo = new URL("/account", window.location.origin).href;
    if ((task === "signin" || task === "recovery") && user?.is_anonymous && values?.get("switch") !== "on") {
      return;
    }

    busy.current = true;
    setPending(true);
    setError("");
    setNotice("");

    try {
      if (github) {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        const current = data.session?.user;
        if (task === "github-link" ? !current?.is_anonymous || current.id !== user?.id : current) {
          setError("Your sign-in changed. Refresh the page and try again.");
          return;
        }
        const options = { redirectTo };
        const result = task === "github-link"
          ? await client.auth.linkIdentity({ provider: "github", options })
          : await client.auth.signInWithOAuth({ provider: "github", options });
        if (result.error) throw result.error;
      } else if (task === "signup") {
        const result = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (result.error) throw result.error;
        if (!result.data.session) setNotice("Check your email for a link to confirm your account.");
      } else if (task === "signin") {
        const result = await client.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        setSwitchAccount(false);
      } else if (task === "recovery") {
        const result = await client.auth.resetPasswordForEmail(email, { redirectTo });
        if (result.error) throw result.error;
        setNotice("If an account uses this address, you’ll receive a password reset link.");
      } else if (task === "link") {
        if (!user?.is_anonymous || verifiedEmail(user)) return;
        const result = await client.auth.updateUser({
          email, data: { [needsPasswordKey]: true },
        }, { emailRedirectTo: redirectTo });
        if (result.error) throw result.error;
        setNotice("Check your email for a verification link. Then set a password to finish saving your wallet.");
      } else if (task === "password") {
        const current = await client.auth.getUser();
        if (current.error) throw current.error;
        if (current.data.user?.id !== user?.id || !verifiedEmail(current.data.user)) {
          setError("Verify your email before setting a password.");
          return;
        }
        const result = await client.auth.updateUser({ password, data: { [needsPasswordKey]: false } });
        if (result.error) throw result.error;
        setRecover(false);
        setNotice("Password saved. Sign in with your email from any device.");
        await client.auth.refreshSession();
      } else {
        const result = await client.auth.signOut({ scope: "local" });
        if (result.error) throw result.error;
        setNotice("Signed out on this device.");
      }
    } catch (cause) {
      setError(github ? "GitHub sign-in couldn’t start. Try again or use email." : errorMessage(cause));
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

  const guest = Boolean(user?.is_anonymous && !verifiedEmail(user));
  const hasGithub = user?.identities?.some((identity) => identity.provider === "github");
  const choosePassword = verifiedEmail(user) && (recover || (!hasGithub && user?.user_metadata[needsPasswordKey] === true));
  const message = error
    ? <p className="form-error" role="alert">{error}</p>
    : notice && <p role="status">{notice}</p>;

  if (choosePassword) {
    return (
      <form className="host-form" onSubmit={submit("password")}>
        <h2>Set a password</h2>
        <p>Email verified for {user?.email}.</p>
        <label>New password<input type="password" name="password" autoComplete="new-password" minLength={8} required /></label>
        {message}
        <button className="button button-primary" disabled={pending}>Save password</button>
      </form>
    );
  }

  if (user && !guest) {
    return (
      <section className="host-form" aria-label="Your account">
        <p>{hasGithub ? "Signed in with GitHub." : <>Signed in as <strong>{user.email}</strong>.</>}</p>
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
        <h2>Keep your guest wallet</h2>
        <p>Add and verify an email to keep your simulated balance and positions when you sign in later.</p>
        <label>Email<input type="email" name="email" autoComplete="email" defaultValue={user?.new_email} required /></label>
        {message}
        <div className="form-actions">
          <button className="button button-primary" disabled={pending}>Send verification link</button>
          {githubEnabled && (
            <button className="button" type="button" disabled={pending} onClick={() => void run("github-link")}>Link GitHub to keep this wallet</button>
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
          I understand that switching accounts ends access to this unsaved guest wallet in this browser.
        </label>
      )}
      {message}
      <button className="button button-primary" disabled={pending}>
        {method === "signin" ? "Sign in" : method === "signup" ? "Create account" : "Send reset link"}
      </button>
      <div className="form-actions">
        {method === "signin" && !guest && githubEnabled && (
          <button className="button" type="button" disabled={pending} onClick={() => void run("github-signin")}>Continue with GitHub</button>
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
          <button className="button" type="button" disabled={pending} onClick={() => setSwitchAccount(false)}>Keep guest wallet</button>
        ) : <Link className="text-link" href="/c/alex">Continue as guest</Link>}
      </div>
    </form>
  );
}
