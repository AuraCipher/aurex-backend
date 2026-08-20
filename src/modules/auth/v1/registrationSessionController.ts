import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { hashPassword } from "../../../shared/auth/password";
import { sendOtp } from "../../../shared/config/emailService";
import { sendSms } from "../../../shared/config/smsService";
import { issueSessionOtp, verifySessionOtp } from "../../../shared/config/registrationOtpService";
import { computeDeviceFingerprint } from "../../../shared/device/deviceFingerprint";
import { clientIp } from "../../../shared/device/requestIp";
import { phoneIntelligence } from "../microservices";
import {
  createRegistrationSession,
  getActiveSession,
  requireStep,
  markEmailVerified,
  saveProfile,
  savePasswordHash,
  savePhone,
  markPhoneVerified,
  setConsentAccepted,
  finalizeRegistration,
  normalizePhone,
} from "./registrationSessionService";
import { logEvent } from "../../../shared/activity-log/service";

/** `j***@example.com` — mask all but the first 2 chars of the local part. */
function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at);
  const shown = local.slice(0, Math.min(2, local.length));
  const stars = "*".repeat(Math.max(local.length - shown.length, 1));
  return `${shown}${stars}${domain}`;
}

/** `+92******4567` — mask all but the first 2 digits. */
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 0) return phone;
  const shown = digits.slice(0, 2);
  const stars = "*".repeat(Math.max(digits.length - 2, 1));
  return `+${shown}${stars}`;
}

/**
 * Phase B 7-step registration controllers.
 *
 * Each handler owns ONE step. Ordering/state is enforced through the
 * registration session's `current_step` (session service `requireStep`), so a
 * session that is not at the expected step is rejected before any work is done.
 * Phase A's security checks (disposable email, breach list, age gate, consent)
 * continue to run, now wired into the correct step's route chain.
 */

