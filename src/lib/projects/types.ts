export type ProjectStatus = "Planning" | "Active" | "On Hold" | "Completed" | "Archived";
export const PROJECT_STATUSES: ProjectStatus[] = [
  "Planning",
  "Active",
  "On Hold",
  "Completed",
  "Archived",
];

export interface Organization {
  id: string;
  name: string;
  industry?: string;
  website?: string;
  createdAt: string;
}

export interface ClientContact {
  id: string;
  name: string;
  email?: string;
  role?: string;
  phone?: string;
}

export interface Client {
  id: string;
  organizationId: string;
  name: string;
  contacts: ClientContact[];
  createdAt: string;
}

export interface Engagement {
  id: string;
  title: string;
  startDate?: string;
  endDate?: string;
  scope?: string;
  status: ProjectStatus;
  createdAt: string;
}

export interface ProjectDocument {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  addedAt: string;
  note?: string;
}

export interface ProjectTimelineEntry {
  id: string;
  at: string;
  actor: string;
  message: string;
}

export interface Project {
  id: string;
  organizationId: string;
  clientId: string;
  name: string;
  code?: string;
  description?: string;
  status: ProjectStatus;
  leadTester?: string;
  team: string[];
  scheduledStart?: string;
  scheduledEnd?: string;
  createdAt: string;
  updatedAt: string;
  engagements: Engagement[];
  documents: ProjectDocument[];
  timeline: ProjectTimelineEntry[];
  assessmentIds: string[]; // links to assessment store
}
