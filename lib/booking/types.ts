
export type Branch = {
  id: string;
  name: string;
  address: string;
  hours: string;
  amenities: string[];
};

export type Service = {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: number;
  category: string;
};

export type DoctorBranchService = {
  branchId: string;
  serviceId: string;
  price?: number;
  durationMinutes?: number;
};

export type Doctor = {
  id: string;
  name: string;
  title: string;
  branchServices: DoctorBranchService[];
  availability: string;
  initials: string;
};

export type PatientDetails = {
  fullName: string;
  email: string;
  phone: string;
  notes: string;
};

// Each service has its own doctor and appointment time.
export type BookingServiceSelection = {
  serviceId: string;
  doctorId: string;
  time: string;
};

// Used by the booking summary and review components.
export type ScheduledBookingService = {
  service: Service;
  doctor?: Doctor;
  time: string;
  price: number;
  durationMinutes: number;
};

export type BookingState = {
  branchId: string;
  services: BookingServiceSelection[];
  date: string;
  patient: PatientDetails;
};
