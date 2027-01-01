
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Search,
    CalendarDays,
    Clock3,
    Check,
    X,
    ArrowUpRight,
    Phone,
    Mail,
    Building2,
    Stethoscope,
    ClipboardList,
    Eye,
    StickyNote,
    ChevronLeft,
    ChevronRight,
    Plus,
} from "lucide-react";

import {
    getClinicBookings,
    updateBookingStatus as saveBookingStatus,
    type DashboardBooking,
} from "./actions";
import Toast, { type ToastType } from "@/components/shared/Toast";
import type { CalendarEvent } from "@/lib/calendar/types";
import Calendar from "@/components/calendar/Calendar";
import SelectedBookingDrawer from "@/components/bookings/SelectedBookingDrawer";
import EditBookingModal from "@/components/bookings/EditBookingModal";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import CustomSelect from "@/components/shared/CustomSelect";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { DashboardAppointmentStatus } from "@/lib/dashboard/get-dashboard-data";
import { unwrapActionResult } from "@/lib/actions/result";

const statuses: DashboardAppointmentStatus[] = [
    "Pending",
    "Approved",
    "Rejected",
    "Completed",
    "Cancelled"
];

function formatDate(date: string) {
    return new Date(`${date}T12:00:00`).toLocaleDateString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function formatTime(time: string) {
    const [hours, minutes] = time.split(":").map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);

    return date.toLocaleTimeString("en-PH", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });
}

function getStatusClasses(status: DashboardAppointmentStatus) {
    switch (status) {
        case "Pending":
            return "bg-amber-50 text-amber-700 ring-amber-600/20";
        case "Approved":
            return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
        case "Rejected":
        case "Cancelled":
            return "bg-rose-50 text-rose-700 ring-rose-600/20";
        case "Completed":
            return "bg-sky-100 text-sky-600 ring-sky-500/20";
    }
}

