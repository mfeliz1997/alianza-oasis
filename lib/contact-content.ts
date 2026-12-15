export type Topic = "question" | "prayer" | "new" | "help";
export const TOPICS: Topic[] = ["new", "prayer", "question", "help"];
export const isTopic = (v: unknown): v is Topic => typeof v === "string" && (TOPICS as string[]).includes(v);
/** Dirección corta de la página para cada motivo (?motivo=). */
export const topicFromParam = (v: string | undefined): Topic => (v === "new" || v === "prayer" || v === "help" || v === "question" ? v : "question");

export const contactForm = {
  es: {
    topicLegend: "¿Para qué nos escribes?",
    topics: {
      new: { title: "Soy nuevo", hint: "Quiero visitarlos" },
      prayer: { title: "Oración", hint: "Pido que oren por mí" },
      question: { title: "Pregunta", hint: "Tengo una duda" },
      help: { title: "Necesito ayuda", hint: "Quiero hablar con alguien" },
    },
    messageLabel: { new: "¿Algo que quieras contarnos? (opcional)", prayer: "¿Por qué quieres que oremos?", question: "Tu pregunta", help: "¿En qué podemos ayudarte?" },
    messageOptional: { new: true, prayer: false, question: false, help: false },
    notePrayer: "Tu petición es privada: solo la lee el equipo pastoral.",
    noteHelp: "Alguien del equipo te va a contactar con respeto y confidencialidad.",
    phone: "Teléfono (opcional)",
    phoneHint: "Si quieres que te llamemos o te escribamos por WhatsApp.",
    visitDate: "¿Qué día piensas venir?",
    visitDateHint: "Cualquier día de servicio. Si no sabes, déjalo vacío.",
    party: "¿Cuántas personas vienen?",
    kids: "¿Cuántos niños?",
    language: "¿En qué idioma prefieres?",
    langEs: "Español", langEn: "English", langBoth: "Los dos",
    name: "Nombre", email: "Correo", submit: "Enviar", sending: "Enviando…",
    ok: { new: "¡Gracias! Te estamos esperando. Alguien del equipo de bienvenida te va a escribir pronto.", prayer: "Recibimos tu petición. Estamos orando por ti. Dios te bendiga.", question: "¡Gracias! Recibimos tu mensaje y te responderemos pronto.", help: "Recibimos tu mensaje. Alguien del equipo te contactará pronto." },
    invalid: "Revisa tu nombre, tu correo y tu mensaje.",
    busy: "Hay mucho movimiento. Inténtalo de nuevo en unos minutos.",
    failed: "No pudimos enviar tu mensaje. Inténtalo otra vez.",
  },
  en: {
    topicLegend: "What are you writing about?",
    topics: {
      new: { title: "I'm new", hint: "I'd like to visit" },
      prayer: { title: "Prayer", hint: "Please pray for me" },
      question: { title: "Question", hint: "I have a question" },
      help: { title: "I need help", hint: "I want to talk to someone" },
    },
    messageLabel: { new: "Anything you'd like to tell us? (optional)", prayer: "What would you like us to pray for?", question: "Your question", help: "How can we help you?" },
    messageOptional: { new: true, prayer: false, question: false, help: false },
    notePrayer: "Your request is private: only the pastoral team reads it.",
    noteHelp: "Someone from the team will contact you with respect and confidentiality.",
    phone: "Phone (optional)",
    phoneHint: "If you'd like us to call you or message you on WhatsApp.",
    visitDate: "Which day are you planning to come?",
    visitDateHint: "Any service day. If you're not sure, leave it empty.",
    party: "How many people are coming?",
    kids: "How many children?",
    language: "Which language do you prefer?",
    langEs: "Español", langEn: "English", langBoth: "Both",
    name: "Name", email: "Email", submit: "Send", sending: "Sending…",
    ok: { new: "Thank you! We are expecting you. Someone from the welcome team will write to you soon.", prayer: "We received your request. We are praying for you. God bless you.", question: "Thank you! We received your message and will reply soon.", help: "We received your message. Someone from the team will contact you soon." },
    invalid: "Please check your name, email and message.",
    busy: "It's busy right now. Please try again in a few minutes.",
    failed: "We couldn't send your message. Please try again.",
  },
} as const;
