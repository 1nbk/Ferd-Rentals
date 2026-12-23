// What each message says. SMS texts are short and use plain letters only.
import { formatMoney } from '../money.ts';
import { formatWhen } from '../trip.ts';

export type MessageEvent = 'received' | 'confirmed' | 'changed' | 'declined' | 'cancelled' | 'expired'
  | 'pickup_reminder' | 'return_reminder' | 'completed';
export type MessageDetails = {
  reference: string; name: string; car: string; pickup_at: string; return_at: string;
  pickup_place: string | null; pickup_landmark: string | null; pickup_map_url: string | null; return_place: string | null;
  reason: string | null; to_pay_pesewas: number;
};

const iso = (value: string) => new Date(value).toISOString();
const when = (value: string) => formatWhen(iso(value)).replaceAll('\u00a0', ' ');
export const BRING = 'your ID, your driver\'s licence, and your payment (cash, mobile money, bank transfer or card)';

const place = (d: MessageDetails) => [d.pickup_place, d.pickup_landmark && `Landmark: ${d.pickup_landmark}`,
  d.pickup_map_url && `Map: ${d.pickup_map_url}`].filter(Boolean).join('\n');
const times = (d: MessageDetails) => `Car: ${d.car}\nPickup: ${when(d.pickup_at)}\nReturn: ${when(d.return_at)}`;
const plan = (d: MessageDetails) => `${times(d)}\n\nPickup place: ${place(d)}\nReturn place: ${d.return_place ?? d.pickup_place}\n
${d.to_pay_pesewas > 0 ? `To pay when you collect the car: ${formatMoney(d.to_pay_pesewas)}` : 'Nothing left to pay.'}\n\nPlease bring ${BRING}.`;
const why = (d: MessageDetails) => (d.reason && d.reason !== 'Cancelled by customer' ? `\n\nReason: ${d.reason}` : '');

const emails: Record<MessageEvent, (d: MessageDetails) => [string, string]> = {
  received: (d) => ['We got your booking request', `We got your request and we're holding the car for you.\n\n${times(d)}
To pay when you collect the car: ${formatMoney(d.to_pay_pesewas)}\n
We will call you to check your details and agree a pickup place. Your booking isn't confirmed until then. You pay nothing now.`],
  confirmed: (d) => ['Your booking is confirmed', `Your booking is confirmed.\n\n${plan(d)}`],
  changed: (d) => ['Your booking has changed', `Your booking has changed. These are the details now.\n\n${plan(d)}`],
  declined: (d) => ['We can\'t confirm your booking', `Sorry, we can't confirm this booking.\n\n${times(d)}${why(d)}\n\nYou can choose another car or other dates on our website.`],
  cancelled: (d) => ['Your booking is cancelled', `This booking is cancelled.\n\n${times(d)}${why(d)}`],
  expired: (d) => ['Your booking request has expired', `Sorry, we didn't confirm this request in time, so we no longer hold the car.\n\n${times(d)}\n\nPlease send a new request on our website.`],
  pickup_reminder: (d) => ['You collect your car tomorrow', `You collect your car tomorrow.\n\n${plan(d)}`],
  return_reminder: (d) => ['Your car is due back soon', `Please bring the car back on time.\n\nCar: ${d.car}\nReturn: ${when(d.return_at)}\nReturn place: ${d.return_place ?? d.pickup_place}`],
  completed: (d) => ['Thank you for renting with us', `The car is back and your rental is complete.\n\nCar: ${d.car}${
    d.to_pay_pesewas > 0 ? `\nStill to pay: ${formatMoney(d.to_pay_pesewas)}` : ''}\n\nThank you for renting with Ferds Rentals.`],
};

const cedis = (d: MessageDetails) => formatMoney(d.to_pay_pesewas).replace('GH\u20b5', 'GHS ');
const texts: Record<MessageEvent, (d: MessageDetails) => string> = {
  received: () => 'we got your request. We will call you to agree a pickup place.',
  confirmed: (d) => `confirmed. ${d.car}, ${when(d.pickup_at)}, ${d.pickup_place}. Pay ${cedis(d)}. Bring your ID and driver's licence.`,
  changed: (d) => `changed. ${d.car}, ${when(d.pickup_at)} to ${when(d.return_at)}, ${d.pickup_place}. To pay: ${cedis(d)}.`,
  declined: () => 'sorry, we can\'t confirm this booking. You can choose another car on our website.',
  cancelled: () => 'your booking is cancelled.',
  expired: () => 'sorry, your request expired. Please send a new one on our website.',
  pickup_reminder: (d) => `pickup is tomorrow, ${when(d.pickup_at)}, ${d.pickup_place}. Pay ${cedis(d)}. Bring your ID and driver's licence.`,
  return_reminder: (d) => `please return the ${d.car} by ${when(d.return_at)}, ${d.return_place ?? d.pickup_place}.`,
  completed: () => 'your rental is complete. Thank you.',
};

export function writeMessage(event: MessageEvent, channel: 'email' | 'sms' | 'whatsapp', d: MessageDetails): { subject?: string; text: string } {
  if (channel === 'sms') return { text: `Ferds Rentals ${d.reference}: ${texts[event](d)}` };
  const [subject, body] = emails[event](d);
  const text = `Hello ${d.name},\n\n${body}\n\nBooking reference: ${d.reference}\nFerds Rentals`;
  return channel === 'email' ? { subject: `${subject} (${d.reference})`, text } : { text };
}
