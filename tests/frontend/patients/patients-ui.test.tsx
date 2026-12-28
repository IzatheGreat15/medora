import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const pushMock = vi.fn();
let routeParams: { id: string } = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  useParams: () => routeParams,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/app/(dashboard)/patients/actions", () => ({
  getPatients: vi.fn(),
  getPatient: vi.fn(),
  createPatient: vi.fn(),
  updatePatient: vi.fn(),
  archivePatient: vi.fn(),
  restorePatient: vi.fn(),
  getPatientHistory: vi.fn(),
  addPatientHistoryEntry: vi.fn(),
  updatePatientHistoryEntry: vi.fn(),
  deletePatientHistoryEntry: vi.fn(),
  uploadPatientHistoryFile: vi.fn(),
  getPatientHistoryFileUrl: vi.fn(),
  getPatientHistoryOptions: vi.fn(),
  deletePatientHistoryFile: vi.fn(),
}));

import {
  addPatientHistoryEntry,
  archivePatient,
  createPatient,
  getPatient,
  getPatientHistory,
  getPatientHistoryFileUrl,
  getPatientHistoryOptions,
  getPatients,
  updatePatient,
  uploadPatientHistoryFile,
  type Patient,
  type PatientHistoryEntry,
} from "@/app/(dashboard)/patients/actions";
import EditPatientPageClient from "@/app/(dashboard)/patients/[id]/edit/EditPatientPageClient";
import PatientDetailPageClient from "@/app/(dashboard)/patients/[id]/PatientDetailPageClient";
import PatientsPageClient from "@/app/(dashboard)/patients/PatientsPageClient";
import PatientForm from "@/components/patients/PatientForm";
import PatientHistorySection from "@/components/patients/PatientHistorySection";
import { renderWithPermissions } from "../../helpers/render-with-permissions";
import type { PermissionKey } from "@/lib/auth/permissions";

const PATIENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function patient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: PATIENT_ID,
    firstName: "Maria",
    middleName: "Santos",
    lastName: "Cruz",
    birthday: "1990-05-20",
    sex: "Female",
    mobile: "09171234567",
    email: "maria@example.test",
    address: "1 Test Street",
    archivedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

function entry(overrides: Partial<PatientHistoryEntry> = {}): PatientHistoryEntry {
  return {
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    patientId: PATIENT_ID,
    entryDate: "2026-12-10",
    details: "First visit.",
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
    services: [
      {
        id: "10000000-0000-4000-8000-000000000201",
        doctorId: "10000000-0000-4000-8000-000000000001",
        serviceId: "10000000-0000-4000-8000-000000000011",
        doctorName: "Dr. Reyes",
        serviceName: "Cleaning",
      },
    ],
    files: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  routeParams = { id: PATIENT_ID };
  vi.mocked(getPatientHistory).mockResolvedValue([]);
  vi.mocked(getPatientHistoryOptions).mockResolvedValue({
    ok: true,
    doctors: [
      {
        doctorId: "10000000-0000-4000-8000-000000000002",
        doctorName: "Dr. Lim",
        services: [{ serviceId: "10000000-0000-4000-8000-000000000012", serviceName: "Filling" }],
      },
      {
        doctorId: "10000000-0000-4000-8000-000000000001",
        doctorName: "Dr. Reyes",
        services: [
          { serviceId: "10000000-0000-4000-8000-000000000011", serviceName: "Cleaning" },
          { serviceId: "10000000-0000-4000-8000-000000000012", serviceName: "Filling" },
        ],
      },
    ],
  });
});

/** Picks the doctor and service of a line in the open add/edit entry form. */
async function pickLine(
  user: ReturnType<typeof userEvent.setup>,
  line: number,
  doctor: string,
  service: string,
) {
  const doctorSelect = await screen.findByRole("combobox", { name: `Doctor ${line}` });
  await waitFor(() => expect(doctorSelect).toBeEnabled());
  await user.click(doctorSelect);
  await user.click(await screen.findByRole("option", { name: doctor }));

  const serviceSelect = screen.getByRole("combobox", { name: `Service ${line}` });
  await waitFor(() => expect(serviceSelect).toBeEnabled());
  // A doctor with a single service has it selected automatically.
  if (!serviceSelect.textContent?.includes(service)) {
    await user.click(serviceSelect);
    await user.click(await screen.findByRole("option", { name: service }));
  }
}
afterEach(cleanup);

