// Sends one test alert to every subscribed phone. Run by the scheduled GitHub workflow.
// Secrets: VAPID_PUBLIC, VAPID_PRIVATE, SUBSCRIPTIONS (JSON array of the codes the phones shared).
import webpush from 'web-push';

const { VAPID_PUBLIC, VAPID_PRIVATE, SUBSCRIPTIONS } = process.env;
if (!VAPID_PUBLIC || !VAPID_PRIVATE) { console.error('Missing sending keys.'); process.exit(1); }
webpush.setVapidDetails('https://m-mcohen.github.io/pwa-phone-test/', VAPID_PUBLIC, VAPID_PRIVATE);

let phones = [];
try { phones = JSON.parse(SUBSCRIPTIONS || '[]'); } catch (e) { console.error('SUBSCRIPTIONS is not valid JSON.'); process.exit(1); }
if (!phones.length) { console.log('No phones subscribed yet. Nothing sent.'); process.exit(0); }

const sentAt = Date.now();
const id = new Date(sentAt).toISOString();
for (const p of phones) {
  try {
    const r = await webpush.sendNotification(p.subscription, JSON.stringify({ id, sentAt }), { TTL: 3600, urgency: 'high' });
    console.log(`RESULT ${id} | ${p.label} | accepted ${r.statusCode}`);
  } catch (e) {
    console.log(`RESULT ${id} | ${p.label} | FAILED ${e.statusCode || ''} ${e.body || e.message}`);
  }
}
