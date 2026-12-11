"use server";

import { createClient } from "@supabase/supabase-js";
import { getMergedSite } from "@/lib/cms/merge-site";

export type ContactState = { status: "idle" | "ok" | "error"; error?: "invalid" | "busy" | "failed" };

const churchId =
  process.env.NEXT_PUBLIC_CHURCH_ID ?? "e4f4d77c-21c5-4ea7-87e3-6e1267905d01";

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

  const name = formData.get("name")?.toString().trim() ?? "";
  const email = formData.get("email")?.toString().trim() ?? "";
  const message = formData.get("message")?.toString().trim() ?? "";
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 3) {
    return { status: "error", error: "invalid" };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { status: "error", error: "failed" };

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("eh_submit_contact", {
    p_church: churchId,
    p_name: name,
    p_email: email,
    p_message: message,
  });
  if (error) return { status: "error", error: "failed" };
  if (data === "busy") return { status: "error", error: "busy" };
  if (data !== "ok") return { status: "error", error: "invalid" };

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (resendKey && from) {
    try {
      const site = await getMergedSite();
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [process.env.CONTACT_TO_EMAIL || site.email],
          reply_to: email,
          subject: `Nuevo mensaje de ${name} · alianzaoasis.com`,
          text: `${name} <${email}>\n\n${message}`,
        }),
      });
    } catch {
      /* el mensaje ya quedó guardado en Supabase */
    }
  }
  return { status: "ok" };
}