describe("patient form", () => {
  it("S10.1.1:T10 [OK] calculates and shows the age as soon as a birthday is entered", async () => {
    const user = userEvent.setup();
    render(
      <PatientForm
        submitLabel="Add patient"
        today="2026-12-28"
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByText("Calculated from the birthday")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Birthday/), "1990-05-20");

    expect(screen.getByText("36 years old")).toBeInTheDocument();
  });

  it("S10.1.1:T11 [NG] blocks submission and shows field errors when required fields are empty", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <PatientForm
        submitLabel="Add patient"
        today="2026-12-28"
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add patient" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Please enter the first name.")).toBeInTheDocument();
    expect(screen.getByText("Please enter the last name.")).toBeInTheDocument();
    expect(screen.getByText("Please enter the birthday.")).toBeInTheDocument();
    expect(screen.getByText("Please select the sex.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please correct the highlighted fields.",
    );
  });

  it("S10.1.1:T13 [OK] submits the entered values once and disables the form while saving", async () => {
    const user = userEvent.setup();
    let finish!: (value: { ok: true }) => void;
    const onSubmit = vi.fn(
      () => new Promise<{ ok: true }>((resolve) => (finish = resolve)),
    );
    render(
      <PatientForm
        submitLabel="Add patient"
        today="2026-12-28"
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/First name/), "Juan");
    await user.type(screen.getByLabelText(/Last name/), "Dela Cruz");
    await user.type(screen.getByLabelText(/Birthday/), "2001-01-01");
    await user.selectOptions(screen.getByLabelText(/Sex/), "Male");
    await user.click(screen.getByRole("button", { name: "Add patient" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Saving/ })).toBeDisabled(),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: "Juan",
        lastName: "Dela Cruz",
        birthday: "2001-01-01",
        sex: "Male",
      }),
    );

    finish({ ok: true });
  });
});

