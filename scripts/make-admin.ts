// Makes an existing user an ADMIN. The person must have logged in once first.
//   npm run make-admin -- you@example.com
import { db } from "@/lib/db";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.log("Usage: npm run make-admin -- <email>");
    return;
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    console.log("No user with that email. Log in on the site once first, then run this again.");
    return;
  }
  await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  await db.auditLog.create({ data: { actorId: "system", action: "ADMIN_GRANTED", entity: "User", entityId: user.id } });
  console.log(`${email} is now an ADMIN.`);
}

main().finally(() => db.$disconnect());
