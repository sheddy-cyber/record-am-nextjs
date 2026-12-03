// ============================================================
// Where access requests go. Change these two values to update every
// WhatsApp and email button on the site.
// ============================================================

/** WhatsApp number in international format, digits only (no +, spaces or leading 0). */
export const WHATSAPP_NUMBER = "2349023470238";

/** The number as people read it on the page. */
export const WHATSAPP_DISPLAY = "09023470238";

/** Address that receives access requests by email. */
export const CONTACT_EMAIL = "christophershedrach61@gmail.com";

/** First name used to greet you in pre-filled messages. */
export const OWNER_NAME = "Shedrach";

const REQUEST_TEMPLATE = [
  `Hi ${OWNER_NAME}, I'd like access to Record Am.`,
  "",
  "Name: ",
  "Business name: ",
  "Type of business: ",
  "Android app, web app, or both: ",
  "What I want to use it for: ",
].join("\n");

export const whatsappRequestUrl = () =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(REQUEST_TEMPLATE)}`;

export const emailRequestUrl = () =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Record Am access request")}&body=${encodeURIComponent(REQUEST_TEMPLATE)}`;

export const whatsappFeedbackUrl = () =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi ${OWNER_NAME}, here's my feedback on Record Am: `)}`;

export const emailFeedbackUrl = () =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Record Am feedback")}`;
