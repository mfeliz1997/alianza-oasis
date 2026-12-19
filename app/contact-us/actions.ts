"use server";

import { createClient } from "@supabase/supabase-js";
import { isTopic, type Topic } from "@/lib/contact-content";

export type ContactState = { status: "idle" | "ok" | "error"; error?: "invalid" | "busy" | "failed"; topic?: Topic };

const churchId =
  process.env.NEXT_PUBLIC_CHURCH_ID ?? "e4f4d77c-21c5-4ea7-87e3-6e1267905d01";

/** Quien recibe una copia de cada mensaje. Se puede cambiar con CONTACT_TO_EMAIL (varios, separados por coma). */
const DEFAULT_TO = "Nvilla@alianzaoasis.com";

const SUBJECT: Record<Topic, string> = { new: "Visita nueva", prayer: "Petición de oración", question: "Pregunta", help: "Necesita ayuda" };

/** Teléfono de 10 dígitos de EE. UU. → +1…; con + se respeta. Vacío o inválido → null. */
function phoneOf(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  const full = v.startsWith("+") ? `+${digits}` : digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith("1") ? `+${digits}` : "";
  return /^\+[1-9]\d{7,14}$/.test(full) ? full : null;
}
const intOrNull = (v: FormDataEntryValue | null) => { const n = Number(v?.toString() ?? ""); return v?.toString().trim() && Number.isInteger(n) ? n : null; };

/**
 * Guarda el mensaje en Supabase (se lee en /admin → Mensajes).
 * Si hay RESEND_API_KEY + CONTACT_FROM_EMAIL, además lo envía por correo al sitio.
 */
export async function submitContactForm(
  _prev: ContactState,
  formData: FormData
): Promise<ContactState> {
  // Campo trampa para robots: las personas no lo ven ni lo llenan.
  if (formData.get("website")?.toString()) return { status: "ok" };

  const topicRaw = formData.get("topic")?.toString();
  const topic: Topic = isTopic(topicRaw) ? topicRaw : "question";
  const name = formData.get("name")?.toString().trim() ?? "";
  const email = formData.get("email")?.toString().trim() ?? "";
  let message = formData.get("message")?.toString().trim() ?? "";
  // Para quien solo quiere visitarnos el mensaje es opcional.
  if (topic === "new" && message.length < 3) message = "Quiero visitarlos.";
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 3) {
    return { status: "error", error: "invalid", topic };
  }

  const phone = phoneOf(formData.get("phone")?.toString() ?? "");
  const visitDate = /^\d{4}-\d{2}-\d{2}$/.test(formData.get("visit_date")?.toString() ?? "") ? formData.get("visit_date")!.toString() : null;
  const party = topic === "new" ? intOrNull(formData.get("party")) : null;
  const kids = topic === "new" ? intOrNull(formData.get("kids")) : null;
  const langRaw = formData.get("lang")?.toString();
  const lang = langRaw === "es" || langRaw === "en" ? langRaw : null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { status: "error", error: "failed", topic };

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("eh_submit_contact", {
    p_church: churchId,
    p_name: name,
    p_email: email,
    p_message: message,
    p_topic: topic,
    p_phone: phone,
    p_visit_date: topic === "new" ? visitDate : null,
    p_party: party,
    p_kids: kids,
    p_lang: lang,
  });
  if (error) return { status: "error", error: "failed", topic };
  if (data === "busy") return { status: "error", error: "busy", topic };
  if (data !== "ok") return { status: "error", error: "invalid", topic };

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (resendKey && from) {
    try {
      const extra = [phone && `Tel: ${phone}`, visitDate && `Visita: ${visitDate}`, party && `Personas: ${party}`, kids !== null && `Niños: ${kids}`, lang && `Idioma: ${lang}`].filter(Boolean).join("\n");
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: (process.env.CONTACT_TO_EMAIL || DEFAULT_TO).split(",").map((x) => x.trim()).filter(Boolean),
          reply_to: email,
          subject: `Mensaje de alianzaoasis.com · ${SUBJECT[topic]}: ${name}`,
          text: `${name} <${email}>\n${extra}\n\n${message}`,
        }),
      });
      if (!res.ok) console.error("Resend rechazó el correo:", res.status, await res.text());
    } catch (e) {
      /* el mensaje ya quedó guardado en Supabase */
      console.error("No se pudo enviar el correo por Resend:", e);
    }
  }
  return { status: "ok", topic };
}