/** Step 1 — Email entry: validate + create the session + send the email OTP. */
const startRegistration = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email } = req.body;
    const fp = computeDeviceFingerprint(req.headers);
    const ip = clientIp(req);
    const session = await createRegistrationSession(email, fp, ip);

    const code = await issueSessionOtp(session.id, "email", session.email);
    await sendOtp(session.email, code);

    void logEvent({
      userId: null,
      eventType: "registration.started",
      category: "registration",
      outcome: "success",
      metadata: { email: session.email, ipAddress: ip, deviceId: fp },
    });
    void logEvent({
      userId: null,
      eventType: "otp.email_send_attempted",
      category: "otp",
      outcome: "attempt",
      metadata: { email: session.email },
    });

    res.status(201).json({
      success: true,
      message: "Registration started. A verification code was sent to your email.",
      data: {
        registration_session_id: session.id,
        current_step: session.current_step,
        expires_at: session.expires_at,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 2 — Confirm the emailed OTP and mark the email verified in the session. */
const verifyEmailStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, code } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 2);

    try {
      await verifySessionOtp(registration_session_id, "email", session.email, code);
      await markEmailVerified(registration_session_id);
    } catch (error) {
      void logEvent({
        userId: null,
        eventType: "registration.email_verified",
        category: "registration",
        outcome: "failure",
        metadata: {},
      });
      throw error;
    }
    void logEvent({
      userId: null,
      eventType: "registration.email_verified",
      category: "registration",
      outcome: "success",
      metadata: {},
    });

    res.status(200).json({
      success: true,
      message: "Email verified successfully.",
      data: { registration_session_id, current_step: 3 },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 2 — Resend the email code (honors the resend cooldown). */
const resendEmailOtpStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 2);

    const code = await issueSessionOtp(session.id, "email", session.email);
    await sendOtp(session.email, code);

    void logEvent({
      userId: null,
      eventType: "otp.email_send_attempted",
      category: "otp",
      outcome: "attempt",
      metadata: { email: session.email },
    });

    res.status(200).json({
      success: true,
      message: "Verification code sent.",
      data: { registration_session_id, current_step: session.current_step },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 3 — Name + username + DOB (age-gated in the route chain by ageGate). */
const profileStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, first_name, last_name, username, date_of_birth } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 3);

    await saveProfile(registration_session_id, {
      first_name,
      last_name,
      username,
      date_of_birth,
    });

    void logEvent({
      userId: null,
      eventType: "registration.profile_saved",
      category: "registration",
      outcome: "success",
      metadata: { firstName: first_name, lastName: last_name },
    });

    res.status(200).json({
      success: true,
      message: "Profile saved.",
      data: { registration_session_id, current_step: 4 },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 4 — Password (strength + breach-list in the route chain; hash at rest). */
const passwordStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, password } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 4);

    // Only the bcrypt cost-12 hash is ever persisted for the unfinished session.
    const passwordHash = await hashPassword(password);
    await savePasswordHash(registration_session_id, passwordHash);

    void logEvent({
      userId: null,
      eventType: "registration.password_set",
      category: "registration",
      outcome: "success",
      metadata: {},
    });

    res.status(200).json({
      success: true,
      message: "Password saved.",
      data: { registration_session_id, current_step: 5 },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 5a — Phone entry + duplicate-phone check + send the phone OTP. */
const phoneStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, phone_number } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 5);

    const phone = normalizePhone(phone_number);
    await savePhone(registration_session_id, phone);

    // Phone intelligence (disposable/VOIP signal) — NON-BLOCKING for now:
    // verdict is logged + cached at prefix level; registration continues
    // regardless. Revisit blocking once the signal has real data behind it.
    try {
      const intel = await phoneIntelligence.check(phone);
      if (intel.source !== "none") {
        console.info(
          `[phone-intel] prefix=${phone.replace(/\D/g, "").slice(0, 6)} ` +
            `disposable=${intel.isDisposable} lineType=${intel.lineType} ` +
            `confidence=${intel.confidence} source=${intel.source}`
        );
      }
    } catch {
      // Never let an intelligence outage block the phone step.
    }

    const code = await issueSessionOtp(session.id, "phone", phone);
    await sendSms(phone, code);

    void logEvent({
      userId: null,
      eventType: "registration.phone_added",
      category: "registration",
      outcome: "success",
      metadata: { maskedPhone: maskPhone(phone) },
    });
    void logEvent({
      userId: null,
      eventType: "otp.phone_send_attempted",
      category: "otp",
      outcome: "attempt",
      metadata: { maskedPhone: maskPhone(phone) },
    });

    res.status(200).json({
      success: true,
      message: "A verification code was sent to your phone.",
      data: { registration_session_id, current_step: 5, phone_verified: false },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 5b — Confirm the phone code and mark the phone verified. */
const verifyPhoneStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, code } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 5);
    if (!session.phone_number) {
      throw createHttpError(400, "Submit a phone number before verifying it", {
        code: "phone_not_provided",
      });
    }

    try {
      await verifySessionOtp(registration_session_id, "phone", session.phone_number, code);
      await markPhoneVerified(registration_session_id);
    } catch (error) {
      void logEvent({
        userId: null,
        eventType: "registration.phone_verified",
        category: "registration",
        outcome: "failure",
        metadata: { maskedPhone: maskPhone(session.phone_number) },
      });
      throw error;
    }
    void logEvent({
      userId: null,
      eventType: "registration.phone_verified",
      category: "registration",
      outcome: "success",
      metadata: { maskedPhone: maskPhone(session.phone_number) },
    });

    res.status(200).json({
      success: true,
      message: "Phone verified successfully.",
      data: { registration_session_id, current_step: 6, phone_verified: true },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 5 — Resend the phone code (honors the resend cooldown). */
const resendPhoneOtpStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 5);
    if (!session.phone_number) {
      throw createHttpError(400, "Submit a phone number before requesting a code", {
        code: "phone_not_provided",
      });
    }

    const code = await issueSessionOtp(session.id, "phone", session.phone_number);
    await sendSms(session.phone_number, code);

    void logEvent({
      userId: null,
      eventType: "otp.phone_send_attempted",
      category: "otp",
      outcome: "attempt",
      metadata: { maskedPhone: maskPhone(session.phone_number) },
    });

    res.status(200).json({
      success: true,
      message: "Verification code sent.",
      data: { registration_session_id, current_step: session.current_step },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 6 — ToS/privacy consent. */
const consentStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id, accepted_terms } = req.body;
    const session = await getActiveSession(registration_session_id);
    requireStep(session, 6);

    // Belt-and-suspenders on top of the validator so the machine-readable code exists.
    if (accepted_terms !== true && accepted_terms !== "true") {
      throw createHttpError(400, "You must accept the terms of service", {
        code: "terms_not_accepted",
      });
    }

    await setConsentAccepted(registration_session_id);

    void logEvent({
      userId: null,
      eventType: "registration.consent_recorded",
      category: "registration",
      outcome: "success",
      metadata: {},
    });

    res.status(200).json({
      success: true,
      message: "Consent recorded.",
      data: { registration_session_id, current_step: 7 },
    });
  } catch (error) {
    next(error);
  }
};

/** Step 7 — Create the permanent account from the accumulated session, then delete it. */
const finalizeStep = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { registration_session_id } = req.body;
    const newUser = await finalizeRegistration(registration_session_id);

    void logEvent({
      userId: newUser.id,
      eventType: "registration.completed",
      category: "registration",
      outcome: "success",
      metadata: { username: newUser.username },
    });

    res.status(201).json({
      success: true,
      message: newUser.pending_review
        ? "Your account has been created and is pending review. You will be notified when it is approved."
        : "User created successfully",
      data: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        createdAt: newUser.created_at,
        // Created from a fully-verified session (email + phone verified).
        isVerified: true,
        pending_review: newUser.pending_review,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Supporting: read current step + collected state for resumability (GET ?registration_session_id=). */
const getRegistrationStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const id = req.query.registration_session_id;
    if (typeof id !== "string" || !id) {
      throw createHttpError(400, "registration_session_id is required", {
        code: "registration_session_not_found",
      });
    }
    const session = await getActiveSession(id);

    // The registration email is intentionally trimmed from this response — the
    // client already submitted it at step 1, and the session id should not
    // disclose more to anyone who holds or leaks it.
    res.status(200).json({
      success: true,
      data: {
        registration_session_id: session.id,
        email_verified: session.email_verified,
        phone_verified: session.phone_verified,
        current_step: session.current_step,
        expires_at: session.expires_at,
      },
    });
  } catch (error) {
    next(error);
  }
};

export {
  startRegistration,
  verifyEmailStep,
  resendEmailOtpStep,
  profileStep,
  passwordStep,
  phoneStep,
  verifyPhoneStep,
  resendPhoneOtpStep,
  consentStep,
  finalizeStep,
  getRegistrationStatus,
};