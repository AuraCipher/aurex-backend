import { pool } from "../../src/shared/db/pool";
import { issueLoginStepUp, verifyLoginStepUp } from "../../src/shared/config/loginOtpService";

const userId = Number(process.env.M2_UID || "0");

async function main() {
  const fpA = "fp-A-issue";
  const issued = await issueLoginStepUp(userId, fpA);
  console.log("issued step_up_id:", issued.stepUpId.slice(0, 8), "bound fp:", fpA);

  const tryVerify = async (label: string, fp: string): Promise<string> => {
    try {
      await verifyLoginStepUp(issued.stepUpId, "000000", fp);
      return "UNEXPECTED (consumed/out)";
    } catch (e) {
      return (e as { code?: string }).code ?? "?";
    }
  };

  // Present a DIFFERENT fp => reject + DO NOT consume.
  const wrongFp = await tryVerify("different-fp", "fp-ATTACKER-chosen");
  // Same (intended) fp + wrong code => normal otp_invalid (attempts counted, NOT exhausted).
  const sameFp = await tryVerify("same-fp", fpA);
  console.log("different-fp verify (fpB) ->", wrongFp);
  console.log("same-fp verify (fpA)    ->", sameFp);

  // Third: same fp again should be otp_invalid (row NOT consumed by the mismatch).
  const again = await tryVerify("same-fp-again", fpA);
  console.log("same-fp verify #2       ->", again);

  const ok =
    wrongFp === "step_up_device_mismatch" &&
    sameFp === "otp_invalid" &&
    again === "otp_invalid";
  console.log(ok
    ? "PASS: a foreign fingerprint is REJECTED and does not consume/spend; the bound same fp still gets normal attempts"
    : "FAIL");
  await pool.end();
}

main().catch((e) => { console.error("crash:", (e as Error).message); process.exit(1); });