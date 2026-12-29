import {
  ActivityIcon,
  BookIcon,
  BookMarkedIcon,
  BrainIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CopyCheckIcon,
  FeatherIcon,
  FlaskConicalIcon,
  FolderOpenIcon,
  GraduationCapIcon,
  HouseIcon,
  InboxIcon,
  KeyboardIcon,
  LayersIcon,
  LibraryIcon,
  LightbulbIcon,
  LinkIcon,
  ListOrderedIcon,
  type LucideIcon,
  MessageCircleQuestionMarkIcon,
  NewspaperIcon,
  NotebookTextIcon,
  PaletteIcon,
  PanelRightIcon,
  PenLineIcon,
  PodcastIcon,
  QuoteIcon,
  ScrollTextIcon,
  SettingsIcon,
  SunMoonIcon,
  TableOfContentsIcon,
  TagIcon,
  TrendingUpIcon,
  UnlinkIcon,
  UserIcon,
  VideoIcon,
  WaypointsIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The one icon each place, kind of thing and section has. Every screen takes
 * its icons from here, so a thing looks the same wherever it shows. The keys
 * are the words the app already says, in lower case.
 */
export const icons = {
  // Places
  home: HouseIcon,
  inbox: InboxIcon,
  graph: WaypointsIcon,
  "not linked": UnlinkIcon,
  health: ActivityIcon,
  settings: SettingsIcon,
  // Things
  source: LibraryIcon,
  primitive: NotebookTextIcon,
  "atomic essay": PenLineIcon,
  tag: TagIcon,
  link: LinkIcon,
  capture: InboxIcon,
  // Kinds of primitive
  idea: LightbulbIcon,
  question: MessageCircleQuestionMarkIcon,
  quote: QuoteIcon,
  story: ScrollTextIcon,
  experiment: FlaskConicalIcon,
  // Types of source
  article: NewspaperIcon,
  book: BookIcon,
  course: GraduationCapIcon,
  podcast: PodcastIcon,
  video: VideoIcon,
  // How far along an essay is, and its steps
  "in progress": CircleDashedIcon,
  done: CircleCheckIcon,
  ideas: BrainIcon,
  gather: LayersIcon,
  arrange: ListOrderedIcon,
  write: FeatherIcon,
  // Sections
  repeats: CopyCheckIcon,
  "on this day": CalendarDaysIcon,
  year: CalendarRangeIcon,
  progress: TrendingUpIcon,
  details: PanelRightIcon,
  order: ListOrderedIcon,
  outline: TableOfContentsIcon,
  "used in": PenLineIcon,
  "from this source": BookMarkedIcon,
  account: UserIcon,
  appearance: SunMoonIcon,
  "graph colours": PaletteIcon,
  vault: FolderOpenIcon,
  "keyboard shortcuts": KeyboardIcon,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

/** The icon's name for a word the app says, such as a kind's label, or else `or`. */
export function iconName(word: string | null | undefined, or: IconName = "primitive"): IconName {
  const said = word?.toLowerCase().replace(/_/g, " ");
  if (said === "essay" || said === "atomic essay in progress") return "atomic essay";
  return said && said in icons ? (said as IconName) : or;
}

/** An icon beside the words that name it: quiet, and unseen by a screen reader. */
export function KindIcon({ name, className }: { name: IconName; className?: string }) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" data-icon-name={name} strokeWidth={1.5} className={cn("size-4 shrink-0 text-muted-foreground", className)} />;
}
