import { FACEBOOK_LINK, INSTAGRAM_LINK, TWITTER_LINK } from "../../../config/config.service";

const isUrl = (value?: string): boolean => typeof value === "string" && /^https?:\/\//i.test(value);

const socialLink = (href: string, label: string) => `
    <a href="${href}" target="_blank" style="display:inline-block;margin:0 6px;padding:8px 16px;border-radius:999px;background-color:#ffffff;border:1px solid #e2e8f0;color:#0b1220;font-family:Tahoma,Arial,sans-serif;font-size:12px;font-weight:bold;text-decoration:none;">${label}</a>`;

/**
 * Branded OTP email — matches the CashierPro (كاشير برو) frontend visual identity:
 * ink-navy header, teal/emerald brand accent, amber highlight, Cairo-inspired
 * typography (falls back to Tahoma/Arial where the client can't load web fonts).
 * Built with table-based layout + inline styles only for maximum email-client
 * compatibility (Outlook, Gmail, Apple Mail, mobile clients).
 */
export const emailTemplate = ({ code, title, subtitle }: { code: number; title: string; subtitle?: string }) => {
    const socials = [
        isUrl(FACEBOOK_LINK) ? socialLink(FACEBOOK_LINK, "فيسبوك") : "",
        isUrl(INSTAGRAM_LINK) ? socialLink(INSTAGRAM_LINK, "إنستجرام") : "",
        isUrl(TWITTER_LINK) ? socialLink(TWITTER_LINK, "إكس") : "",
    ].join("");

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:Tahoma,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 8px 24px rgba(11,18,32,0.08);">

          <!-- Header -->
          <tr>
            <td style="background-color:#0b1220;padding:28px 32px;" align="center">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#38cdab,#0d9074);color:#ffffff;font-size:18px;font-weight:bold;text-align:center;vertical-align:middle;font-family:Tahoma,Arial,sans-serif;">C</td>
                  <td style="padding-right:12px;" align="right">
                    <div style="color:#ffffff;font-size:16px;font-weight:bold;line-height:1.2;">CashierPro</div>
                    <div style="color:rgba(255,255,255,0.4);font-size:11px;line-height:1.4;">كاشير برو</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 32px 8px 32px;" align="center">
              <h1 style="margin:0;color:#0b1220;font-size:21px;font-weight:800;">${title}</h1>
              <p style="margin:10px 0 0 0;color:#64748b;font-size:14px;line-height:1.7;">
                ${subtitle ?? "استخدم رمز التحقق التالي لإكمال العملية. الرمز صالح لمدة دقيقتين فقط."}
              </p>
            </td>
          </tr>

          <!-- OTP box -->
          <tr>
            <td style="padding:24px 32px 8px 32px;" align="center">
              <div style="display:inline-block;background-color:#ecfdf7;border:1.5px dashed #17b190;border-radius:14px;padding:16px 36px;">
                <span style="font-family:'Courier New',monospace;font-size:32px;font-weight:bold;letter-spacing:10px;color:#0b4c40;">${code}</span>
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 32px 32px 32px;" align="center">
              <p style="margin:0;color:#94a3b8;font-size:12.5px;line-height:1.8;">
                لم تطلب هذا الرمز؟ يمكنك تجاهل هذه الرسالة بأمان، لن يتم إجراء أي تغيير على حسابك.
              </p>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding:0 32px;">
              <div style="border-top:1px solid #eef2f6;"></div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:24px 32px 28px 32px;" align="center">
              ${socials ? `<div style="margin-bottom:16px;">${socials}</div>` : ""}
              <p style="margin:0;color:#cbd5e1;font-size:11px;">نظام كاشير برو لإدارة المبيعات والمخزون</p>
              <p style="margin:6px 0 0 0;color:#e2e8f0;font-size:10.5px;">Developed by Pierre Emad</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};
