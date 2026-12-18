import { APP_NAME, EMAIL_SENDER_DOMAIN, SUPPORT_EMAIL } from '@/config/app';

/**
 * Pre-filled mailto asking IT to whitelist the transactional sender. Only shown
 * when the instance declares VITE_EMAIL_SENDER_DOMAIN (otherwise there is nothing
 * concrete to whitelist).
 */
export function buildWhitelistMailto(userEmail: string, isArabic: boolean): string {
  const senderAddress = EMAIL_SENDER_DOMAIN ? `noreply@${EMAIL_SENDER_DOMAIN}` : '';
  const subject = encodeURIComponent(
    isArabic
      ? `طلب إدراج نطاق ${APP_NAME} في القائمة البيضاء`
      : `Whitelist request: ${APP_NAME} email`
  );
  const body = encodeURIComponent(
    isArabic
      ? `مرحباً،\n\nأحاول تسجيل الدخول لتطبيق ${APP_NAME} ولا تصلني رسائل التفعيل / إعادة تعيين كلمة المرور.\n\nيرجى إدراج المرسل التالي في القائمة البيضاء:\n${EMAIL_SENDER_DOMAIN ? `• النطاق: ${EMAIL_SENDER_DOMAIN}\n` : ''}${senderAddress ? `• البريد: ${senderAddress}\n` : ''}\nبريدي في التطبيق: ${userEmail}\n\nشكراً لكم.`
      : `Hello IT,\n\nI cannot receive activation / password reset emails for the ${APP_NAME} app.\n\nPlease whitelist the following sender:\n${EMAIL_SENDER_DOMAIN ? `• Domain: ${EMAIL_SENDER_DOMAIN}\n` : ''}${senderAddress ? `• Address: ${senderAddress}\n` : ''}\nMy app email: ${userEmail}\n\nThank you.`
  );
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}
