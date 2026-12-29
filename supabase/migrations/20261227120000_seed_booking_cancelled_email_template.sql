-- Global default template for the booking_cancelled patient email.
-- SPI-free: logistics only (no patient phone, notes, or reasons).
INSERT INTO public.email_templates (
    clinic_id,
    code,
    name,
    description,
    subject,
    body,
    is_active
)
SELECT
    NULL,
    'booking_cancelled',
    'Booking Cancelled',
    'Sent to patients when their appointment has been cancelled.',
    'Your Appointment at {{clinic_name}} Has Been Cancelled',
    $email$
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>Your appointment has been cancelled</title>
</head>

<body style="margin:0; padding:0; background-color:#F3F6F3; font-family:Arial, Helvetica, sans-serif; color:#34483A;">

    <div style="display:none; max-height:0; overflow:hidden; opacity:0; color:transparent;">
        Your appointment at {{clinic_name}} has been cancelled. You can book another appointment anytime.
    </div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
        style="background-color:#F3F6F3; padding:32px 12px;">
        <tr>
            <td align="center">

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                    style="max-width:600px; background-color:#FFFFFF; border-radius:12px; overflow:hidden;">

                    <tr>
                        <td align="center" style="padding:28px 24px 20px;">
                            <img
                                src="{{clinic_logo_url}}"
                                alt="{{clinic_name}}"
                                width="150"
                                style="display:block; max-width:150px; max-height:70px; width:auto; height:auto; border:0; margin:0 auto 8px;"
                            >
                        </td>
                    </tr>

                    <tr>
                        <td style="padding:8px 32px 8px;">
                            <h1 style="margin:0 0 12px; font-size:22px; line-height:30px; color:#1F3A2B;">
                                Your appointment has been cancelled
                            </h1>
                            <p style="margin:0 0 16px; font-size:15px; line-height:24px;">
                                Hi {{patient_name}}, this confirms that your appointment at
                                <strong>{{clinic_name}}</strong> has been cancelled.
                            </p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding:0 32px 8px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                                style="background-color:#F3F6F3; border-radius:8px;">
                                <tr>
                                    <td style="padding:16px 20px; font-size:14px; line-height:22px;">
                                        <strong>Cancelled appointment</strong><br>
                                        Date: {{appointment_date}}<br>
                                        Branch: {{branch_name}}<br>
                                        Address: {{branch_address}}
                                        <!-- each services -->
                                        <br><br>
                                        <strong>{{service_name}}</strong><br>
                                        {{appointment_time}} with {{doctor_name}} ({{duration}})
                                        <!-- end each services -->
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding:16px 32px 28px;">
                            <p style="margin:0; font-size:14px; line-height:22px; color:#5E7064;">
                                You are welcome to
                                <a href="{{booking_url}}" target="_blank" style="color:#52765E; font-weight:bold;">book another appointment</a>
                                whenever it suits you.
                                If you did not request this cancellation, please contact {{clinic_name}}.
                            </p>
                        </td>
                    </tr>

                </table>

            </td>
        </tr>
    </table>
</body>
</html>
$email$,
    TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM public.email_templates
    WHERE clinic_id IS NULL
      AND code = 'booking_cancelled'
);
