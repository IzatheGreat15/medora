"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { Editor as TinyMCEEditor } from "tinymce";

import EmailTemplateEditForm from "@/components/settings/email-templates/EmailTemplateEditForm";
import EmailTemplatePreview from "@/components/settings/email-templates/EmailTemplatePreview";
import EmailTemplateTags from "@/components/settings/email-templates/EmailTemplateTags";

import {
  getClinicEmailTemplateByCode,
  saveClinicEmailTemplate,
  type ClinicEmailBranding,
  type ClinicEmailTemplateDetails,
} from "@/components/settings/settings-data-actions";
import Toast, { ToastType } from "@/components/shared/Toast";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { unwrapActionResult } from "@/lib/actions/result";

export default function EmailTemplatePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canUpdateTemplate = hasPermission("email_template.update");

  const code = params.code;

  const [template, setTemplate] =
    useState<ClinicEmailTemplateDetails | null>(null);

  const [clinic, setClinic] =
    useState<ClinicEmailBranding | null>(null);

  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [showTags, setShowTags] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    type: ToastType;
  } | null>(null);

  const editorRef = useRef<TinyMCEEditor | null>(null);

  // --------------------------------------------------
  // LOAD EMAIL TEMPLATE + CLINIC BRANDING
  // --------------------------------------------------

  useEffect(() => {
    let isMounted = true;

    async function loadTemplate() {
      try {
        setLoading(true);
        setError(null);

        const result = unwrapActionResult(await getClinicEmailTemplateByCode(code));

        if (!result) {
          throw new Error("Email template not found.");
        }

        if (!isMounted) return;

        setTemplate(result.template);
        setClinic(result.clinic);

        setSubject(result.template.subject);
        setBody(result.template.body);
      } catch (err) {
        if (!isMounted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Failed to load email template."
        );
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    if (code) {
      loadTemplate();
    }

    return () => {
      isMounted = false;
    };
  }, [code]);

  // --------------------------------------------------
  // INSERT TEMPLATE VARIABLE INTO TINYMCE
  // --------------------------------------------------

  const handleInsertTag = useCallback((tag: string) => {
    const editor = editorRef.current;

    if (!editor) return;

    editor.focus();
    editor.insertContent(tag);
  }, []);

  // --------------------------------------------------
  // SAVE EMAIL TEMPLATE
  // --------------------------------------------------

  const handleSave = async () => {
    if (!template || saving) return;

    try {
      setSaving(true);
      setToast(null);

      const savedTemplate = unwrapActionResult(await saveClinicEmailTemplate({
        code: template.code,
        subject,
        body,
      }));

      setTemplate(savedTemplate);
      setSubject(savedTemplate.subject);
      setBody(savedTemplate.body);

      setToast({
        message: "Email template saved successfully.",
        type: "success",
      });
    } catch (err) {
      setToast({
        message:
          err instanceof Error
            ? err.message
            : "Failed to save email template.",
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // LOADING STATE
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center text-sm text-gray-500">
        <LoadingSpinner label="Loading email template..." />
      </div>
    );
  }

  // --------------------------------------------------
  // ERROR STATE
  // --------------------------------------------------

  if (error && (!template || !clinic)) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6"
      >
        <h2 className="font-semibold text-red-700">
          Unable to load email template
        </h2>

        <p className="mt-2 text-sm text-red-600">
          {error}
        </p>

        <button
          type="button"
          onClick={() => router.back()}
          className="mt-4 text-sm font-medium text-red-700 hover:underline"
        >
          Go back
        </button>
      </div>
    );
  }

  if (!template || !clinic) return null;

  // --------------------------------------------------
  // PAGE
  // --------------------------------------------------

  return (
    <div className="space-y-6">

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-semibold text-gray-900">
            {template.name}

            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${template.is_active
                  ? "bg-green-100 text-green-700"
                  : "bg-gray-100 text-gray-600"
                }`}
            >
              {template.is_active ? "Active" : "Inactive"}
            </span>
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            {template.description || template.code}
          </p>
        </div>

        {canUpdateTemplate ? (
          <div className="flex items-center gap-3">
            {/* Template Tags Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowTags((prev) => !prev)}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition ${showTags
                    ? "border-[#176B55] bg-[#EAF4F0] text-[#176B55]"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                  }`}
                title="Available template tags"
                aria-label="Available template tags"
                aria-expanded={showTags}
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20.59 13.41 11 3.83V3H4v7h.83l9.58 9.59a2 2 0 0 0 2.83 0l3.35-3.35a2 2 0 0 0 0-2.83Z" />
                  <circle cx="7.5" cy="7.5" r="1" />
                </svg>
              </button>

              {showTags && (
                <>
                  {/* Click outside overlay */}
                  <button
                    type="button"
                    aria-label="Close template tags"
                    className="fixed inset-0 z-30 cursor-default"
                    onClick={() => setShowTags(false)}
                  />

                  {/* Dropdown */}
                  <div className="absolute right-0 top-14 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">
                          Template Tags
                        </h3>
                        <p className="mt-0.5 text-xs text-gray-500">
                          Click a tag to insert it into your email.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowTags(false)}
                        className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                        aria-label="Close"
                      >
                        <svg
                          className="h-4 w-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="m18 6-12 12M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    <div className="max-h-[420px] overflow-y-auto p-3">
                      <EmailTemplateTags
                        onInsert={(tag) => {
                          handleInsertTag(tag);
                          setShowTags(false);
                        }}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Save Button */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#176B55] px-5 text-sm font-semibold text-white transition hover:bg-[#125642] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <LoadingSpinner label="Saving email template..." size={16} />
              ) : (
                "Save Changes"
              )}
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            Read-only access
          </span>
        )}
      </div>

      {/* Three-column editor */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">

        {/* 1. Email Template Form */}
        <EmailTemplateEditForm
          subject={subject}
          body={body}
          disabled={!canUpdateTemplate}
          onSubjectChange={setSubject}
          onBodyChange={setBody}
          onEditorReady={(editor) => {
            editorRef.current = editor;
          }}
        />

        {/* 2. Live Email Preview */}
        <EmailTemplatePreview
          subject={subject}
          body={body}
          clinic={clinic}
        />
      </div>
    </div>
  );
}
