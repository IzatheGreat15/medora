
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  Check,
  Clock,
  ImagePlus,
  Mail,
  // MessageSquare,
  Save,
  Upload,
  Users,
  X,
} from "lucide-react";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import CustomSelect from "@/components/shared/CustomSelect";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { ClinicSubscription, getClinicSubscription } from "@/components/settings/actions";
import {
  getClinicSettings,
  saveClinicSettings,
  type ClinicNotificationPreference,
} from "@/components/settings/settings-data-actions";
import { unwrapActionResult } from "@/lib/actions/result";

type NotificationEvent = {
  id: string;
  title: string;
  description: string;
  icon: typeof CalendarCheck;
  email: boolean;
};

type ClinicSettings = {
  clinicName: string;
  logo: string;
};

const initialNotifications: NotificationEvent[] = [
  {
    id: "booking_received",
    title: "Booking received",
    description: "Notify patients when their booking request is received.",
    icon: CalendarCheck,
    email: true,
  },
  {
    id: "booking_confirmed",
    title: "Booking confirmed",
    description: "Notify patients when their appointment is approved.",
    icon: Check,
    email: true,
  },
  {
    id: "booking_cancelled",
    title: "Booking cancelled",
    description: "Notify patients when their appointment is cancelled or declined.",
    icon: CalendarX,
    email: true,
  },
  {
    id: "booking_rescheduled",
    title: "Booking rescheduled",
    description: "Send the updated appointment date and time.",
    icon: CalendarClock,
    email: true,
  },
  {
    id: "appointment_reminder",
    title: "Appointment reminder",
    description: "Remind patients before their scheduled appointment.",
    icon: Bell,
    email: true,
  },
];

const reminderOptions = [
  { label: "1 day before", value: 1 },
  { label: "2 days before", value: 2 },
  { label: "3 days before", value: 3 },
  { label: "7 days before", value: 7 },
];

