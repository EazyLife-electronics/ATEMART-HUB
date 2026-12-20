// Order messages for customers, by WhatsApp or SMS. Used by the shop, the staff page and the admin page.
const money = n => "₦" + Number(n || 0).toLocaleString("en-NG");
const LABEL = { confirmed: "Confirmed", dispatched: "Out for delivery", delivered: "Delivered", returned: "Returned", cancelled: "Cancelled" };

export const siteBase = () => location.origin + location.pathname.replace(/(index|admin|staff)\.html$/, "");
// Opens the shop's order tracker with the code already filled in.
export const trackLink = code => siteBase() + "?track=" + encodeURIComponent(code);

// 08031234567 / +2348031234567 / 8031234567  ->  2348031234567
export function intlPhone(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "234" + d.slice(1);
  else if (d.length === 10) d = "234" + d;
  return d;
}

// o: { name, trackingCode (or id), items:[{name,qty,breakdown,lineTotal}], total, status? }
export function whatsappText(o) {
  const code = o.trackingCode || o.id;
  const lines = (o.items || []).map(i => i.breakdown ? `• ${i.name}: ${i.breakdown} = ${money(i.lineTotal)}` : `• ${Number(i.qty || 0)} × ${i.name}`).join("\n");
  const status = LABEL[o.status] ? `\nStatus: ${LABEL[o.status]}` : "";
  return `Hello ${o.name || ""}, your order ${code} with ÀTẸMART HUB has been received.\n${lines}\nTotal: ${money(o.total)}${status}\nDelivery fee and payment will be confirmed with you.\nTrack your order: ${trackLink(code)}`;
}

// SMS stays short and uses plain characters, so it fits in as few message segments as possible.
export function smsText(o) {
  const code = o.trackingCode || o.id, n = (o.items || []).length;
  const status = LABEL[o.status] ? ` ${LABEL[o.status]}.` : " received.";
  return `ATEMART HUB: order ${code}${status} ${n} item${n === 1 ? "" : "s"}, total NGN ${Number(o.total || 0).toLocaleString("en-NG")}. Track: ${trackLink(code)}`;
}

export const whatsappUrl = (phone, text) => `https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(text)}`;
export function smsUrl(phone, text) {
  const sep = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "&" : "?";       // iOS wants & before body
  return `sms:+${intlPhone(phone)}${sep}body=${encodeURIComponent(text)}`;
}