describe("patients list", () => {
  it("S10.1.2:T7 [OK] lists patients with age and shows the add, edit and archive actions to a permitted user", async () => {
    vi.mocked(getPatients).mockResolvedValue([patient()]);

    renderWithPermissions(<PatientsPageClient />);

    const row = (await screen.findByRole("row", { name: /Maria Santos Cruz/ }));
    expect(within(row).getByText("Female")).toBeInTheDocument();
    expect(within(row).getByText("09171234567")).toBeInTheDocument();
    expect(within(row).getByText(/years old/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add patient/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Maria Santos Cruz" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archive Maria Santos Cruz" })).toBeInTheDocument();
  });

  it("S10.1.2:T8 [NG] hides the add, edit and archive actions from a view-only user", async () => {
    vi.mocked(getPatients).mockResolvedValue([patient()]);

    renderWithPermissions(<PatientsPageClient />, ["patient.view"] as PermissionKey[]);

    await screen.findByRole("row", { name: /Maria Santos Cruz/ });
    expect(screen.queryByRole("button", { name: /Add patient/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Archive / })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Maria Santos Cruz" })).toBeInTheDocument();
  });

  it("S10.1.2:T9 [OK] shows the empty state when the clinic has no patients", async () => {
    vi.mocked(getPatients).mockResolvedValue([]);

    renderWithPermissions(<PatientsPageClient />);

    expect(await screen.findByText("No patients have been added yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("S10.1.1:T14 [OK] adds a patient from a modal on the list page, closes it and reloads the table", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatients)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([patient({ firstName: "Juan", middleName: "", lastName: "Dela Cruz" })]);
    vi.mocked(createPatient).mockResolvedValue({ ok: true, patient: patient() });

    renderWithPermissions(<PatientsPageClient />);

    await user.click(await screen.findByRole("button", { name: /Add patient/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a patient" });

    await user.type(within(dialog).getByLabelText(/First name/), "Juan");
    await user.type(within(dialog).getByLabelText(/Last name/), "Dela Cruz");
    await user.type(within(dialog).getByLabelText(/Birthday/), "2001-01-01");
    await user.selectOptions(within(dialog).getByLabelText(/Sex/), "Male");
    await user.click(within(dialog).getByRole("button", { name: "Add patient" }));

    await waitFor(() =>
      expect(createPatient).toHaveBeenCalledWith(
        expect.objectContaining({ firstName: "Juan", lastName: "Dela Cruz", sex: "Male" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Patient added.")).toBeInTheDocument();
    expect(await screen.findByRole("row", { name: /Juan Dela Cruz/ })).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("S10.1.1:T15 [NG] keeps the modal open and shows the error when the server rejects the new patient", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatients).mockResolvedValue([]);
    vi.mocked(createPatient).mockResolvedValue({
      ok: false,
      message: "Unable to save the patient. Please try again.",
    });

    renderWithPermissions(<PatientsPageClient />);

    await user.click(await screen.findByRole("button", { name: /Add patient/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a patient" });
    await user.type(within(dialog).getByLabelText(/First name/), "Juan");
    await user.type(within(dialog).getByLabelText(/Last name/), "Dela Cruz");
    await user.type(within(dialog).getByLabelText(/Birthday/), "2001-01-01");
    await user.selectOptions(within(dialog).getByLabelText(/Sex/), "Male");
    await user.click(within(dialog).getByRole("button", { name: "Add patient" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Unable to save the patient. Please try again.",
    );
    expect(screen.getByRole("dialog", { name: "Add a patient" })).toBeInTheDocument();
  });

  it("S10.1.3:T8 [OK] opens the dedicated edit page when Edit is clicked", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatients).mockResolvedValue([patient()]);

    renderWithPermissions(<PatientsPageClient />);

    await user.click(await screen.findByRole("button", { name: "Edit Maria Santos Cruz" }));

    expect(pushMock).toHaveBeenCalledWith(`/patients/${PATIENT_ID}/edit`);
  });

  it("S10.1.4:T6 [OK] archives a patient only after confirmation and reloads the list", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatients)
      .mockResolvedValueOnce([patient()])
      .mockResolvedValueOnce([]);
    vi.mocked(archivePatient).mockResolvedValue({ ok: true });

    renderWithPermissions(<PatientsPageClient />);

    await user.click(await screen.findByRole("button", { name: "Archive Maria Santos Cruz" }));
    expect(archivePatient).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Archive" }));

    await waitFor(() => expect(archivePatient).toHaveBeenCalledWith(PATIENT_ID));
    expect(await screen.findByText("Patient archived.")).toBeInTheDocument();
    expect(await screen.findByText("No patients have been added yet.")).toBeInTheDocument();
  });
});

describe("edit patient page", () => {
  it("S10.1.3:T6 [OK] prefills the form, saves the changes, and returns to the patient page", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatient).mockResolvedValue(patient());
    vi.mocked(updatePatient).mockResolvedValue({ ok: true, patient: patient({ firstName: "Mariana" }) });

    renderWithPermissions(<EditPatientPageClient />);

    const firstName = await screen.findByLabelText(/First name/);
    expect(firstName).toHaveValue("Maria");
    expect(screen.getByLabelText(/Birthday/)).toHaveValue("1990-05-20");

    await user.clear(firstName);
    await user.type(firstName, "Mariana");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updatePatient).toHaveBeenCalledWith(
        PATIENT_ID,
        expect.objectContaining({ firstName: "Mariana", lastName: "Cruz" }),
      ),
    );
    expect(pushMock).toHaveBeenCalledWith(`/patients/${PATIENT_ID}`);
  });

  it("S10.1.3:T9 [OK] shows the patient information and the patient history side by side with history entry controls", async () => {
    vi.mocked(getPatient).mockResolvedValue(patient());
    vi.mocked(getPatientHistory).mockResolvedValue([entry()]);

    renderWithPermissions(<EditPatientPageClient />);

    expect(await screen.findByLabelText(/First name/)).toHaveValue("Maria");
    expect(await screen.findByRole("heading", { name: "Patient history" })).toBeInTheDocument();
    expect(await screen.findByText("Dr. Reyes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add history entry" })).toBeInTheDocument();
    expect(getPatientHistory).toHaveBeenCalledWith(PATIENT_ID);
  });

  it("S10.1.3:T7 [NG] shows a not-found state instead of a form when the patient does not exist", async () => {
    vi.mocked(getPatient).mockResolvedValue(null);

    renderWithPermissions(<EditPatientPageClient />);

    expect(await screen.findByRole("heading", { name: "Patient not found" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/First name/)).not.toBeInTheDocument();
  });
});

describe("patient history section", () => {
  it("S10.1.5:T12 [OK] shows existing entries and adds a new entry with a doctor and service", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory)
      .mockResolvedValueOnce([entry()])
      .mockResolvedValueOnce([
        entry({
          id: "new",
          entryDate: "2026-12-20",
          services: [
            { id: "n1", doctorId: "10000000-0000-4000-8000-000000000002", serviceId: "10000000-0000-4000-8000-000000000012", doctorName: "Dr. Lim", serviceName: "Filling" },
          ],
        }),
        entry(),
      ]);
    vi.mocked(addPatientHistoryEntry).mockResolvedValue({
      ok: true,
      entry: entry({ id: "new" }),
    });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    expect(await screen.findByText("Dr. Reyes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add history entry" }));
    await pickLine(user, 1, "Dr. Lim", "Filling");
    await user.type(screen.getByLabelText("Details"), "Routine filling.");
    await user.click(screen.getByRole("button", { name: "Add entry" }));

    await waitFor(() =>
      expect(addPatientHistoryEntry).toHaveBeenCalledWith(
        PATIENT_ID,
        expect.objectContaining({
          services: [{ doctorId: "10000000-0000-4000-8000-000000000002", serviceId: "10000000-0000-4000-8000-000000000012" }],
          details: "Routine filling.",
        }),
      ),
    );
    expect(await screen.findByText("Dr. Lim")).toBeInTheDocument();
  });

  it("S10.1.5:T13 [NG] hides the add, edit and delete controls when the user cannot edit", async () => {
    vi.mocked(getPatientHistory).mockResolvedValue([entry()]);

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit={false} />);

    expect(await screen.findByText("Dr. Reyes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add history entry" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit history entry/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete history entry/ })).not.toBeInTheDocument();
  });

  it("S10.1.5:T14 [NG] blocks saving an entry without a doctor and service and shows the field error", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    await user.click(screen.getByRole("button", { name: "Add entry" }));

    expect(addPatientHistoryEntry).not.toHaveBeenCalled();
    expect(
      screen.getByText("Please select a doctor and a service for every line."),
    ).toBeInTheDocument();
  });

  it("S10.1.5:T23 [OK] offers only the chosen doctor's services in the service list", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    const doctorSelect = await screen.findByRole("combobox", { name: "Doctor 1" });
    await waitFor(() => expect(doctorSelect).toBeEnabled());

    expect(screen.getByRole("combobox", { name: "Service 1" })).toBeDisabled();

    await user.click(doctorSelect);
    await user.click(await screen.findByRole("option", { name: "Dr. Reyes" }));

    await user.click(screen.getByRole("combobox", { name: "Service 1" }));
    const serviceList = screen.getByRole("listbox", { name: "Service 1" });
    expect(within(serviceList).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Select service",
      "Cleaning",
      "Filling",
    ]);
  });

  it("S10.1.5:T24 [OK] records several doctor and service lines on one entry", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);
    vi.mocked(addPatientHistoryEntry).mockResolvedValue({ ok: true, entry: entry({ id: "new" }) });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    await pickLine(user, 1, "Dr. Reyes", "Cleaning");
    await user.click(screen.getByRole("button", { name: "Add another service" }));
    await pickLine(user, 2, "Dr. Lim", "Filling");
    await user.click(screen.getByRole("button", { name: "Add entry" }));

    await waitFor(() =>
      expect(addPatientHistoryEntry).toHaveBeenCalledWith(
        PATIENT_ID,
        expect.objectContaining({
          services: [
            { doctorId: "10000000-0000-4000-8000-000000000001", serviceId: "10000000-0000-4000-8000-000000000011" },
            { doctorId: "10000000-0000-4000-8000-000000000002", serviceId: "10000000-0000-4000-8000-000000000012" },
          ],
        }),
      ),
    );
  });

  it("S10.1.5:T26 [NG] tells the user when no doctor is scheduled on the chosen date", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);
    vi.mocked(getPatientHistoryOptions).mockResolvedValue({ ok: true, doctors: [] });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));

    expect(
      await screen.findByText("No doctor is scheduled to work on the selected day. Choose another date."),
    ).toBeInTheDocument();
  });
});