export default function SettingsPage() {
  const { hasPermission } = usePermissions();
  const canUpdateSettings = hasPermission("clinic_settings.update");

  const [clinicName, setClinicName] = useState("");
  const [logo, setLogo] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [viewAccessDenied, setViewAccessDenied] = useState(false);
  const [notifications, setNotifications] =
    useState<NotificationEvent[]>(initialNotifications);
  const [reminderDays, setReminderDays] = useState(1);
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [planRequestMessage, setPlanRequestMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [clinicEmail, setClinicEmail] = useState("");
  const [clinicPhone, setClinicPhone] = useState("");
  const [clinicWebsiteUrl, setClinicWebsiteUrl] = useState("");
  const [clinicContactUrl, setClinicContactUrl] = useState("");

  const [emailHeaderImage, setEmailHeaderImage] = useState("");
  const [emailHeaderImageFile, setEmailHeaderImageFile] =
    useState<File | null>(null);
  const [removeEmailHeaderImage, setRemoveEmailHeaderImage] =
    useState(false);
  const [emailHeaderImageError, setEmailHeaderImageError] = useState("");

  const emailHeaderFileInputRef = useRef<HTMLInputElement>(null);

  const [subscription, setSubscription] =
    useState<ClinicSubscription | null>(null);

  const [isLoadingSubscription, setIsLoadingSubscription] =
    useState(true);

  const [subscriptionError, setSubscriptionError] =
    useState("");

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const data = unwrapActionResult(await getClinicSettings());
        if (!active) return;

        // Clinic information
        setClinicName(data.clinicName);
        setClinicEmail(data.clinicEmail ?? "");
        setClinicPhone(data.clinicPhone ?? "");
        setClinicWebsiteUrl(data.clinicWebsiteUrl ?? "");
        setClinicContactUrl(data.clinicContactUrl ?? "");

        // Images
        setLogo(data.logo ?? "");
        setEmailHeaderImage(data.emailHeaderImage ?? "");

        // Notifications
        setNotifications((current) =>
          current.map((item) => ({
            ...item,
            email: data.notifications[item.id] ?? item.email,
          })),
        );

        // Appointment reminders
        setReminderDays(data.reminderDays);
        setViewAccessDenied(false);
      } catch (error) {
        console.error("Failed to load clinic settings:", error);

        if (active) {
          setSettingsError(
            error instanceof Error
              ? error.message
              : "Failed to load clinic settings.",
          );
          setViewAccessDenied(true);
        }
      } finally {
        if (active) {
          setIsLoadingSettings(false);
        }
      }
    }

    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    async function loadSubscription() {
      try {
        const data = unwrapActionResult(await getClinicSubscription());
        setSubscription(data);
      } catch (error) {
        console.error("Failed to load subscription:", error);
        setSubscriptionError(
          error instanceof Error
            ? error.message
            : "Failed to load subscription.",
        );
      } finally {
        setIsLoadingSubscription(false);
      }
    }

    loadSubscription();
  }, []);

  useEffect(() => {
    return () => {
      if (logo.startsWith("blob:")) {
        URL.revokeObjectURL(logo);
      }
    };
  }, [logo]);

  useEffect(() => {
    return () => {
      if (emailHeaderImage.startsWith("blob:")) {
        URL.revokeObjectURL(emailHeaderImage);
      }
    };
  }, [emailHeaderImage]);

  const reminderEnabled =
    notifications.find((item) => item.id === "appointment_reminder")
      ?.email ?? false;

  function handleLogoChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setLogoError("");

    if (!file.type.startsWith("image/")) {
      setLogoError("Please select an image file.");
      event.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setLogoError("The logo must be 2 MB or smaller.");
      event.target.value = "";
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setLogo(previewUrl);
    setLogoFile(file);
    setRemoveLogo(false);
    setMessage("");
  }

  function handleEmailHeaderImageChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setEmailHeaderImageError("");
    setMessage("");

    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setEmailHeaderImageError(
        "Please upload a PNG, JPG, or WebP image.",
      );
      event.target.value = "";
      return;
    }

    const maxFileSize = 2 * 1024 * 1024;

    if (file.size > maxFileSize) {
      setEmailHeaderImageError(
        "Image size must not exceed 2 MB.",
      );
      event.target.value = "";
      return;
    }

    // Create a temporary preview. The actual File is uploaded
    // when the clinic settings are saved.
    const previewUrl = URL.createObjectURL(file);

    setEmailHeaderImage(previewUrl);
    setEmailHeaderImageFile(file);
    setRemoveEmailHeaderImage(false);
  }

  function toggleEmail(eventId: string) {
    setNotifications((current) =>
      current.map((item) =>
        item.id === eventId
          ? { ...item, email: !item.email }
          : item,
      ),
    );
    setMessage("");
  }

  async function handleSave() {
    setIsSaving(true);
    setMessage("");
    setSettingsError("");

    try {
      const preferences: ClinicNotificationPreference = Object.fromEntries(
        notifications.map((item) => [item.id, item.email]),
      );

      const result = unwrapActionResult(await saveClinicSettings({
        clinicName,
        clinicEmail,
        clinicPhone,
        clinicWebsiteUrl,
        clinicContactUrl,
        notifications: preferences,
        reminderDays,

        // Clinic logo
        logoFile,
        removeLogo,

        // Email header image
        emailHeaderImageFile,
        removeEmailHeaderImage,
      }));

      // Update clinic information
      setLogo(result.logo ?? "");
      setEmailHeaderImage(result.emailHeaderImage ?? "");

      // Reset logo upload state
      setLogoFile(null);
      setRemoveLogo(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      // Reset email header image upload state
      setEmailHeaderImageFile(null);
      setRemoveEmailHeaderImage(false);
      setEmailHeaderImageError("");

      if (emailHeaderFileInputRef.current) {
        emailHeaderFileInputRef.current.value = "";
      }

      setMessage("Your clinic settings have been saved.");
    } catch (error) {
      console.error("Failed to save clinic settings:", error);

      setSettingsError(
        error instanceof Error
          ? error.message
          : "Failed to save clinic settings.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full space-y-6">
      {/* Page heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#173F35] sm:text-3xl">
            Settings
          </h1>
          <p className="mt-1 text-sm text-[#53645D]">
            Manage your clinic information, notifications, and staff.
          </p>
        </div>

        {!viewAccessDenied && canUpdateSettings && (
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isLoadingSettings}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#176B55] px-5 text-sm font-semibold text-white transition hover:bg-[#173F35] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save size={17} />
            {isSaving ? "Saving..." : "Save changes"}
          </button>
        )}
      </div>

      {!viewAccessDenied && !canUpdateSettings && !isLoadingSettings && (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-[#F7F9F6] px-4 py-3 text-sm text-[#53645D]"
        >
          You have read-only access to clinic settings.
        </div>
      )}

      {message && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[#B9DCC8] bg-[#DDF3E7] p-4 text-sm text-[#173F35]"
        >
          <Check size={18} className="mt-0.5 shrink-0" />
          <p>{message}</p>
        </div>
      )}

      {viewAccessDenied ? (
        <div
          role="alert"
          className="rounded-2xl border border-slate-200 bg-white p-10 text-center"
        >
          <h2 className="text-lg font-semibold text-[#173F35]">
            Access Restricted
          </h2>
          <p className="mt-2 text-sm text-slate-600">{settingsError}</p>
        </div>
      ) : (
        <>
          {settingsError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {settingsError}
            </div>
          )}

      {/* Clinic information */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-start gap-3 border-b border-slate-100 p-5 sm:p-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
            <Building2 size={21} />
          </div>

          <div>
            <h2 className="font-semibold text-[#173F35]">
              Clinic information
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Manage your clinic profile and how your clinic appears to patients.
            </p>
          </div>
        </div>

        {isLoadingSettings ? (
          <div className="flex min-h-[350px] items-center justify-center">
            <LoadingSpinner
              label="Loading clinic information..."
              className="flex-col text-sm text-slate-500"
              size={32}
            />
          </div>
        ) : (
          <div className="space-y-8 p-5 sm:p-6">

          {/* 1. Clinic identity */}
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[#173F35]">
                Clinic identity
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Your clinic's name and branding.
              </p>
            </div>

            {/* Clinic logo */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-[#F7F9F6]">
                {logo ? (
                  <img
                    src={logo}
                    alt="Clinic logo preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ImagePlus size={30} className="text-[#82A995]" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#173F35]">
                  Clinic logo
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Used on your booking page and patient notifications.
                </p>
                {canUpdateSettings && (
                  <>
                    <p className="mt-1 text-xs text-slate-400">
                      PNG, JPG, or WebP · Maximum 2 MB
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoChange}
                        className="hidden"
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-[#173F35] transition hover:bg-slate-50"
                      >
                        <Upload size={16} />
                        Upload logo
                      </button>

                      {logo && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogo("");
                            setLogoFile(null);
                            setRemoveLogo(true);
                            if (fileInputRef.current) {
                              fileInputRef.current.value = "";
                            }
                            setMessage("");
                          }}
                          className="text-sm font-medium text-slate-500 transition hover:text-red-600"
                        >
                          Remove logo
                        </button>
                      )}
                    </div>
                  </>
                )}

                {logoError && (
                  <p role="alert" className="mt-2 text-sm text-red-600">
                    {logoError}
                  </p>
                )}
              </div>
            </div>

            {/* Clinic name */}
            <div className="max-w-xl space-y-2">
              <label
                htmlFor="clinicName"
                className="block text-sm font-semibold text-[#173F35]"
              >
                Clinic name
              </label>
              <input
                id="clinicName"
                type="text"
                value={clinicName}
                disabled={!canUpdateSettings}
                onChange={(event) => {
                  setClinicName(event.target.value);
                  setMessage("");
                }}
                placeholder="Enter your clinic name"
                maxLength={120}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* 2. Contact information */}
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#173F35]">
                Contact information
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                How patients can reach your clinic.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="clinicEmail"
                  className="block text-sm font-semibold text-[#173F35]"
                >
                  Contact email
                </label>
                <input
                  id="clinicEmail"
                  type="email"
                  value={clinicEmail}
                  disabled={!canUpdateSettings}
                  onChange={(event) => {
                    setClinicEmail(event.target.value);
                    setMessage("");
                  }}
                  placeholder="clinic@example.com"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="clinicPhone"
                  className="block text-sm font-semibold text-[#173F35]"
                >
                  Phone number
                </label>
                <input
                  id="clinicPhone"
                  type="tel"
                  value={clinicPhone}
                  disabled={!canUpdateSettings}
                  onChange={(event) => {
                    setClinicPhone(event.target.value);
                    setMessage("");
                  }}
                  placeholder="+63 9XX XXX XXXX"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* 3. Online presence */}
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#173F35]">
                Online presence
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Add links where patients can learn more or contact your clinic.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="clinicWebsite"
                  className="block text-sm font-semibold text-[#173F35]"
                >
                  Website URL
                </label>
                <input
                  id="clinicWebsite"
                  type="url"
                  value={clinicWebsiteUrl}
                  disabled={!canUpdateSettings}
                  onChange={(event) => {
                    setClinicWebsiteUrl(event.target.value);
                    setMessage("");
                  }}
                  placeholder="https://yourclinic.com"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="clinicContactUrl"
                  className="block text-sm font-semibold text-[#173F35]"
                >
                  Contact page URL
                </label>
                <input
                  id="clinicContactUrl"
                  type="url"
                  value={clinicContactUrl}
                  disabled={!canUpdateSettings}
                  onChange={(event) => {
                    setClinicContactUrl(event.target.value);
                    setMessage("");
                  }}
                  placeholder="https://yourclinic.com/contact"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* 4. Email branding */}
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#173F35]">
                Email branding
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Customize the appearance of email notifications sent to your patients.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-[#173F35]">
                  Email header image
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  A wide branded image displayed at the top of your clinic's emails.
                </p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#F7F9F6]">
                {emailHeaderImage ? (
                  <img
                    src={emailHeaderImage}
                    alt="Email header preview"
                    className="h-36 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-36 flex-col items-center justify-center gap-2">
                    <ImagePlus size={30} className="text-[#82A995]" />
                    <p className="text-sm text-slate-500">
                      No email header image uploaded
                    </p>
                  </div>
                )}
              </div>

              <input
                ref={emailHeaderFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleEmailHeaderImageChange}
                className="hidden"
              />

              {canUpdateSettings && (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => emailHeaderFileInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-[#173F35] transition hover:bg-slate-50"
                    >
                      <Upload size={16} />
                      Upload header image
                    </button>

                    {emailHeaderImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmailHeaderImage("");
                          setEmailHeaderImageFile(null);
                          setRemoveEmailHeaderImage(true);

                          if (emailHeaderFileInputRef.current) {
                            emailHeaderFileInputRef.current.value = "";
                          }

                          setMessage("");
                        }}
                        className="text-sm font-medium text-slate-500 transition hover:text-red-600"
                      >
                        Remove image
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-400">
                    PNG, JPG, or WebP · Maximum 2 MB · Recommended landscape image
                  </p>
                </>
              )}

              {emailHeaderImageError && (
                <p role="alert" className="text-sm text-red-600">
                  {emailHeaderImageError}
                </p>
              )}
            </div>
          </div>

          </div>
        )}
      </section>

      {/* Notification settings */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-start gap-3 border-b border-slate-100 p-5 sm:p-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
            <Bell size={21} />
          </div>

          <div>
            <h2 className="font-semibold text-[#173F35]">
              Notification settings
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Choose how patients receive appointment updates.
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {/* Channel headings */}
          {/* <div className="grid grid-cols-[minmax(0,1fr)_64px_100px] items-center gap-2 border-b border-slate-100 px-2 pb-3 sm:grid-cols-[minmax(0,1fr)_88px_120px] sm:gap-4 sm:px-3"> */}
          <div className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-2 border-b border-slate-100 px-2 pb-3 sm:grid-cols-[minmax(0,1fr)_88px] sm:gap-4 sm:px-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Notification event
            </span>
            <span className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400">
              Email
            </span>
            {/* <span className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400">
              SMS
            </span> */}
          </div>

          <div className="divide-y divide-slate-100">
            {notifications.map((item) => {
              const Icon = item.icon;
              const isReminder = item.id === "appointment_reminder";

              return (
                <div key={item.id}>
                  {/* <div className="grid grid-cols-[minmax(0,1fr)_64px_100px] items-center gap-2 px-2 py-4 sm:grid-cols-[minmax(0,1fr)_88px_120px] sm:gap-4 sm:px-3"> */}
                  <div className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-2 px-2 py-4 sm:grid-cols-[minmax(0,1fr)_88px] sm:gap-4 sm:px-3">
                    <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDF3E7] text-[#176B55]">
                        <Icon size={18} />
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#173F35]">
                          {item.title}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-slate-500 sm:text-sm">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    {/* Email switch */}
                    <div className="flex justify-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.email}
                        aria-label={`${item.title}: email notifications`}
                        disabled={!canUpdateSettings}
                        onClick={() => toggleEmail(item.id)}
                        className={`relative h-6 w-11 shrink-0 rounded-full transition focus:outline-none focus:ring-2 focus:ring-[#82A995] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${item.email ? "bg-[#176B55]" : "bg-slate-200"
                          }`}
                      >
                        <span
                          className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-all ${item.email ? "left-6" : "left-1"
                            }`}
                        />
                      </button>
                    </div>

                    {/* <div className="flex justify-center">
                      <span className="rounded-md bg-slate-100 px-2 py-1.5 text-center text-[10px] font-medium leading-tight text-slate-500 sm:text-xs">
                        Coming soon
                      </span>
                    </div> */}
                  </div>

                  {/* Reminder timing */}
                  {isReminder && reminderEnabled && (
                    <div className="mb-4 ml-0 rounded-xl border border-[#DDECE2] bg-[#F7F9F6] p-4 sm:ml-12">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#176B55]">
                          <Clock size={18} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor="reminderDays"
                            className="block text-sm font-semibold text-[#173F35]"
                          >
                            Send reminder
                          </label>
                          <p className="mt-1 text-xs leading-5 text-slate-500">
                            Choose how far in advance to email the patient.
                          </p>

                          <CustomSelect
                              id="reminderDays"
                              value={reminderDays}
                              disabled={!canUpdateSettings}
                              onValueChange={(value) => {
                                setReminderDays(Number(value));
                                setMessage("");
                              }}
                              containerClassName="mt-3 max-w-xs"
                              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 pr-10 text-sm text-slate-700 outline-none focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                          >
                              {reminderOptions.map((option) => (
                                <option
                                  key={option.value}
                                  value={option.value}
                                >
                                  {option.label}
                                </option>
                              ))}
                          </CustomSelect>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            <MessageSquare size={16} className="mt-0.5 shrink-0" />
            <p>
              SMS notifications are planned for a future release. Email
              preferences can be configured here.
            </p>
          </div> */}
        </div>
      </section>

      {/* Current subscription plan */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="space-y-5 p-5 sm:p-6">
          {isLoadingSubscription ? (
            <div className="flex justify-center rounded-2xl border border-slate-200 p-5 text-sm text-slate-500">
              <LoadingSpinner label="Loading subscription..." />
            </div>
          ) : subscriptionError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600"
            >
              {subscriptionError}
            </div>
          ) : subscription?.plan ? (
            <>
              {/* Current plan */}
              <div className="flex flex-col gap-4 rounded-2xl border border-[#DDECE2] bg-[#F7F9F6] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[#53645D]">
                    Current plan
                  </p>

                  <h3 className="mt-1 text-2xl font-bold tracking-tight text-[#173F35]">
                    {subscription.plan.name}
                  </h3>

                  <p className="mt-1 text-sm text-[#53645D]">
                    {subscription.plan.description}
                  </p>
                </div>

                <div className="sm:text-right">
                  <p className="text-3xl font-bold tracking-tight text-[#173F35]">
                    ₱{Number(subscription.plan.price).toLocaleString("en-PH")}
                    <span className="text-sm font-medium text-[#53645D]">
                      {" "}/ {subscription.plan.billing_interval}
                    </span>
                  </p>

                  <p className="mt-1 text-xs text-[#53645D]">
                    Billed {subscription.plan.billing_interval}
                  </p>
                </div>
              </div>

              {/* Plan limits */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDF3E7] text-[#176B55]">
                    <Users size={18} />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Doctor limit
                    </p>

                    <p className="mt-1 font-semibold text-[#173F35]">
                      {subscription.plan.max_doctors === -1
                        ? "Unlimited doctors"
                        : `Up to ${subscription.plan.max_doctors} doctors`}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDF3E7] text-[#176B55]">
                    <Building2 size={18} />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Branch limit
                    </p>

                    <p className="mt-1 font-semibold text-[#173F35]">
                      {subscription.plan.max_branches === -1
                        ? "Unlimited branches"
                        : `${subscription.plan.max_branches} ${subscription.plan.max_branches === 1
                          ? "branch"
                          : "branches"
                        }`}
                    </p>
                  </div>
                </div>
              </div>

              {/* Plan features */}
              {Array.isArray(subscription.plan.features) &&
                subscription.plan.features.length > 0 && (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <p className="text-sm font-semibold text-[#173F35]">
                      Included features
                    </p>

                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {subscription.plan.features.map(
                        (feature: string, index: number) => (
                          <li
                            key={index}
                            className="flex items-start gap-2 text-sm text-slate-600"
                          >
                            <Check
                              size={16}
                              className="mt-0.5 shrink-0 text-[#176B55]"
                            />
                            {feature}
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}

            </>
          ) : (
            <div className="rounded-xl border border-slate-200 p-4 text-sm text-slate-500">
              No subscription plan is assigned to this clinic.
            </div>
          )}
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Want to change your subscription plan? Contact us for help.
            </p>
            <a
              href="mailto:meitanteistudios@gmail.com"
              className="inline-flex items-center justify-center rounded-xl border border-[#176B55] px-4 py-2 text-sm font-semibold text-[#176B55] transition hover:bg-[#F0F7F2] focus:outline-none focus:ring-2 focus:ring-[#82A995] focus:ring-offset-2"
            >
              Contact us to change your plan
            </a>
          </div>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
