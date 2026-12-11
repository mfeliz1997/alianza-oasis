"use client";

import { useActionState } from "react";
import { CheckCircle2 } from "lucide-react";
import { submitContactForm, type ContactState } from "@/app/contact-us/actions";

type Labels = { name: string; email: string; message: string; submit: string; sending: string; ok: string; invalid: string; busy: string; failed: string };

const field =
  "mt-1.5 w-full rounded-2xl border border-border bg-white px-4 py-3 text-base outline-none transition focus:border-brand-teal focus:ring-4 focus:ring-brand-teal/15";

export function ContactForm({ labels }: { labels: Labels }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(submitContactForm, { status: "idle" });

  if (state.status === "ok") {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-brand-sky p-8">
        <CheckCircle2 className="h-9 w-9 text-brand-teal" aria-hidden />
        <p className="text-lg font-medium text-primary">{labels.ok}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {state.status === "error" && (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {state.error === "busy" ? labels.busy : state.error === "invalid" ? labels.invalid : labels.failed}
        </p>
      )}
      <div>
        <label htmlFor="name" className="text-sm font-medium">{labels.name}</label>
        <input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" className={field} />
      </div>
      <div>
        <label htmlFor="email" className="text-sm font-medium">{labels.email}</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
      </div>
      <div>
        <label htmlFor="message" className="text-sm font-medium">{labels.message}</label>
        <textarea id="message" name="message" rows={5} required minLength={3} maxLength={3000} className={field} />
      </div>
      {/* Campo trampa anti-spam */}
      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-8 text-base font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60 sm:w-auto"
      >
        {pending ? labels.sending : labels.submit}
      </button>
    </form>
  );
}
