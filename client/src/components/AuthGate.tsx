import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Moon, ShieldCheck, Sun } from "lucide-react";
import { api } from "../api";
import type { LandownerUser } from "../types";

interface Props {
  onAuthenticated: (user: LandownerUser) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function AuthGate({ onAuthenticated, isDark, onToggleTheme }: Props) {
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const rt = sp.get("reset");
    const m = sp.get("mode");
    if (rt) {
      setResetToken(rt);
      setMode("reset");
    } else if (m === "login") {
      setMode("login");
    }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login(email, password);
        onAuthenticated(res.user);
      } else if (mode === "register") {
        const res = await api.register(name, email, password);
        onAuthenticated(res.user);
      } else if (mode === "forgot") {
        const res = await api.forgot(email);
        setNotice(res.message || "If an account exists, a password reset link has been sent.");
      } else if (mode === "reset") {
        const res = await api.reset(resetToken, password);
        const url = new URL(window.location.href);
        url.searchParams.delete("reset");
        window.history.replaceState({}, "", url.toString());
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-[#15281f] via-[#1f3a2e] to-[#284d3c] dark:from-[#080e0b] dark:via-[#0d1612] dark:to-[#13221b] flex items-center justify-center p-4">
      {onToggleTheme ? (
        <button
          type="button"
          onClick={onToggleTheme}
          className="fixed top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e2b46b] backdrop-blur border border-white/10 transition"
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      ) : null}

      <div className="w-full max-w-md bg-[#fbf8f2] dark:bg-[#141f1a] rounded-2xl shadow-2xl border border-[#e3d9c6] dark:border-[#26382f] p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <img src="/grazing/app/icon.svg" alt="Grazing & LPA OS" className="w-14 h-14 mx-auto rounded-2xl shadow" />
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#c8892f] dark:text-[#e2a94c]">
            Field to Forest · Free Australian Cattle &amp; LPA Tools
          </div>
          <h1 className="text-2xl font-bold text-[#1f3a2e] dark:text-[#eef3ec]">Grazing &amp; LPA Compliance OS</h1>
          <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
            One free unified account unlocks <strong>Grazing &amp; LPA OS</strong>, <strong>Canopy Permaculture</strong>, and{" "}
            <strong>Big Scrub Regen Planner</strong> with cloud sync across devices.
          </p>
        </div>

        {mode === "login" || mode === "register" ? (
          <div className="grid grid-cols-2 gap-1.5 bg-[#efe7d8] dark:bg-[#1a2821] p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`py-2 rounded-lg transition ${mode === "register" ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white shadow-sm" : "text-[#4c4840] dark:text-[#9eb0a3]"}`}
            >
              Create Free Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`py-2 rounded-lg transition ${mode === "login" ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white shadow-sm" : "text-[#4c4840] dark:text-[#9eb0a3]"}`}
            >
              Sign In (Canopy / FTF)
            </button>
          </div>
        ) : null}

        <form onSubmit={submit} className="space-y-3.5">
          {mode === "register" ? (
            <div>
              <label className="block text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc] mb-1">Your Name / Property</label>
              <input
                className="ftf-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tom & Sarah Henderson"
              />
            </div>
          ) : null}

          {mode !== "reset" ? (
            <div>
              <label className="block text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc] mb-1">Email Address</label>
              <input
                type="email"
                className="ftf-input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@property.com.au"
              />
            </div>
          ) : null}

          {mode !== "forgot" ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc]">
                  {mode === "reset" ? "New Password (6+ chars)" : "Password"}
                </label>
                {mode === "login" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-[#c8892f] dark:text-[#e2a94c] hover:underline"
                  >
                    Forgot password?
                  </button>
                ) : null}
              </div>
              <input
                type="password"
                className="ftf-input"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 p-3 text-xs text-red-800 dark:text-red-300">{error}</div>
          ) : null}
          {notice ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 p-3 text-xs text-emerald-900 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          ) : null}

          <button type="submit" disabled={loading} className="ftf-btn ftf-btn-primary w-full py-2.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === "reset" ? <KeyRound className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            {mode === "register"
              ? "Create Free Grazing Account →"
              : mode === "login"
                ? "Sign In & Open Grazing OS →"
                : mode === "forgot"
                  ? "Email Password Reset Link"
                  : "Set New Password & Sign In"}
          </button>

          {mode === "forgot" || mode === "reset" ? (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setNotice(null);
              }}
              className="w-full text-center text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline pt-1"
            >
              Back to Sign In
            </button>
          ) : null}
        </form>

        <div className="rounded-xl bg-[#f5efe3] dark:bg-[#1a2821] border border-[#e5dac5] dark:border-[#2a3e34] p-3 text-[11px] text-[#575248] dark:text-[#b4c3b8] flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1f3a2e] dark:text-[#7ec39a] shrink-0 mt-0.5" />
          <span>
            100% free for Australian graziers. Built to align with <strong>LPA Standards (June 2024)</strong> Elements 1–7 with interactive rotational grazing maps &amp; 1-click Audit Binder PDF export.
          </span>
        </div>

        <div className="text-center">
          <a href="https://fieldtoforestfarm.com.au/grazing" className="inline-flex items-center gap-1 text-xs text-[#6e6a60] dark:text-[#9eb0a3] hover:text-[#1f3a2e] dark:hover:text-[#eef3ec]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Grazing &amp; LPA App Overview
          </a>
        </div>
      </div>
    </div>
  );
}
