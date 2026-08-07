import { pool } from "../../src/shared/db/pool";
import { issueLoginStepUp, verifyLoginStepUp, resendLoginStepUp } from "../../src/shared/config/loginOtpService";

const userId = Number(process.env.H23_UID || "0");

async function main() {
  const issued = await issueLoginStepUp(userId);
  console.log("lineage step_up_id:", issued.stepUpId.slice(0, 8));

  const seq: string[] = [];
  let exhaustedAt = -1;
  for (let i = 1; i <= 25; i++) {
    try {
      // Always-wrong 6-digit code
      await verifyLoginStepUp(issued.stepUpId, String((i % 9) + 1).repeat(6));
      seq.push(`${i}:UNEXPECTED_SUCCESS`);
      break;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "otp_invalid") { seq.push(`${i}:otp_invalid`); continue; }
      if (code === "step_up_exhausted") { seq.push(`${i}:step_up_exhausted(429)`); exhaustedAt = i; break; }
      seq.push(`${i}:${code}`);
      break;
    }
  }
  console.log("guess sequence (first 24):", seq.slice(0, 24).join(" "));

  const exhausted = exhaustedAt > 0;
  let vE = "";
  let rE = "";
  try { await verifyLoginStepUp(issued.stepUpId, "123456"); vE = "NOT_REJECTED"; }
  catch (e) { vE = (e as { code?: string }).code ?? "?"; }
  try { await resendLoginStepUp(issued.stepUpId); rE = "NOT_REJECTED"; }
  catch (e) { rE = (e as { code?: string }).code ?? "?"; }
  console.log("post-exhaust verify ->", vE, "| post-exhaust resend ->", rE);

  const ok = exhausted
    && (vE === "step_up_not_found" || vE === "step_up_exhausted")
    && (rE === "step_up_not_found" || rE === "step_up_exhausted");
  console.log(ok
    ? "PASS: lineage exhausted + consumed; verify & resend both dead -> user must restart /login (fresh lineage)"
    : "PARTIAL: budget=" + (exhaustedAt > 0 ? String(exhaustedAt) : "not-hit"));
  await pool.end();
}

main().catch((e) => { console.error("crash:", (e as Error).message); process.exit(1); });