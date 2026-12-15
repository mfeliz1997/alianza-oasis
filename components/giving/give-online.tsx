"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Lock } from "lucide-react";
import { givingConfig } from "@/lib/giving-content";

const AMOUNTS = [10, 25, 50, 100];

const copy = {
  es: {
    pick: "Elige una cantidad",
    other: "Otra",
    otherLabel: "Otra cantidad (USD)",
    cta: "Donar con PayPal",
    ctaAmount: (n: string) => `Donar $${n} con PayPal`,
    secure: "Pago seguro con PayPal. Se abre en una ventana pequeña y tú sigues aquí.",
    opened: "Abrimos PayPal en otra ventana. Cuando termines, vuelve aquí. ¡Dios te bendiga!",
    blocked: "Tu navegador bloqueó la ventana. Toca de nuevo o permite ventanas emergentes.",
    zelle: "O envía por Zelle",
    copy: "Copiar correo",
    copied: "Copiado",
  },
  en: {
    pick: "Choose an amount",
    other: "Other",
    otherLabel: "Other amount (USD)",
    cta: "Donate with PayPal",
    ctaAmount: (n: string) => `Donate $${n} with PayPal`,
    secure: "Secure payment with PayPal. It opens in a small window and you stay right here.",
    opened: "We opened PayPal in another window. When you finish, come back here. God bless you!",
    blocked: "Your browser blocked the window. Tap again or allow pop-ups.",
    zelle: "Or send with Zelle",
    copy: "Copy email",
    copied: "Copied",
  },
} as const;

export function GiveOnline({ locale }: { locale: "es" | "en" }) {
  const t = copy[locale];
  const [amount, setAmount] = useState<string>("50");
  const [custom, setCustom] = useState(false);
  const [state, setState] = useState<"idle" | "opened" | "blocked">("idle");
  const [copied, setCopied] = useState(false);
  const valid = /^\d{1,5}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0;

  const give = () => {
    const url = new URL(givingConfig.paypalUrl);
    if (valid) url.searchParams.set("amount", Number(amount).toFixed(2));
    const w = 520, h = 760;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
    const popup = window.open(url.toString(), "paypal-give", `popup=yes,width=${w},height=${h},left=${left},top=${top},noopener,noreferrer`);
    setState(popup ? "opened" : "blocked");
  };
  const copyZelle = async () => {
    try { await navigator.clipboard.writeText(givingConfig.zelleEmail); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* sin permiso */ }
  };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
        <p className="text-sm font-semibold text-foreground">{t.pick}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label={t.pick}>
          {AMOUNTS.map((n) => {
            const on = !custom && amount === String(n);
            return (
              <button key={n} type="button" aria-pressed={on} onClick={() => { setCustom(false); setAmount(String(n)); setState("idle"); }}
                className={`h-12 rounded-xl border text-base font-semibold transition ${on ? "border-brand-teal bg-brand-teal text-white" : "border-border bg-white text-foreground hover:border-brand-teal"}`}>
                ${n}
              </button>
            );
          })}
          <button type="button" aria-pressed={custom} onClick={() => { setCustom(true); setAmount(""); setState("idle"); }}
            className={`h-12 rounded-xl border text-base font-semibold transition ${custom ? "border-brand-teal bg-brand-teal text-white" : "border-border bg-white text-foreground hover:border-brand-teal"}`}>
            {t.other}
          </button>
        </div>
        {custom && (
          <label className="mt-3 block text-sm font-medium">
            {t.otherLabel}
            <input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00"
              className="mt-1 h-12 w-full rounded-xl border border-border px-4 text-lg outline-none focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/30" />
          </label>
        )}
        <button type="button" onClick={give} disabled={custom && !valid}
          className="mt-5 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#0070ba] px-8 text-base font-semibold text-white transition hover:bg-[#005ea6] disabled:cursor-not-allowed disabled:opacity-50">
          <ExternalLink className="h-5 w-5" aria-hidden="true" />
          {valid ? t.ctaAmount(Number(amount).toString()) : t.cta}
        </button>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t.secure}</p>
        {state === "opened" && <p role="status" className="mt-3 rounded-xl bg-brand-sky px-4 py-3 text-sm text-brand-teal">{t.opened}</p>}
        {state === "blocked" && <p role="alert" className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{t.blocked}</p>}
      </div>

      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
        <p className="text-sm font-semibold text-foreground">{t.zelle}</p>
        <p className="mt-3 break-all rounded-xl bg-brand-warm px-4 py-3 font-mono text-sm sm:text-base">{givingConfig.zelleEmail}</p>
        <button type="button" onClick={copyZelle}
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand-teal bg-white px-6 text-sm font-semibold text-brand-teal transition hover:bg-brand-teal hover:text-white">
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? t.copied : t.copy}
        </button>
      </div>
    </div>
  );
}