function StatusBadge({ status }: { status: DashboardAppointmentStatus }) {
    return (
        <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${getStatusClasses(status)}`}
        >
            {status}
        </span>
    );
}

function DetailRow({
    icon,
    label,
    value,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
}) {
    return (
        <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
                {icon}
            </div>

            <div className="min-w-0">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 break-words text-sm font-semibold text-[#173F35]">
                    {value}
                </p>
            </div>
        </div>
    );
}

export default function BookingsPage() {
    const { hasPermission } = usePermissions();
    const canCreateBooking = hasPermission("booking.create");
    const canUpdateBooking = hasPermission("booking.update");

    const [bookings, setBookings] = useState<DashboardBooking[]>([]);
    const [selectedBooking, setSelectedBooking] =
        useState<DashboardBooking | null>(null);

    const [bookingToEdit, setBookingToEdit] =
        useState<DashboardBooking | null>(null);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("All statuses");
    const [branchFilter, setBranchFilter] = useState("All branches");

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    const [viewMode, setViewMode] = useState<"table" | "calendar">("table");
    const [calendarDate, setCalendarDate] = useState(() => {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    });

    const [isLoading, setIsLoading] = useState(true);
    const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);

    const [loadError, setLoadError] = useState("");
    const [actionMessage, setActionMessage] = useState("");
    const [messageType, setMessageType] = useState<ToastType>("success");

    const openEditBooking = useCallback((booking: DashboardBooking) => {
        if (!canUpdateBooking || booking.status !== "Pending") return;

        setSelectedBooking(null);
        setBookingToEdit(booking);
        setIsBookingModalOpen(true);
    }, [canUpdateBooking]);

    // Cancel or close: restore the original booking
    const closeEditBooking = useCallback(() => {
        setSelectedBooking(bookingToEdit);
        setBookingToEdit(null);
        setIsBookingModalOpen(false);
    }, [bookingToEdit]);

    // Save: close the modal without restoring stale data
    const finishEditingBooking = useCallback(() => {
        setBookingToEdit(null);
        setIsBookingModalOpen(false);
    }, []);

    const loadBookings = useCallback(async () => {
        setIsLoading(true);
        setLoadError("");

        try {
            const result = unwrapActionResult(await getClinicBookings());
            setBookings(result);

            // Keep the selected drawer in sync after refreshing.
            setSelectedBooking((current) => {
                if (!current) return null;
                return result.find((booking) => booking.id === current.id) ?? null;
            });
        } catch (error) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : "Unable to load bookings.",
            );
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadBookings();
    }, [loadBookings]);

    const branches = useMemo(
        () =>
            [...new Set(bookings.map((booking) => booking.branch))]
                .filter(Boolean)
                .sort(),
        [bookings],
    );

    const filteredBookings = useMemo(() => {
        const query = search.trim().toLowerCase();

        return bookings.filter((booking) => {
            const matchesSearch =
                !query ||
                [
                    booking.id,
                    booking.patient,
                    booking.email,
                    booking.phone,
                    booking.branch,
                    ...booking.services.flatMap((service) => [
                        service.doctor,
                        service.service,
                    ]),
                ].some((value) =>
                    value?.toLowerCase().includes(query),
                );

            const matchesStatus =
                statusFilter === "All statuses" ||
                booking.status === statusFilter;

            const matchesBranch =
                branchFilter === "All branches" ||
                booking.branch === branchFilter;

            return matchesSearch && matchesStatus && matchesBranch;
        });
    }, [bookings, search, statusFilter, branchFilter]);

    const calendarEvents = useMemo<CalendarEvent[]>(() => {
        const toLocalDateTime = (date: Date) => {
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const day = String(date.getDate()).padStart(2, "0");
            const hours = String(date.getHours()).padStart(2, "0");
            const minutes = String(date.getMinutes()).padStart(2, "0");

            return `${year}-${month}-${day}T${hours}:${minutes}:00`;
        };

        const statusMap: Record<
            DashboardAppointmentStatus,
            NonNullable<CalendarEvent["status"]>
        > = {
            Pending: "pending",
            Approved: "approved",
            Rejected: "rejected",
            Completed: "completed",
            Cancelled: "cancelled",
        };

        return filteredBookings.flatMap((booking) =>
            booking.services.map((service) => {
                const normalizedTime = service.time.slice(0, 5);
                const start = new Date(
                    `${booking.date}T${normalizedTime}:00`,
                );

                const end = new Date(
                    start.getTime() +
                    Math.max(service.duration, 1) * 60 * 1000,
                );

                return {
                    id: service.id,
                    bookingId: booking.id,
                    title: `${service.service} - ${booking.patient}`,
                    startAt: toLocalDateTime(start),
                    endAt: toLocalDateTime(end),
                    type: "appointment",
                    status: statusMap[booking.status],
                    personName: service.doctor,
                    serviceName: service.service,
                    description: `${booking.branch} · ${booking.patient}`,
                };
            }),
        );
    }, [filteredBookings]);

    const counts = useMemo(
        () => ({
            all: bookings.length,
            pending: bookings.filter((b) => b.status === "Pending").length,
            approved: bookings.filter((b) => b.status === "Approved").length,
            completed: bookings.filter((b) => b.status === "Completed").length,
            cancelled: bookings.filter((b) => b.status === "Cancelled").length,
        }),
        [bookings],
    );

    const totalBookings = filteredBookings.length;
    const totalPages = Math.max(1, Math.ceil(totalBookings / pageSize));

    const paginatedBookings = useMemo(() => {
        const startIndex = (currentPage - 1) * pageSize;
        return filteredBookings.slice(startIndex, startIndex + pageSize);
    }, [filteredBookings, currentPage, pageSize]);

    const startItem =
        totalBookings === 0 ? 0 : (currentPage - 1) * pageSize + 1;

    const endItem = Math.min(currentPage * pageSize, totalBookings);

    useEffect(() => {
        setCurrentPage(1);
    }, [search, statusFilter, branchFilter, pageSize]);

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    async function updateStatus(
        booking: DashboardBooking,
        status: "Approved" | "Rejected",
        clinicRejectReason = "",
    ) {
        if (isUpdatingStatus) return;

        setIsUpdatingStatus(true);
        setActionMessage("");

        try {
            unwrapActionResult(await saveBookingStatus(
                booking.id,
                status === "Approved" ? "Approved" : "Rejected",
                clinicRejectReason,
            ));

            await loadBookings();

            setSelectedBooking(null);
            setMessageType("success");
            setActionMessage(
                `${booking.patient}'s booking was ${status.toLowerCase()}.`,
            );
        } catch (error) {
            setMessageType("error");
            setActionMessage(
                error instanceof Error
                    ? error.message
                    : "Unable to update the booking status.",
            );
        } finally {
            setIsUpdatingStatus(false);
        }
    }

    function openBooking(booking: DashboardBooking) {
        setSelectedBooking(booking);
        setActionMessage("");
    }

    function getPaginationPages(
        current: number,
        total: number,
    ): (number | "...")[] {
        if (total <= 7) {
            return Array.from({ length: total }, (_, index) => index + 1);
        }

        if (current <= 4) {
            return [1, 2, 3, 4, 5, "...", total];
        }

        if (current >= total - 3) {
            return [
                1,
                "...",
                total - 4,
                total - 3,
                total - 2,
                total - 1,
                total,
            ];
        }

        return [
            1,
            "...",
            current - 1,
            current,
            current + 1,
            "...",
            total,
        ];
    }

    return (
        <div className="mx-auto space-y-6">
            {/* Feedback messages */}
            {actionMessage && (
                <Toast
                    message={actionMessage}
                    type={messageType}
                    onClose={() => setActionMessage("")}
                />
            )}

            {/* Summary cards */}
            <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[
                    {
                        label: "All bookings",
                        value: counts.all,
                        icon: CalendarDays,
                        color: "bg-slate-100 text-slate-600",
                    },
                    {
                        label: "Pending approval",
                        value: counts.pending,
                        icon: Clock3,
                        color: "bg-amber-50 text-amber-700",
                    },
                    {
                        label: "Approved",
                        value: counts.approved,
                        icon: Check,
                        color: "bg-emerald-50 text-emerald-700",
                    },
                    {
                        label: "Completed",
                        value: counts.completed,
                        icon: ArrowUpRight,
                        color: "bg-[#DDF3E7] text-[#176B55]",
                    },
                    {
                        label: "Cancelled",
                        value: counts.cancelled,
                        icon: X,
                        color: "bg-rose-50 text-rose-700",
                    }
                ].map(({ label, value, icon: Icon, color }) => (
                    <article
                        key={label}
                        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[0.02]"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm text-slate-500">{label}</p>
                            <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl ${color}`}
                            >
                                <Icon size={18} />
                            </span>
                        </div>

                        <p className="mt-3 text-3xl font-bold text-[#173F35]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            {/* Bookings table */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-900/[0.02]">
                {/* Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3 sm:p-4">
                    <CustomSelect
                            value={branchFilter}
                            onValueChange={setBranchFilter}
                            aria-label="Filter by branch"
                            containerClassName="hidden w-36 shrink-0 sm:block"
                            className="h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm text-slate-600 outline-none focus:border-[#82A995]"
                    >
                            <option>All branches</option>
                            {branches.map((branch) => (
                                <option key={branch} value={branch}>
                                    {branch}
                                </option>
                            ))}
                    </CustomSelect>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 sm:gap-3">
                        <div className="flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1">
                            <button
                                type="button"
                                onClick={() => setViewMode("table")}
                                aria-pressed={viewMode === "table"}
                                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${viewMode === "table"
                                    ? "bg-white text-[#176B55] shadow-sm"
                                    : "text-slate-500 hover:text-[#176B55]"
                                    }`}
                            >
                                <ClipboardList size={15} />
                                Table
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("calendar")}
                                aria-pressed={viewMode === "calendar"}
                                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${viewMode === "calendar"
                                    ? "bg-white text-[#176B55] shadow-sm"
                                    : "text-slate-500 hover:text-[#176B55]"
                                    }`}
                            >
                                <CalendarDays size={15} />
                                Calendar
                            </button>
                        </div>

                        <div className="relative min-w-[140px] flex-1 sm:max-w-xs">
                            <Search
                                size={18}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search patient, doctor..."
                                aria-label="Search bookings"
                                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] sm:h-11 sm:pl-10"
                            />
                        </div>

                        <CustomSelect
                                value={statusFilter}
                                onValueChange={setStatusFilter}
                                aria-label="Filter by status"
                                containerClassName="w-[120px] shrink-0 sm:w-36"
                                className="h-10 w-full rounded-xl border border-slate-200 bg-white py-2 pl-2 pr-7 text-xs text-slate-600 outline-none focus:border-[#82A995] sm:h-11 sm:pl-3 sm:pr-9 sm:text-sm"
                        >
                                <option>All statuses</option>
                                {statuses.map((status) => (
                                    <option key={status} value={status}>
                                        {status}
                                    </option>
                                ))}
                        </CustomSelect>

                        {canCreateBooking && (
                            <button
                                type="button"
                                title="Add booking"
                                aria-label="Add booking"
                                onClick={() => {
                                    setSelectedBooking(null);
                                    setBookingToEdit(null);
                                    setIsBookingModalOpen(true);
                                }}
                                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700 sm:h-11"
                            >
                                <Plus size={17} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Loading */}
                {isLoading && bookings.length === 0 && (
                    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                        <LoadingSpinner
                            label="Loading bookings..."
                            className="flex-col text-sm font-medium text-slate-600"
                            size={24}
                        />
                    </div>
                )}

                {/* Error */}
                {!isLoading && loadError && bookings.length === 0 && (
                    <div
                        role="alert"
                        className="flex flex-col items-center justify-center px-6 py-20 text-center"
                    >
                        <p className="text-sm font-semibold text-rose-700">
                            Unable to load bookings
                        </p>
                        <p className="mt-2 max-w-md text-sm text-slate-500">
                            {loadError}
                        </p>
                        <button
                            type="button"
                            onClick={() => void loadBookings()}
                            className="mt-5 rounded-xl bg-[#176B55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173F35]"
                        >
                            Try again
                        </button>
                    </div>
                )}

                {/* Calendar / table view */}
                {(!isLoading || bookings.length > 0) && (
                    viewMode === "calendar" ? (
                        <Calendar
                            events={calendarEvents}
                            date={calendarDate}
                            onDateChange={setCalendarDate}
                            onEventClick={(event) => {
                                const booking = filteredBookings.find(
                                    (item) => item.id === event.bookingId,
                                );
                                console.log("Clicked event:", event, "Booking:", booking, 'filteredBookings:', filteredBookings);
                                if (booking) openBooking(booking);
                            }}
                            startHour={7}
                            endHour={20}
                            showPerson
                            showStatus
                            defaultView="week"
                            legendItems={[
                                {
                                    status: "pending",
                                    label: "Pending",
                                    className: "border-amber-500 bg-amber-50 text-amber-700",
                                },
                                {
                                    status: "approved",
                                    label: "Approved",
                                    className: "border-emerald-500 bg-emerald-50 text-emerald-700",
                                },
                                {
                                    status: "rejected",
                                    label: "Rejected",
                                    className: "border-rose-500 bg-rose-50 text-rose-700",
                                },
                                {
                                    status: "cancelled",
                                    label: "Cancelled",
                                    className: "border-rose-500 bg-rose-50 text-rose-700",
                                },
                                {
                                    status: "completed",
                                    label: "Completed",
                                    className: "border-slate-400 bg-slate-100 text-slate-600",
                                },
                            ]}
                        />
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[900px] text-left">
                                    <thead>
                                        <tr className="border-y border-slate-100 bg-slate-50/80">
                                            {[
                                                "Patient",
                                                "Date & time",
                                                "Service",
                                                "Doctor",
                                                "Branch",
                                                "Status",
                                                "Action",
                                            ].map((heading) => (
                                                <th
                                                    key={heading}
                                                    className="whitespace-nowrap px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500"
                                                >
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>

                                    <tbody className="divide-y divide-slate-100">
                                        {paginatedBookings.map((booking) => (
                                            <tr
                                                key={booking.id}
                                                onClick={() => openBooking(booking)}
                                                className="cursor-pointer transition hover:bg-[#F7F9F6]/80"
                                            >
                                                <td className="px-5 py-4">
                                                    <p className="whitespace-nowrap text-sm font-semibold text-[#173F35]">
                                                        {booking.patient}
                                                    </p>
                                                </td>

                                                <td className="whitespace-nowrap px-5 py-4">
                                                    <p className="text-sm font-medium text-slate-700">
                                                        {formatDate(booking.date)}
                                                    </p>
                                                    <p className="mt-1 text-xs text-slate-500">
                                                        {booking.services.length > 0
                                                            ? formatTime(booking.services[0].time)
                                                            : "No scheduled services"}
                                                    </p>
                                                </td>

                                                <td className="px-5 py-4">
                                                    <div className="space-y-1">
                                                        {booking.services.slice(0, 2).map((service) => (
                                                            <p
                                                                key={service.id}
                                                                className="text-sm text-slate-600"
                                                            >
                                                                {service.service}
                                                            </p>
                                                        ))}

                                                        {booking.services.length > 2 && (
                                                            <p className="text-xs font-medium text-[#176B55]">
                                                                +{booking.services.length - 2} more
                                                            </p>
                                                        )}
                                                    </div>
                                                </td>

                                                <td className="px-5 py-4">
                                                    <div className="space-y-1">
                                                        {booking.services.slice(0, 2).map((service) => (
                                                            <p
                                                                key={service.id}
                                                                className="whitespace-nowrap text-sm text-slate-600"
                                                            >
                                                                {service.doctor}
                                                            </p>
                                                        ))}

                                                        {booking.services.length > 2 && (
                                                            <p className="text-xs font-medium text-[#176B55]">
                                                                +{booking.services.length - 2} more
                                                            </p>
                                                        )}
                                                    </div>
                                                </td>

                                                <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">
                                                    {booking.branch}
                                                </td>

                                                <td className="px-5 py-4">
                                                    <StatusBadge status={booking.status} />
                                                </td>

                                                <td className="px-5 py-4">
                                                    <button
                                                        type="button"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            openBooking(booking);
                                                        }}
                                                        aria-label={`View ${booking.patient}'s booking`}
                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#176B55] transition hover:border-[#82A995] hover:bg-[#DDF3E7]/40"
                                                    >
                                                        <Eye size={14} />
                                                        Details
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}

                                        {paginatedBookings.length === 0 && (
                                            <tr>
                                                <td
                                                    colSpan={7}
                                                    className="px-6 py-16 text-center"
                                                >
                                                    <CalendarDays
                                                        size={30}
                                                        className="mx-auto text-slate-300"
                                                    />
                                                    <p className="mt-3 text-sm font-semibold text-slate-700">
                                                        No bookings found
                                                    </p>
                                                    <p className="mt-1 text-sm text-slate-400">
                                                        {bookings.length === 0
                                                            ? "Bookings submitted through your public booking page will appear here."
                                                            : "Try adjusting your search or filters."}
                                                    </p>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination */}
                            <div className="flex flex-col gap-4 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                    <span>
                                        Showing{" "}
                                        <span className="font-semibold text-[#173F35]">
                                            {startItem}-{endItem}
                                        </span>{" "}
                                        of{" "}
                                        <span className="font-semibold text-[#173F35]">
                                            {totalBookings}
                                        </span>
                                    </span>

                                    <span className="hidden text-slate-300 sm:inline">|</span>

                                    <label className="flex items-center gap-2">
                                        <span>Rows:</span>
                                        <CustomSelect
                                            value={pageSize}
                                            onValueChange={(value) =>
                                                setPageSize(Number(value))
                                            }
                                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-[#82A995]"
                                            containerClassName="w-auto"
                                        >
                                            {[10, 25, 50].map((size) => (
                                                <option key={size} value={size}>
                                                    {size}
                                                </option>
                                            ))}
                                        </CustomSelect>
                                    </label>
                                </div>

                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        disabled={currentPage === 1}
                                        onClick={() =>
                                            setCurrentPage((page) => Math.max(1, page - 1))
                                        }
                                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                        aria-label="Previous page"
                                    >
                                        <ChevronLeft size={17} />
                                    </button>

                                    {getPaginationPages(currentPage, totalPages).map(
                                        (page, index) =>
                                            page === "..." ? (
                                                <span
                                                    key={`ellipsis-${index}`}
                                                    className="px-2 text-sm text-slate-400"
                                                >
                                                    ...
                                                </span>
                                            ) : (
                                                <button
                                                    key={page}
                                                    type="button"
                                                    onClick={() => setCurrentPage(page)}
                                                    className={`h-9 min-w-9 rounded-lg px-2 text-sm font-semibold transition ${currentPage === page
                                                        ? "bg-[#176B55] text-white"
                                                        : "text-slate-600 hover:bg-slate-100"
                                                        }`}
                                                >
                                                    {page}
                                                </button>
                                            ),
                                    )}

                                    <button
                                        type="button"
                                        disabled={currentPage === totalPages}
                                        onClick={() =>
                                            setCurrentPage((page) =>
                                                Math.min(totalPages, page + 1),
                                            )
                                        }
                                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                        aria-label="Next page"
                                    >
                                        <ChevronRight size={17} />
                                    </button>
                                </div>
                            </div>
                        </>
                    )
                )}
            </section>

            {/* Booking details drawer */}
            {selectedBooking && (
                <SelectedBookingDrawer
                    booking={selectedBooking}
                    canUpdate={canUpdateBooking}
                    isUpdatingStatus={isUpdatingStatus}
                    onClose={() => setSelectedBooking(null)}
                    onEdit={openEditBooking}
                    onUpdateStatus={updateStatus}
                />
            )}

            {isBookingModalOpen && (
                <EditBookingModal
                    booking={bookingToEdit}
                    onClose={closeEditBooking}
                    onSaved={async () => {
                        finishEditingBooking();
                        await loadBookings();

                        // After editing, refresh and reselect the updated booking.
                        // When creating, simply refresh the list.
                        if (bookingToEdit) {
                            const refreshedBookings = unwrapActionResult(await getClinicBookings());
                            const updatedBooking = refreshedBookings.find(
                                (item) => item.id === bookingToEdit.id
                            );

                            if (updatedBooking) {
                                setSelectedBooking(updatedBooking);
                            }
                        }
                    }}
                    onMessage={(message, type) => {
                        setActionMessage(message);
                        setMessageType(type);
                    }}
                />
            )}
        </div>
    );
}
