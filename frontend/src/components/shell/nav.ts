import { BarChart3, Building2, FilePlus2, LayoutDashboard, LibraryBig, MessagesSquare, Settings, Sparkles, Users } from "lucide-react";

export const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Explore" },
  { href: "/companies", label: "Client Companies", icon: Building2, group: "Explore" },
  { href: "/developers", label: "Developers", icon: Users, group: "Explore" },
  { href: "/questions", label: "Question Bank", icon: LibraryBig, group: "Explore" },
  { href: "/submit", label: "Submit Interview", icon: FilePlus2, group: "Contribute" },
  { href: "/preparation", label: "AI Preparation", icon: Sparkles, group: "Prepare" },
  { href: "/mock-interviews", label: "Mock Interviews", icon: MessagesSquare, group: "Prepare" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, group: "Insights" },
  { href: "/settings", label: "Settings", icon: Settings, group: "Workspace" },
] as const;

export const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard", companies: "Client Companies", developers: "Developers", questions: "Question Bank", submit: "Submit Interview",
  preparation: "AI Preparation", "mock-interviews": "Mock Interviews", analytics: "Analytics", settings: "Settings",
};
