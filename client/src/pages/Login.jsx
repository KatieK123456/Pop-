import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setWorking(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Same message for a wrong email or a wrong password, as the proposal specifies
        setError(data.error);
        setWorking(false);
        return;
      }
      onLogin(data.user);
      navigate("/profile");
    } catch (err) {
      setError("Could not reach the server. Make sure the backend is running.");
      setWorking(false);
    }
  }

  return (
    <div className="auth-card">
      <h2>Log In</h2>
      <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
        <input
          className="pop-input"
          placeholder="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className="pop-input"
          placeholder="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" className="btn-coral" disabled={working}>
          {working ? "Logging in..." : "Log In"}
        </button>
      </form>
      {error && <p className="error-text">{error}</p>}
      <p className="auth-switch">
        New to Pop? <Link to="/signup">Create an account</Link>
      </p>
    </div>
  );
}
