import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Loader2, Lock, LogOut, Mail, MapPin, Moon, RefreshCw, ShieldCheck, Sun, Trees } from "lucide-react";
import { api } from "../api";
import type { LandownerPropertySeed, LandownerUser, UserEntitlement } from "../types";

interface Props {
  onAuthenticated: (user: LandownerUser, entitlement?: UserEntitlement | null, property?: LandownerPropertySeed | null) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function AuthGate({ onAuthenticated, isDark, onToggleTheme }: Props) {
  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const rt = sp.get("reset");
    if (rt) {
      setResetToken(rt);
      setMode("reset");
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
        onAuthenticated(res.user, res.entitlement ?? null, res.property ?? null);
      } else if (mode === "forgot") {
        const res = await api.forgot(email);
        setNotice(res.message || "If an account exists, a password reset link has been sent.");
      } else if (mode === "reset") {
        const res = await api.reset(resetToken, password);
        const url = new URL(window.location.href);
        url.searchParams.delete("reset");
        window.history.replaceState({}, "", url.toString());
        const me = await api.me().catch(() => null);
        onAuthenticated(res.user, me?.entitlement ?? null, me?.property ?? null);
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
            Field to Forest · Unified Landowner Ecosystem
          </div>
          <h1 className="text-2xl font-bold text-[#1f3a2e] dark:text-[#eef3ec]">Grazing &amp; LPA Compliance OS</h1>
          <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
            Sign in with your unified Field to Forest account (shared across <strong>Grazing &amp; LPA OS</strong>,{" "}
            <strong>Canopy Permaculture</strong>, and <strong>Big Scrub Regen Planner</strong>).
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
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
            {mode === "login"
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

        <div className="rounded-xl bg-[#f5efe3] dark:bg-[#1a2821] border border-[#e5dac5] dark:border-[#2a3e34] p-4 space-y-2.5 text-center">
          <div className="text-xs font-bold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center justify-center gap-1.5">
            <Trees className="w-4 h-4 text-[#2f684e] dark:text-[#7ec39a]" /> New to Field to Forest?
          </div>
          <p className="text-[11px] text-[#575248] dark:text-[#b4c3b8] leading-relaxed">
            Create one account for all three farm apps — <strong>free for landowners in the Northern Rivers region of NSW</strong>, or start a full{" "}
            <strong>30-day free trial</strong> anywhere else (no card needed).
          </p>
          <a
            href="/signup?next=/grazing/app"
            className="ftf-btn ftf-btn-ochre w-full py-2 text-xs justify-center"
          >
            Create Free Account &amp; Map Property <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="text-center">
          <a href="/grazing" className="inline-flex items-center gap-1 text-xs text-[#6e6a60] dark:text-[#9eb0a3] hover:text-[#1f3a2e] dark:hover:text-[#eef3ec]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Grazing &amp; LPA App Overview
          </a>
        </div>
      </div>
    </div>
  );
}

export function EntitlementGate({
  user,
  entitlement,
  onRefresh,
  onLogout,
}: {
  user: LandownerUser;
  entitlement: UserEntitlement;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const needsVerify = !entitlement.emailVerified;
  const needsOnboarding = entitlement.emailVerified && !entitlement.onboardingComplete;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#15281f] via-[#1f3a2e] to-[#284d3c] dark:from-[#080e0b] dark:via-[#0d1612] dark:to-[#13221b] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#fbf8f2] dark:bg-[#141f1a] rounded-2xl shadow-2xl border border-[#e3d9c6] dark:border-[#26382f] p-7 space-y-5 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1f3a2e]/12 dark:bg-[#2f684e]/25 text-[#1f3a2e] dark:text-[#8fd4a9] flex items-center justify-center">
          {needsOnboarding ? <MapPin className="w-7 h-7" /> : needsVerify ? <Mail className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-[#1f3a2e] dark:text-[#eef3ec]">
            {needsVerify
              ? "Confirm Your Email First"
              : needsOnboarding
                ? "Pin Your Property to Unlock Grazing OS"
                : "Your 30-Day Free Trial Has Ended"}
          </h1>
          <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] leading-relaxed">
            {needsVerify
              ? `Please click the verification link we sent to ${user.email} before pinning your property on the map.`
              : needsOnboarding
                ? "Mark your property on the map so we can check your Northern Rivers NSW free access and load your Lot/DP boundaries & creeks automatically."
                : "All your paddocks, mobs, and LPA records are safely kept on your account. Activate your $20 AUD/month membership to keep using Grazing OS, Canopy, and Rainforest Regen together."}
          </p>
        </div>

        <div className="space-y-2.5">
          <a
            href={needsVerify ? "/signup?next=/grazing/app" : needsOnboarding ? "/onboarding?next=/grazing/app" : "/billing?next=/grazing/app"}
            className="ftf-btn ftf-btn-primary w-full py-2.5 justify-center"
          >
            {needsVerify
              ? "Resend Verification Link"
              : needsOnboarding
                ? "Complete Property Map Onboarding"
                : "Activate $20 AUD/mo Membership"}
            <ArrowRight className="w-4 h-4" />
          </a>

          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefresh();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dfd4bf] dark:border-[#2a3e34] text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc] hover:bg-black/5 dark:hover:bg-white/5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh Access
            </button>
            <button
              type="button"
              onClick={() => onLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