describe("patient detail page", () => {
  it("S10.1.5:T15 [OK] shows the patient details with the patient history and its add control", async () => {
    vi.mocked(getPatient).mockResolvedValue(patient());
    vi.mocked(getPatientHistory).mockResolvedValue([entry()]);

    renderWithPermissions(<PatientDetailPageClient />);

    expect(await screen.findByRole("heading", { name: "Maria Santos Cruz" })).toBeInTheDocument();
    expect(screen.getByText("09171234567")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Patient history" })).toBeInTheDocument();
    expect(await screen.findByText("Dr. Reyes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add history entry" })).toBeInTheDocument();
  });
});

describe("patient history files", () => {
  const attachedFile = {
    id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    entryId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    fileName: "lab-result.pdf",
    mimeType: "application/pdf",
    sizeBytes: 2048,
    createdAt: "2026-12-11T00:00:00Z",
  };

  it("S10.1.6:T23 [OK] lists an entry's files and opens one through a signed URL", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.mocked(getPatientHistory).mockResolvedValue([entry({ files: [attachedFile] })]);
    vi.mocked(getPatientHistoryFileUrl).mockResolvedValue({
      ok: true,
      url: "https://storage.test/signed/lab-result.pdf",
    });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit={false} />);

    const button = await screen.findByRole("button", { name: "Open lab-result.pdf" });
    expect(within(button).getByText("2 KB")).toBeInTheDocument();

    await user.click(button);

    await waitFor(() => expect(getPatientHistoryFileUrl).toHaveBeenCalledWith(attachedFile.id));
    expect(open).toHaveBeenCalledWith(
      "https://storage.test/signed/lab-result.pdf",
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });

  it("S10.1.6:T24 [OK] saves the entry first, then uploads each chosen file with the new entry id", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);
    vi.mocked(addPatientHistoryEntry).mockResolvedValue({
      ok: true,
      entry: entry({ id: "new-entry" }),
    });
    vi.mocked(uploadPatientHistoryFile).mockResolvedValue({ ok: true, file: attachedFile });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    await pickLine(user, 1, "Dr. Reyes", "Cleaning");
    const pdf = new File(["%PDF-1.4"], "lab-result.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach files"), pdf);
    expect(screen.getByText("lab-result.pdf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add entry" }));

    await waitFor(() => expect(uploadPatientHistoryFile).toHaveBeenCalledTimes(1));
    const [entryId, formData] = vi.mocked(uploadPatientHistoryFile).mock.calls[0];
    expect(entryId).toBe("new-entry");
    expect((formData.get("file") as File).name).toBe("lab-result.pdf");
    expect(vi.mocked(addPatientHistoryEntry).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(uploadPatientHistoryFile).mock.invocationCallOrder[0],
    );
  });

  it("S10.1.6:T25 [NG] refuses an unsupported file and does not list it", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.mocked(getPatientHistory).mockResolvedValue([]);

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    const exe = new File(["MZ"], "run.exe", { type: "application/x-msdownload" });
    await user.upload(screen.getByLabelText("Attach files"), exe);

    expect(screen.getByText("run.exe must be a PDF, PNG, JPG or WEBP file.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove attachment run.exe" })).not.toBeInTheDocument();
  });

  it("S10.1.6:T26 [NG] keeps the saved entry and reports the files that could not be attached", async () => {
    const user = userEvent.setup();
    vi.mocked(getPatientHistory).mockResolvedValue([]);
    vi.mocked(addPatientHistoryEntry).mockResolvedValue({
      ok: true,
      entry: entry({ id: "new-entry" }),
    });
    vi.mocked(uploadPatientHistoryFile).mockResolvedValue({
      ok: false,
      message: "Unable to upload the file. Please try again.",
    });

    render(<PatientHistorySection patientId={PATIENT_ID} canEdit />);

    await user.click(await screen.findByRole("button", { name: "Add history entry" }));
    await pickLine(user, 1, "Dr. Reyes", "Cleaning");
    await user.upload(
      screen.getByLabelText("Attach files"),
      new File(["%PDF-1.4"], "lab-result.pdf", { type: "application/pdf" }),
    );
    await user.click(screen.getByRole("button", { name: "Add entry" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The entry was saved, but these files could not be attached");
    expect(alert).toHaveTextContent("lab-result.pdf (Unable to upload the file. Please try again.)");
    expect(screen.queryByRole("form", { name: "Add history entry" })).not.toBeInTheDocument();
  });
});
