export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : "No due date";
export const KIND_LABEL: Record<string, string> = { quiz: "Quiz", assignment: "Assignment", homework: "Homework", exam: "Exam" };
