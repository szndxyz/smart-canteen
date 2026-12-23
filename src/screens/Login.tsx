import { useRef, useState } from "react";

type Props = {
  onLogin: (studentId: string) => void;
};

// Figma "Login" — frame 2114:64
export default function Login({ onLogin }: Props) {
  const [id, setId] = useState("");
  const [shake, setShake] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = () => {
    const value = id.trim();
    if (!value) {
      setShake(true);
      inputRef.current?.focus();
      return;
    }
    onLogin(value);
  };

  return (
    <section className="screen gradient-screen login-screen">
      <div className="login-card">
        <div className={"login-field" + (shake ? " shake" : "")} onAnimationEnd={() => setShake(false)}>
          <input
            ref={inputRef}
            className="login-input"
            value={id}
            onChange={(e) => setId(e.target.value.replace(/[^0-9A-Za-z]/g, "").slice(0, 12))}
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="รหัสนักเรียน"
            aria-label="Student ID"
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
          />
        </div>
        <button type="button" className="login-btn" onClick={submit}>
          <img src="/figma/login-icon.svg" alt="" />
          <span>Login</span>
        </button>
      </div>
    </section>
  );
}
