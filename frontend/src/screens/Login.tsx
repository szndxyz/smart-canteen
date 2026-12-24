import { useRef, useState, type FormEvent } from "react";
import { errorMessage } from "../api";

type Props = {
  notice?: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string) => Promise<void>;
  onOpenStaff: () => void;
};

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;

// Figma "Login" — frame 2114:64, wired to the PHP session API.
// Normal customers have ONLY a username + password: the username is checked
// against mukschool.com/ckstudent/fileupload/<username>.<ext> before the
// account is touched, so a username without a school picture is rejected.
export default function Login({ notice, onLogin, onRegister, onOpenStaff }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);

  const fail = (message: string) => {
    setError(message);
    setShake(false);
    window.requestAnimationFrame(() => setShake(true));
  };

  const switchMode = () => {
    setMode((m) => (m === "login" ? "register" : "login"));
    setError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      fail("Please enter your school username.");
      usernameRef.current?.focus();
      return;
    }
    if (!USERNAME_PATTERN.test(cleanUsername) || cleanUsername.includes("..")) {
      fail("Username may only use letters, numbers, dots, underscores and hyphens.");
      return;
    }
    if (!password) {
      fail("Please enter your password.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      fail("Password must be at least 8 characters.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (mode === "login") {
        await onLogin(cleanUsername, password);
      } else {
        await onRegister(cleanUsername, password);
      }
    } catch (err) {
      fail(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const message = error || notice || "";

  return (
    <section className="screen gradient-screen login-screen">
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
        <p className="login-sub">
          {mode === "login"
            ? "Sign in with your school username"
            : "Create your canteen account with your school username"}
        </p>

        <label className="login-field">
          <span className="sr-only">School username</span>
          <input
            ref={usernameRef}
            className="login-input"
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
            placeholder="School username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={50}
          />
        </label>

        <label className="login-field">
          <span className="sr-only">Password</span>
          <input
            className="login-input"
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            maxLength={72}
          />
        </label>

        <p className={"login-message" + (error ? " is-error" : "")} role={error ? "alert" : "status"}>
          {message}
        </p>

        <button type="submit" className="login-btn" disabled={busy}>
          <img src="/figma/login-icon.svg" alt="" />
          <span>{busy ? "Checking…" : mode === "login" ? "Login" : "Sign up"}</span>
        </button>

        <div className="login-links">
          <button type="button" className="login-link" onClick={switchMode}>
            {mode === "login" ? "New here? Create an account" : "Already registered? Sign in"}
          </button>
          <button type="button" className="login-staff-link" onClick={onOpenStaff}>
            Staff / Admin portal →
          </button>
        </div>

        <p className="login-demo">
          {mode === "login"
            ? "We verify your username against the school student pictures."
            : "Your username is checked against the school picture server first."}
        </p>
      </form>
    </section>
  );
}
