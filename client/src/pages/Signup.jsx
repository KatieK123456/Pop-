import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const USERNAME_RULE = /^[a-zA-Z0-9_.]{3,20}$/;
const EMAIL_RULE = /^[^\s@]+@depauw\.edu$/i;
const MIN_PASSWORD = 8;

// Checks the form before sending it. The server checks the same rules again.
function checkSignup({ username, email, password }) {
  if (!username.trim() || !email.trim() || !password) return "Please fill in your username, email, and password.";
  if (!USERNAME_RULE.test(username.trim())) {
    return "Usernames must be 3 to 20 characters: letters, numbers, periods, or underscores.";
  }
  if (!EMAIL_RULE.test(email.trim())) return "You must sign up with a valid @depauw.edu email.";
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  return null;
}

export default function Signup({ onSignup }) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const mistake = checkSignup({ username, email, password });
    if (mistake) {
      setError(mistake);
      return;
    }

    setWorking(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        setWorking(false);
        return;
      }
      setSuccess(true);
      onSignup(data.user);
      setTimeout(() => navigate("/profile"), 1200);
    } catch (err) {
      setError("Could not reach the server. Make sure the backend is running.");
      setWorking(false);
    }
  }

  return (
    <div className="auth-card">
      <h2>Sign Up for Pop!</h2>
      {success ? (
        <p style={{ color: "#2d7a3e", fontWeight: 600 }}>✅ Account created! Taking you to your profile...</p>
      ) : (
        <>
          <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
            <input
              className="pop-input"
              placeholder="Username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              className="pop-input"
              placeholder="you@depauw.edu"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              className="pop-input"
              placeholder="Password (at least 8 characters)"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" className="btn-coral" disabled={working}>
              {working ? "Creating account..." : "Create Account"}
            </button>
          </form>
          {error && <p className="error-text">{error}</p>}
          <p className="auth-switch">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </>
      )}
    </div>
  );
}
