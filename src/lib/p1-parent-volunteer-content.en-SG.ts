import type { P1ParentVolunteerContent } from "./p1-parent-volunteer-content";

export const p1ParentVolunteerContent = {
  eyebrow: "LOCAL P1 DATA",
  title: "Parent Volunteer school list",
  description: "A school-level directory of Parent Volunteer information, including area, service hours, and published application requirements. Every record is available directly on this site.",
  backLabel: "Back to the P1 registration guide",
  schoolLabel: "School",
  areaLabel: "Area",
  hoursLabel: "Service hours",
  detailsLabel: "School requirements",
  hoursValue: (hours: number) => `${hours} hours minimum`,
  noHours: "Not stated",
  searchLabel: "School or area",
  searchPlaceholder: "For example, Ai Tong or Bishan",
  allAreas: "All areas",
  rowCount: (count: number) => `${count} schools`,
  totalLabel: "Curated locally",
  totalValue: (count: number) => `${count} schools`,
  filteredCount: (count: number) => `${count} match the current filters`,
  note: "Parent Volunteer participation does not guarantee admission. Prepare for service hours, application windows, and additional conditions according to each school's requirements. This page shows the local records collected so far.",
  noData: "No Parent Volunteer schools match the current filters.",
} satisfies P1ParentVolunteerContent;
