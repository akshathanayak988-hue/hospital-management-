import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth, HOME } from "../auth/AuthContext";
import GoogleSignIn from "../auth/GoogleSignIn";
import AuthLayout, { TextField, PasswordField } from "../auth/AuthLayout";

export default function LoginPage() {
  const { user, login } = useAuth();
  const [v, setV] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((p) => ({ ...p, [k]: e.target.value }));

  if (user) return <Navigate to={HOME[user.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) er.email = "Enter a valid email address.";
    if (!v.password) er.password = "Enter your password.";
    setErrors(er); setFormError("");
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await login(v.email.trim(), v.password); // success sets the user, which redirects above
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fields || {});
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Use the email and password for your MediSlot account."
      footer={<>New patient? <Link to="/register">Create an account</Link></>}>
      <form onSubmit={submit} noValidate>
        {formError && <span className="au-alert" role="alert">{formError}</span>}
        <TextField id="email" label="Email" type="email" autoComplete="email" value={v.email} onChange={set("email")} error={errors.email} />
        <PasswordField id="password" label="Password" autoComplete="current-password" value={v.password} onChange={set("password")} error={errors.password} />
        <button className="au-submit" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <GoogleSignIn onError={setFormError} />
    </AuthLayout>
  );
}
