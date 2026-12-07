import { BarChart3, BookOpen, Brain, FileText, Globe2, Home, Languages, LayoutGrid, MessageSquare, PenLine, ScanSearch, Settings2, Sparkles, Video } from "lucide-react";

export const NAV = [
  { to: "/", label: "Home", icon: Home, group: "main", keywords: "dashboard overview" },
  { to: "/assistant", label: "Assistant", icon: MessageSquare, group: "main", keywords: "chat ai ask conversation" },
  { to: "/lens", label: "Lens & SideView", icon: ScanSearch, group: "main", keywords: "vision screenshot screen capture question" },
  { to: "/write", label: "Write", icon: PenLine, group: "create", keywords: "grammar spelling check tone rewrite" },
  { to: "/writer", label: "Writer", icon: Sparkles, group: "create", keywords: "essay paragraph outline humanize draft" },
  { to: "/translate", label: "Translate", icon: Languages, group: "create", keywords: "language translation" },
  { to: "/video", label: "Video & Catch-Up", icon: Video, group: "learn", keywords: "transcript summary lessons catch up captions" },
  { to: "/study", label: "Study Center", icon: Brain, group: "learn", keywords: "flashcards quiz notes planner focus progress" },
  { to: "/analytics", label: "Analytics", icon: BarChart3, group: "learn", keywords: "stats statistics insights progress streak focus time accuracy usage charts" },
  { to: "/research", label: "Research", icon: Globe2, group: "learn", keywords: "sources citations search" },
  { to: "/workspace", label: "Workspace", icon: FileText, group: "learn", keywords: "documents pdf files saved clipboard history" },
  { to: "/platforms", label: "Platform Hub", icon: LayoutGrid, group: "system", keywords: "kahoot ixl khan quizlet classroom edgenuity edpuzzle blooket" },
  { to: "/settings", label: "Command Center", icon: Settings2, group: "system", keywords: "settings providers keys models theme privacy shortcuts" },
  { to: "/legal", label: "Privacy & Terms", icon: BookOpen, group: "system", keywords: "privacy policy refund terms" },
] as const;
