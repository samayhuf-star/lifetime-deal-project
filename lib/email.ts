import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

// Optional explicit keys for an SES-only IAM user (stored as Amplify secrets). On Amplify the server role is
// limited to its integrations, so there is no SES access without these or a "custom" integration.
// When they are not set, the normal AWS credential chain is used (IAM role on EC2, or env keys locally).
const sesKeyId = process.env.SES_ACCESS_KEY_ID;
const sesSecret = process.env.SES_SECRET_ACCESS_KEY;
const ses = new SESClient({
  region: process.env.SES_REGION ?? process.env.AWS_REGION,
  ...(sesKeyId && sesSecret ? { credentials: { accessKeyId: sesKeyId, secretAccessKey: sesSecret } } : {}),
});

/**
 * Sends a plain email through Amazon SES.
 * In local development with no AWS keys set, prints the email to the terminal instead.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  // EMAIL_MODE=console prints emails instead of sending (for local testing and the smoke test). Never set it in production.
  const devWithoutAws =
    process.env.EMAIL_MODE === "console" || (process.env.NODE_ENV !== "production" && !process.env.AWS_ACCESS_KEY_ID && !sesKeyId);
  if (devWithoutAws) {
    console.log(`\n--- DEV EMAIL (not sent) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n----------------------------\n`);
    return;
  }

  const from = process.env.SES_FROM_EMAIL;
  if (!from) throw new Error("SES_FROM_EMAIL is not set");

  await ses.send(
    new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject },
        Body: { Text: { Data: text } },
      },
    })
  );
}
