import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import { actionFail, actionOk } from "@/tests/helpers/action-result";
import { DEFAULT_ACTION_ERROR_MESSAGE } from "@/lib/actions/result";
import type { AuditLogEntry, AuditLogPage } from "@/lib/audit-logs/types";

const replace = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/settings/audit-logs",
  useSearchParams: () => searchParams,
}));

vi.mock("@/app/(dashboard)/settings/audit-logs/actions", () => ({
  getAuditLogs: vi.fn(),
  exportAuditLogs: vi.fn(),
}));

import * as auditActions from "@/app/(dashboard)/settings/audit-logs/actions";
import AuditLogsSection from "@/components/settings/audit-logs/AuditLogsSection";

const ownerEntry: AuditLogEntry = {
  id: "e1",
  createdAt: "2027-01-04T02:00:00Z",
  action: "update",
  recordType: "branches",
  recordId: "branch-1",
  changes: { old: { address: "1 Old St" }, new: { address: "2 New St" } },
  viaAdminOverride: false,
  actor: { name: "Olivia Reyes", badge: "Owner", clinicName: "Sunrise Dental" },
};
const publicEntry: AuditLogEntry = {
  id: "e2",
  createdAt: "2027-01-04T01:00:00Z",
  action: "update",
  recordType: "bookings",
  recordId: "booking-1",
  changes: { columns: ["patient_notes", "patient_phone"] },
  viaAdminOverride: false,
  actor: { name: "Public booking", badge: null, clinicName: null },
};
const adminEntry: AuditLogEntry = {
  id: "e3",
  createdAt: "2027-01-04T00:00:00Z",
  action: "context_switch",
  recordType: "clinics",
  recordId: "clinic-1",
  changes: null,
  viaAdminOverride: true,
  actor: { name: "Pia Admin", badge: "Platform admin", clinicName: null },
};

function page(overrides: Partial<AuditLogPage> = {}): AuditLogPage {
  return {
    entries: [ownerEntry, publicEntry, adminEntry],
    page: 1,
    pageSize: 50,
    total: 3,
    actorOptions: [{ value: "staff-1", label: "Olivia Reyes" }],
    ...overrides,
  };
}

const lastGetCall = () => vi.mocked(auditActions.getAuditLogs).mock.calls.at(-1)?.[0];
const lastUrlParams = () =>
  new URL(String(replace.mock.calls.at(-1)?.[0]), "http://localhost").searchParams;
