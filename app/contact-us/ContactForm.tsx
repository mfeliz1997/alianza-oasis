"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, HandHeart, HelpCircle, LifeBuoy, Sparkles } from "lucide-react";
import { submitContactForm, type ContactState } from "@/app/contact-us/actions";
import { TOPICS, contactForm, type Topic } from "@/lib/contact-content";

const field =
  "mt-1.5 w-full rounded-2xl border border-border bg-white px-4 py-3 text-base outline-none transition focus:border-brand-teal focus:ring-4 focus:ring-brand-teal/15";
const icons = { new: Sparkles, prayer: HandHeart, question: HelpCircle, help: LifeBuoy } as const;

export function ContactForm({ locale, initialTopic = "question", showTopics = true }: { locale: "es" | "en"; initialTopic?: Topic; showTopics?: boolean }) {
  const c = contactForm[locale];
  const [state, action, pending] = useActionState<ContactState, FormData>(submitContactForm, { status: "idle" });
  const [topic, setTopic] = useState<Topic>(initialTopic);
  const today = new Date().toISOString().slice(0, 10);

  if (state.status === "ok") {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-brand-sky p-8">
        <CheckCircle2 className="h-9 w-9 text-brand-teal" aria-hidden />
        <p className="text-lg font-medium text-primary">{c.ok[state.topic ?? topic]}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {state.status === "error" && (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {state.error === "busy" ? c.busy : state.error === "invalid" ? c.invalid : c.failed}
        </p>
      )}
      <input type="hidden" name="topic" value={topic} />
      {showTopics && (
        <fieldset>
          <legend className="text-sm font-medium">{c.topicLegend}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label={c.topicLegend}>
            {TOPICS.map((k) => {
              const Icon = icons[k];
              const on = topic === k;
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setTopic(k)}
                  className={`flex min-h-[72px] flex-col items-start gap-0.5 rounded-2xl border p-3 text-left transition ${on ? "border-brand-teal bg-brand-teal text-white shadow-sm" : "border-border bg-white hover:border-brand-teal"}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 shrink-0" aria-hidden />{c.topics[k].title}</span>
                  <span className={`text-xs ${on ? "text-white/85" : "text-muted-foreground"}`}>{c.topics[k].hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <div>
        <label htmlFor="name" className="text-sm font-medium">{c.name}</label>
        <input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" className={field} />
      </div>
      <div>
        <label htmlFor="email" className="text-sm font-medium">{c.email}</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
      </div>
      <div>
        <label htmlFor="phone" className="text-sm font-medium">{c.phone}</label>
        <input id="phone" name="phone" type="tel" inputMode="tel" maxLength={30} autoComplete="tel" className={field} />
        <p className="mt-1 text-xs text-muted-foreground">{c.phoneHint}</p>
      </div>

      {topic === "new" && (
        <div className="space-y-5 rounded-2xl bg-brand-sky/60 p-4 sm:p-5">
          <div>
            <label htmlFor="visit_date" className="text-sm font-medium">{c.visitDate}</label>
            <input id="visit_date" name="visit_date" type="date" min={today} className={field} />
            <p className="mt-1 text-xs text-muted-foreground">{c.visitDateHint}</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="party" className="text-sm font-medium">{c.party}</label>
              <input id="party" name="party" type="number" min={1} max={30} defaultValue={1} inputMode="numeric" className={field} />
            </div>
            <div>
              <label htmlFor="kids" className="text-sm font-medium">{c.kids}</label>
              <input id="kids" name="kids" type="number" min={0} max={20} defaultValue={0} inputMode="numeric" className={field} />
            </div>
          </div>
          <div>
            <label htmlFor="lang" className="text-sm font-medium">{c.language}</label>
            <select id="lang" name="lang" defaultValue={locale} className={field}>
              <option value="es">{c.langEs}</option>
              <option value="en">{c.langEn}</option>
            </select>
          </div>
        </div>
      )}

      <div>
        <label htmlFor="message" className="text-sm font-medium">{c.messageLabel[topic]}</label>
        <textarea id="message" name="message" rows={5} required={!c.messageOptional[topic]} minLength={c.messageOptional[topic] ? undefined : 3} maxLength={3000} className={field} />
        {topic === "prayer" && <p className="mt-1 text-xs text-muted-foreground">{c.notePrayer}</p>}
        {topic === "help" && <p className="mt-1 text-xs text-muted-foreground">{c.noteHelp}</p>}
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
        {pending ? c.sending : c.submit}
      </button>
    </form>
  );
}
