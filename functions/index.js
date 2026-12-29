// ParentPool's email functions. The work is in core.js; this file connects it to Firebase and Resend.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Resend } from 'resend';
import { check, clicked, hourly, html, Refused } from './core.js';
import { ZONE } from './shared/remind.js';

initializeApp();
setGlobalOptions({ maxInstances: 5 });
const db = getFirestore(), FROM = 'ParentPool <DoNotReply@tundey.net>', REPLY = 'tundey@gmail.com';
const setup = { secrets: ['RESEND_API_KEY'], timeoutSeconds: 120 };
const pause = ms => new Promise(r => setTimeout(r, ms));

// Resend reports problems in its answer instead of throwing, and limits how many emails go out each second.
function mailer() {
  const resend = new Resend(process.env.RESEND_API_KEY); let before = 0;
  return async ({ person, subject, text, copy, key }) => {
    await pause(Math.max(0, before + 600 - Date.now())); before = Date.now();
    const name = (person.name || '').replace(/["\\<>\r\n]/g, '').trim();
    const { error } = await resend.emails.send({ from: FROM, replyTo: REPLY, to: name ? `"${name}" <${person.email}>` : person.email, ...(copy ? { bcc: REPLY } : {}), subject, html: html(text), text: `${text.join('\n\n')}\n\nParentPool` }, key ? { idempotencyKey: key } : undefined);
    if (error) throw new Error(`${error.name}: ${error.message}`);
  };
}
const guard = fn => async request => {
  try { return await fn(request); } catch (e) {
    if (e instanceof Refused) throw new HttpsError(e.code, e.message);
    logger.error(e); throw new HttpsError('internal', 'The email could not be sent. Try again in a few minutes.');
  }
};

// Confirmations, allowance notices and reminders an admin sends by clicking.
export const mail = onCall(setup, guard(r => clicked(db, mailer(), r.auth, r.data)));

// Automatic reminders. The settings on the Reminders page decide the day and the hour.
export const reminders = onSchedule({ ...setup, schedule: '0 * * * *', timeZone: ZONE }, async event => {
  const did = await hourly(db, mailer(), new Date(event.scheduleTime)); if (did !== 'nothing due') logger.info(did);
});

// Used by the old app only. Delete it once everyone has switched. It now checks the family list.
export const sendEmail = onCall({ secrets: ['RESEND_API_KEY'] }, guard(async ({ auth, data }) => {
  await check(db, auth, false);
  const { name, emailAddress, subject, message } = data || {};
  if (!emailAddress || !subject || !message) throw new Refused('invalid-argument', 'Missing required email fields.');
  const { data: sent, error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, replyTo: REPLY, to: name ? `${name} <${emailAddress}>` : emailAddress, bcc: REPLY, subject, html: message });
  if (error) throw new Error(`${error.name}: ${error.message}`);
  return { success: true, data: sent };
}));
