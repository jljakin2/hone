/** The page that says where the graph needs work, and its lists in the order they are read. */
export const health = { href: "/health", label: "Health" };

export const healthLists = [
  { id: "no-links", icon: "not linked" as const, label: "Primitives with no links", none: "Every primitive has a link or was left unlinked by you." },
  { id: "one-link", icon: "link" as const, label: "Primitives with one link", none: "No primitive hangs by a single link." },
  { id: "closed-sources", icon: "source" as const, label: "Sources linked to nothing else", none: "Every source has a primitive linked beyond it." },
  { id: "tags-used-once", icon: "tag" as const, label: "Tags used once", none: "No tag is on only one thing." },
  { id: "repeats", icon: "repeats" as const, label: "Primitives that repeat another", none: "No primitive repeats another." },
  { id: "essays", icon: "atomic essay" as const, label: "Atomic essays with no primitives", none: "Every atomic essay uses a primitive." },
] as const;

export type HealthList = (typeof healthLists)[number]["id"];

/** A list in full. Those with no links have a page of their own already. */
export type OwnPage = Exclude<HealthList, "no-links">;

export const ownPages = healthLists.filter((list) => list.id !== "no-links") as (typeof healthLists[number] & { id: OwnPage })[];

export const listHref = (id: OwnPage) => `${health.href}/${id}`;

/** How far back the change in its numbers is told from. */
export const changeDays = 30;
