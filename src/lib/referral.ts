/**
 * Refer a friend: the message people share. Kept free of React Native so it can be unit tested.
 * The link opens a small web page (WhatsApp and SMS only make web links tappable) that offers the download
 * and opens sign-up in the app with the code filled in.
 */
export function referralMessage({ code, link }: { code: string; link: string }): string {
  return [
    "I'm using Mentorship+ for free mentoring, learning resources, scholarships and grants. Join me!",
    "",
    `Sign up here: ${link}`,
    `My referral code: ${code}`,
  ].join("\n");
}

/** Opens WhatsApp with the message ready; the person chooses who to send it to. */
export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** "K7PQ4ZMB" → "K7PQ 4ZMB", easier to read aloud. The code itself has no space. */
export function displayReferralCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}
