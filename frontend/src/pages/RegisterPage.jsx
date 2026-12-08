import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth, HOME } from "../auth/AuthContext";
import GoogleSignIn from "../auth/GoogleSignIn";
import AuthLayout, { TextField, PasswordField } from "../auth/AuthLayout";

const validate = (v) => {
  const e = {};
  if (v.fullName.trim().length < 2) e.fullName = "Enter your full name.";
  if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) e.email = "Enter a valid email address.";
  if (!/^\d{10}$/.test(v.phone.trim())) e.phone = "Enter a 10-digit phone number.";
  if (v.password.length < 8) e.password = "Use at least 8 characters.";
  else if (!/[A-Za-z]/.test(v.password) || !/\d/.test(v.password)) e.password = "Include at least one letter and one number.";
  if (v.confirm !== v.password) e.confirm = "Passwords don't match.";
  return e;
};

export default function RegisterPage() {
  const { user, register } = useAuth();
  const [v, setV] = useState({ fullName: "", email: "", phone: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((p) => ({ ...p, [k]: e.target.value }));

  if (user) return <Navigate to={HOME[user.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const er = validate(v);
    setErrors(er); setFormError("");
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await register({ fullName: v.fullName.trim(), email: v.email.trim(), phone: v.phone.trim(), password: v.password });
    } catch (err) {
      setFormError(err.fields && Object.keys(err.fields).length ? "Please correct the highlighted fields." : err.message);
      setErrors(err.fields || {});
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Register as a patient to book and manage appointments."
      footer={<>Already registered? <Link to="/login">Sign in</Link></>}>
      <form onSubmit={submit} noValidate>
        {formError && <span className="au-alert" role="alert">{formError}</span>}
        <TextField id="fullName" label="Full name" autoComplete="name" value={v.fullName} onChange={set("fullName")} error={errors.fullName} />
        <TextField id="email" label="Email" type="email" autoComplete="email" value={v.email} onChange={set("email")} error={errors.email} />
        <TextField id="phone" label="Phone number" type="tel" inputMode="numeric" maxLength={10} autoComplete="tel" value={v.phone} onChange={set("phone")} error={errors.phone} hint="10 digits, no country code." />
        <PasswordField id="password" label="Password" autoComplete="new-password" value={v.password} onChange={set("password")} error={errors.password} hint="At least 8 characters, with a letter and a number." />
        <PasswordField id="confirm" label="Confirm password" autoComplete="new-password" value={v.confirm} onChange={set("confirm")} error={errors.confirm} />
        <button className="au-submit" type="submit" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
      </form>
      <GoogleSignIn onError={setFormError} />
    </AuthLayout>
  );
}
