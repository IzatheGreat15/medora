
INSERT INTO public.email_templates (
    clinic_id,
    code,
    name,
    description,
    subject,
    body,
    is_active
)
VALUES (
    NULL,
    'booking_declined',
    'Booking Declined',
    'Sent to patients when their appointment request has been declined by the clinic.',
    'Update on Your Appointment Request at {{clinic_name}}',
    $email$
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>Your appointment request update</title>
</head>

<body style="margin:0; padding:0; background-color:#F3F6F3; font-family:Arial, Helvetica, sans-serif; color:#34483A;">

    <!-- Preheader -->
    <div style="display:none; max-height:0; overflow:hidden; opacity:0; color:transparent;">
        Your appointment request at {{clinic_name}} has been declined. You can book another appointment.
    </div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
        style="background-color:#F3F6F3; padding:32px 12px;">
        <tr>
            <td align="center">

                <!-- Email container -->
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                    style="max-width:600px; background-color:#FFFFFF; border-radius:12px; overflow:hidden;">

                    <!-- Clinic branding -->
                    <tr>
                        <td align="center" style="padding:28px 24px 20px;">

                            <img
                                src="{{clinic_logo_url}}"
                                alt="{{clinic_name}}"
                                width="150"
                                style="display:block; max-width:150px; max-height:70px; width:auto; height:auto; border:0; margin:0 auto 8px;"
                            >

                            <p style="margin:0; font-size:13px; line-height:20px; color:#7A897E;">
                                Your smile, our priority
                            </p>

                        </td>
                    </tr>

                    <!-- Header image -->
                    <tr>
                        <td>
                            <img
                                src="{{clinic_header_image_url}}"
                                alt="{{clinic_name}} dental clinic"
                                width="600"
                                style="display:block; width:100%; max-width:600px; height:auto; border:0;"
                            >
                        </td>
                    </tr>

                    <!-- Main content -->
                    <tr>
                        <td style="padding:32px 28px 24px;">

                            <!-- Declined badge -->
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                                style="margin-bottom:20px;">
                                <tr>
                                    <td style="background-color:#FDF1E8; border-radius:30px; padding:8px 14px;">
                                        <span style="font-size:12px; line-height:16px; font-weight:bold; color:#A65B35;">
                                            &#10005; APPOINTMENT DECLINED
                                        </span>
                                    </td>
                                </tr>
                            </table>

                            <h1 style="margin:0 0 16px; font-size:27px; line-height:36px; font-weight:700; color:#263A2D;">
                                Your appointment request was declined
                            </h1>

                            <p style="margin:0 0 14px; font-size:15px; line-height:24px; color:#53645A;">
                                Hi {{patient_name}},
                            </p>

                            <p style="margin:0 0 24px; font-size:15px; line-height:24px; color:#53645A;">
                                Unfortunately, <strong>{{clinic_name}}</strong> is unable to accommodate your requested appointment.
                                We're sorry for the inconvenience. We'd still love to assist you and hope you'll consider booking another appointment with us.
                            </p>

                            <!-- Clinic rejection reason -->
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                                style="margin-bottom:24px; background-color:#FFF8F4; border:1px solid #F3DFD5; border-radius:10px;">
                                <tr>
                                    <td style="padding:16px 20px;">
                                        <p style="margin:0 0 6px; font-size:13px; font-weight:bold; color:#A65B35;">
                                            Reason for decline
                                        </p>
                                        <p style="margin:0; font-size:14px; line-height:22px; color:#53645A;">
                                            {{clinic_reject_reason}}
                                        </p>
                                    </td>
                                </tr>
                            </table>

                            <!-- Appointment details -->
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                                style="background-color:#F5F8F5; border:1px solid #E4EBE5; border-radius:10px;">

                                <tr>
                                    <td colspan="2" style="padding:20px 20px 12px;">
                                        <h2 style="margin:0; font-size:16px; line-height:22px; color:#34483A;">
                                            Appointment Details
                                        </h2>
                                    </td>
                                </tr>

                                <!-- Booking date -->
                                <tr>
                                    <td width="35%" style="padding:9px 20px; font-size:13px; color:#78857B;">
                                        Date
                                    </td>
                                    <td style="padding:9px 20px; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                        {{appointment_date}}
                                    </td>
                                </tr>

                                <!-- Branch -->
                                <tr>
                                    <td width="35%" style="padding:9px 20px; font-size:13px; color:#78857B;">
                                        Branch
                                    </td>
                                    <td style="padding:9px 20px; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                        {{branch_name}}
                                    </td>
                                </tr>

                                <!-- Address -->
                                <tr>
                                    <td width="35%" style="padding:9px 20px 20px; font-size:13px; color:#78857B; vertical-align:top;">
                                        Address
                                    </td>
                                    <td style="padding:9px 20px 20px; font-size:13px; font-weight:bold; line-height:20px; color:#34483A; text-align:right;">
                                        {{branch_address}}
                                    </td>
                                </tr>

                                <!-- Repeatable services -->
                                <!-- each services -->
                                <tr>
                                    <td colspan="2" style="padding:16px 20px 6px;">
                                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                                            style="border-top:1px solid #E1E9E2;">

                                            <tr>
                                                <td colspan="2" style="padding:14px 0 10px;">
                                                    <strong style="font-size:14px; line-height:20px; color:#34483A;">
                                                        {{service_name}}
                                                    </strong>
                                                </td>
                                            </tr>

                                            <tr>
                                                <td width="40%" style="padding:5px 0; font-size:13px; color:#78857B;">
                                                    Doctor
                                                </td>
                                                <td style="padding:5px 0; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                                    {{doctor_name}}
                                                </td>
                                            </tr>

                                            <tr>
                                                <td style="padding:5px 0; font-size:13px; color:#78857B;">
                                                    Duration
                                                </td>
                                                <td style="padding:5px 0; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                                    {{duration}}
                                                </td>
                                            </tr>

                                            <tr>
                                                <td style="padding:5px 0; font-size:13px; color:#78857B;">
                                                    Appointment Time
                                                </td>
                                                <td style="padding:5px 0; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                                    {{appointment_time}}
                                                </td>
                                            </tr>

                                            <tr>
                                                <td style="padding:5px 0 12px; font-size:13px; color:#78857B;">
                                                    Price
                                                </td>
                                                <td style="padding:5px 0 12px; font-size:13px; font-weight:bold; color:#34483A; text-align:right;">
                                                    {{price}}
                                                </td>
                                            </tr>

                                        </table>
                                    </td>
                                </tr>
                                <!-- end each services -->

                            </table>

                            <p style="margin:24px 0 20px; font-size:15px; line-height:24px; color:#53645A;">
                                You can book a new appointment at a time that works for you.
                                If you need help choosing another date or time, please contact our clinic.
                            </p>

                            <!-- Book a new appointment button -->
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                                style="margin:0 auto;">
                                <tr>
                                    <td align="center" bgcolor="#52765E" style="border-radius:8px;">
                                        <a
                                            href="{{booking_url}}"
                                            target="_blank"
                                            style="display:inline-block; padding:14px 28px; font-size:14px; line-height:20px; font-weight:bold; color:#FFFFFF; text-decoration:none; border-radius:8px;"
                                        >
                                            Book a New Appointment
                                        </a>
                                    </td>
                                </tr>
                            </table>

                            <!-- Contact clinic link -->
                            <p style="margin:22px 0 0; font-size:12px; line-height:20px; color:#879188; text-align:center;">
                                Need assistance?
                                <a
                                    href="{{clinic_contact_url}}"
                                    target="_blank"
                                    style="color:#52765E; font-weight:bold; text-decoration:underline;"
                                >
                                    Contact Clinic
                                </a>
                            </p>

                        </td>
                    </tr>

                    <!-- Footer -->
                    <tr>
                        <td style="padding:22px 24px; border-top:1px solid #E9EEE9; text-align:center;">

                            <p style="margin:0 0 6px; font-size:14px; font-weight:bold; color:#52765E;">
                                {{clinic_name}}
                            </p>

                            <p style="margin:0; font-size:12px; line-height:18px; color:#879188;">
                                This email was sent regarding your appointment with {{clinic_name}}.
                            </p>

                            <p style="margin:12px 0 0; font-size:11px; color:#A0AAA2;">
                                Powered by Medora
                            </p>

                        </td>
                    </tr>

                </table>
                <!-- End email container -->

            </td>
        </tr>
    </table>

</body>
</html>
$email$,
    TRUE
)
ON CONFLICT (code)
WHERE clinic_id IS NULL
DO NOTHING;
