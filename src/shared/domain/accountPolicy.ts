/** Account rules shared by server schemas and client form validation. */
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt uses at most the first 72 bytes of a password. */
export const PASSWORD_MAX_BYTES = 72;
/** Password-reset codes contain six digits. */
export const OTP_LENGTH = 6;
/** Each email address must wait 60 seconds before requesting another code. */
export const OTP_RESEND_COOLDOWN_SEC = 60;
