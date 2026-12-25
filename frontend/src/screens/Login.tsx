import { useRef, useState, type FormEvent } from "react";
import { errorMessage } from "../api";
import { GlassScope } from "../components/glass/liquid-glass";
import { GlassButton } from "../components/glass/glass-button";

type Props = {
  notice?: string;
  onLogin: (username: string) => Promise<void>;
};

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;

// Figma "Login" — frame 2114:64, wired to the session API.
// Students have only a school username / student number: the school has no
// passwords. The username is checked against
// mukschool.com/ckstudent/fileupload/<username>.<ext> before the account is
// touched, so a username without a school picture is rejected. The canteen
// account is created automatically on first sign-in.
export default function Login({ notice, onLogin }: Props) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);

  const fail = (message: string) => {
    setError(message);
    setShake(false);
    window.requestAnimationFrame(() => setShake(true));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      fail("Please enter your student number.");
      usernameRef.current?.focus();
      return;
    }
    if (!USERNAME_PATTERN.test(cleanUsername) || cleanUsername.includes("..")) {
      fail("Student number may only use letters, numbers, dots, underscores and hyphens.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await onLogin(cleanUsername);
    } catch (err) {
      fail(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const message = error || notice || "";

  return (
    <section className="screen gradient-screen login-screen">
      <GlassScope>
        <form
          className={"login-card" + (shake ? " shake" : "")}
          onSubmit={submit}
          onAnimationEnd={() => setShake(false)}
          noValidate
        >
          <div className="login-brand">
            <img src="/figma/login-icon.svg" alt="" />
            <span>Smart Canteen</span>
          </div>
          <label className="login-field">
            <span className="sr-only">Student number</span>
            <input
              ref={usernameRef}
              className="login-input"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
              placeholder="Student number"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={50}
            />
          </label>

          <p className={"login-message" + (error ? " is-error" : "")} role={error ? "alert" : "status"}>
            {message}
          </p>

          <GlassButton type="submit" className="login-btn" disabled={busy}>
            <img src="/figma/login-icon.svg" alt="" />
            <span>{busy ? "Signing in…" : "Login"}</span>
          </GlassButton>
        </form>
      </GlassScope>
    </section>
  );
}