const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("AuditLogsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    vi.mocked(auditActions.getAuditLogs).mockResolvedValue(actionOk(page()));
  });

  afterEach(() => {
    cleanup();
  });

  it("S3.4.1:T12 [OK] — renders entries with Manila time, actor, action and record labels, and expands change details", async () => {
    const user = userEvent.setup();
    render(<AuditLogsSection />, ["audit_log.view"]);

    await screen.findByRole("table");
    expect(screen.getByText("3 entries")).toBeInTheDocument();

    const [ownerRow, publicRow, adminRow] = bodyRows();
    expect(within(ownerRow).getByText("Jan 4, 2027, 10:00 AM")).toBeInTheDocument();
    expect(within(ownerRow).getByText("Owner")).toBeInTheDocument();
    expect(within(ownerRow).getByText("Sunrise Dental")).toBeInTheDocument();
    expect(within(ownerRow).getByText("Updated")).toBeInTheDocument();
    expect(within(ownerRow).getByText("Branch")).toBeInTheDocument();
    expect(within(ownerRow).getByText("branch-1")).toBeInTheDocument();
    expect(within(publicRow).getByText("Public booking")).toBeInTheDocument();
    expect(within(adminRow).getByText("Pia Admin")).toBeInTheDocument();
    expect(within(adminRow).getByText("Platform admin")).toBeInTheDocument();
    expect(within(adminRow).getByText("Admin accessed clinic")).toBeInTheDocument();

    await user.click(within(ownerRow).getByRole("button", { name: /show changes/i }));
    expect(screen.getByText("address: 1 Old St → 2 New St")).toBeInTheDocument();

    await user.click(within(publicRow).getByRole("button", { name: /show changes/i }));
    expect(
      screen.getByText("Changed fields: patient_notes, patient_phone"),
    ).toBeInTheDocument();
  });

  it("S3.4.1:T13 [OK] — paginates with Next and Previous and shows the empty state", async () => {
    const user = userEvent.setup();
    vi.mocked(auditActions.getAuditLogs)
      .mockResolvedValueOnce(actionOk(page({ total: 120 })))
      .mockResolvedValueOnce(actionOk(page({ total: 120, page: 2 })))
      .mockResolvedValueOnce(actionOk(page({ total: 120 })));
    render(<AuditLogsSection />, ["audit_log.view"]);

    await screen.findByText("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3");
    expect(lastGetCall()).toMatchObject({ page: 2 });
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText("Page 1 of 3");
    expect(lastGetCall()).toMatchObject({ page: 1 });

    cleanup();
    searchParams = new URLSearchParams("page=3");
    vi.mocked(auditActions.getAuditLogs).mockResolvedValueOnce(
      actionOk(page({ total: 120, page: 3 })),
    );
    render(<AuditLogsSection />, ["audit_log.view"]);
    await screen.findByText("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    cleanup();
    searchParams = new URLSearchParams();
    vi.mocked(auditActions.getAuditLogs).mockResolvedValueOnce(
      actionOk(page({ entries: [], total: 0 })),
    );
    render(<AuditLogsSection />, ["audit_log.view"]);
    expect(await screen.findByText("No audit entries yet.")).toBeInTheDocument();
  });

  it("S3.4.1:T14 [NG] — offers no control to add, edit or delete entries", async () => {
    render(<AuditLogsSection />, ["audit_log.view", "audit_log.export"]);
    await screen.findByRole("table");

    const forbidden = /^(add|create|new|edit|delete|remove)\b/i;
    expect(screen.queryAllByRole("button", { name: forbidden })).toHaveLength(0);
    expect(screen.queryAllByRole("link", { name: forbidden })).toHaveLength(0);
    expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
    expect(within(screen.getByRole("table")).queryAllByRole("textbox")).toHaveLength(0);
  });

  it("S3.4.1:T15 [NG] — a failed load shows a generic error with Retry and no table", async () => {
    const user = userEvent.setup();
    vi.mocked(auditActions.getAuditLogs).mockResolvedValue(
      actionFail(DEFAULT_ACTION_ERROR_MESSAGE),
    );
    render(<AuditLogsSection />, ["audit_log.view"]);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load audit entries.",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    const callsBefore = vi.mocked(auditActions.getAuditLogs).mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(vi.mocked(auditActions.getAuditLogs).mock.calls.length).toBe(callsBefore + 1),
    );
  });

  it("S3.4.2:T8 [OK] — changing filters updates the URL, resets to page 1 and reloads with the filters", async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams("page=3");
    vi.mocked(auditActions.getAuditLogs).mockResolvedValue(
      actionOk(page({ total: 120, page: 3 })),
    );
    render(<AuditLogsSection />, ["audit_log.view"]);
    await screen.findByText("Page 3 of 3");

    await user.selectOptions(screen.getByLabelText("Record type"), "Branch");
    await user.selectOptions(screen.getByLabelText("Action"), "Updated");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2027-01-04" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2027-01-05" } });

    await waitFor(() => {
      const params = lastUrlParams();
      expect(params.get("type")).toBe("branches");
      expect(params.get("action")).toBe("update");
      expect(params.get("from")).toBe("2027-01-04");
      expect(params.get("to")).toBe("2027-01-05");
      expect(params.get("page")).toBe("1");
    });
    await waitFor(() =>
      expect(lastGetCall()).toEqual({
        page: 1,
        filters: {
          recordType: "branches",
          action: "update",
          from: "2027-01-04",
          to: "2027-01-05",
        },
      }),
    );
  });

  it("S3.4.2:T9 [OK] — a reloaded URL restores the filters and page", async () => {
    searchParams = new URLSearchParams("type=branches&actor=system&page=2");
    vi.mocked(auditActions.getAuditLogs).mockResolvedValue(
      actionOk(page({ total: 120, page: 2 })),
    );
    render(<AuditLogsSection />, ["audit_log.view"]);

    await screen.findByText("Page 2 of 3");
    expect(screen.getByLabelText("Record type")).toHaveDisplayValue("Branch");
    expect(screen.getByLabelText("Changed by")).toHaveDisplayValue("System");
    expect(lastGetCall()).toEqual({
      page: 2,
      filters: { recordType: "branches", actor: "system" },
    });
  });

  it("S3.4.2:T10 [OK] — no matches shows a message and Clear filters restores the unfiltered first page", async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams("type=services");
    vi.mocked(auditActions.getAuditLogs)
      .mockResolvedValueOnce(actionOk(page({ entries: [], total: 0 })))
      .mockResolvedValue(actionOk(page()));
    render(<AuditLogsSection />, ["audit_log.view"]);

    expect(await screen.findByText("No entries match these filters.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    await screen.findByRole("table");
    const params = lastUrlParams();
    for (const key of ["from", "to", "type", "actor", "action"]) {
      expect(params.has(key)).toBe(false);
    }
    expect(lastGetCall()).toEqual({ page: 1, filters: {} });
  });

  it("S3.4.2:T11 [NG] — invalid URL filters are ignored with a notice", async () => {
    searchParams = new URLSearchParams("from=2027-99-99&type=patients");
    render(<AuditLogsSection />, ["audit_log.view"]);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Some filters were invalid and were ignored.",
    );
    expect(lastGetCall()).toEqual({ page: 1, filters: {} });
  });

  it("S3.4.3:T9 [OK] — Export CSV sends the current filters, shows Exporting… while pending, and downloads the file", async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams("type=branches");
    type ExportResult = Awaited<ReturnType<typeof auditActions.exportAuditLogs>>;
    let resolveExport: (value: ExportResult) => void = () => {};
    vi.mocked(auditActions.exportAuditLogs).mockReturnValue(
      new Promise<ExportResult>((resolve) => {
        resolveExport = resolve;
      }),
    );
    const createObjectURL = vi.fn(() => "blob:audit");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const downloads: string[] = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });

    render(<AuditLogsSection />, ["audit_log.view", "audit_log.export"]);
    await screen.findByRole("table");

    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(screen.getByRole("button", { name: "Exporting…" })).toBeDisabled();
    expect(auditActions.exportAuditLogs).toHaveBeenCalledWith({
      filters: { recordType: "branches" },
    });

    resolveExport(actionOk({ filename: "audit-log-2027-01-05.csv", csv: "\uFEFFheader\r\n" }));

    await screen.findByRole("button", { name: "Export CSV" });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(downloads).toEqual(["audit-log-2027-01-05.csv"]);
    clickSpy.mockRestore();
  });

  it("S3.4.3:T10 [NG] — a refused export shows the message and downloads nothing", async () => {
    const user = userEvent.setup();
    const message =
      "Too many entries to export (12000). Narrow the filters to 10,000 or fewer.";
    vi.mocked(auditActions.exportAuditLogs).mockResolvedValue(actionFail(message));
    const createObjectURL = vi.fn(() => "blob:audit");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });

    render(<AuditLogsSection />, ["audit_log.view", "audit_log.export"]);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled();
  });

  it("S3.4.3:T11 [NG] — without audit_log.export there is no Export CSV button", async () => {
    render(<AuditLogsSection />, ["audit_log.view"]);
    await screen.findByRole("table");

    expect(screen.queryByRole("button", { name: /export csv/i })).not.toBeInTheDocument();
  });
});
